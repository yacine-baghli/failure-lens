import { useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  ArrowDown,
  Check,
  Download,
  RotateCcw,
  Undo2,
} from 'lucide-react'
import { base, download, repository } from '../data'
import { commandTime, guardedPython, reason } from '../lab/bridge'
import { FLOOR, type Pair, type Trial, type Reward } from '../lab/model'
import { payout } from '../lab/simulator'
import {
  checksFor,
  cut,
  decode,
  encode,
  grid,
  matches,
  modify,
  names,
  notes,
  plans,
  shortfall,
  tagFor,
  windows,
  type Board,
  type Plan,
  type Setting,
} from './logic'
import { Matrix, Detail } from './Matrix'
import { Advice } from './Advice'
import type { RepairMessage } from './respond'
import { LowerGrip } from './LowerGrip'
import type { LowerRun } from './lower'
import './repair.css'

type Props = { train: (reward: Reward) => void; inspect: (pair: Pair) => void }
function situation(t: Trial) {
  const last = t.samples.at(-1)!
  const gap = Math.round((last.height_m! - FLOOR) * 1000)
  switch (t.result) {
    case 'held':
      return [
        'It never let go.',
        'The cube stays ' + gap + ' mm above the tray floor. The gripper is still closed.',
      ]
    case 'outside':
      return [
        'It balanced on the rim.',
        'The arm stopped ' +
          shortfall +
          ' mm short. The cube stopped moving, but its center is ' +
          Math.round(last.offset_m! * 1000) +
          ' mm off target.',
      ]
    case 'unsettled':
      return [
        'The cube is still falling.',
        'It is ' +
          gap +
          ' mm above the tray floor and moving at ' +
          Math.round(last.speed_mps! * 1000) +
          ' mm/s when time runs out.',
      ]
    case 'late':
      return [
        'It looks done.',
        'The cube rested for ' +
          Math.round(t.restedFor * 1000) +
          ' ms. It needed 500 ms. Scrub back to 1.1 s to see the difference.',
      ]
    default:
      return ['Placed.', 'The full footprint rests inside the tray.']
  }
}
function openPlan() {
  const raw = Number(window.location.hash.split('/')[1])
  return Number.isInteger(raw) && raw >= 0 && raw < plans ? raw : 0
}

export default function Repair({ train, inspect }: Props) {
  const [progress, report] = useState(0)
  const [board, set] = useState<Board>()
  const [generation, retry] = useState(0)
  const [error, fail] = useState('')
  const [exporting, exportState] = useState<'idle' | 'making' | 'failed'>('idle')
  const [path, history] = useState<number[]>(() => [openPlan()])
  const [advice, show] = useState(false)
  const [extended, extend] = useState(() => window.location.hash.endsWith('/lower'))
  const [run, compare] = useState<LowerRun>()
  const [detail, showTrial] = useState<{ row: number; trial: Trial }>()
  const worker = useRef<Worker | null>(null)
  const giving = useRef<HTMLDivElement>(null)
  const focus = useRef<HTMLElement>(null)
  useEffect(() => {
    const w = new Worker(new URL('../lab/worker.ts', import.meta.url), { type: 'module' })
    worker.current = w
    w.onerror = () => fail('The physics engine could not load. Check the connection and try again.')
    w.onmessage = ({ data }: MessageEvent<RepairMessage>) => {
      if (data.kind === 'progress') report(data.done)
      if (data.kind === 'error') fail(data.message)
      if (data.kind === 'ready') set(data.board)
      if (data.kind === 'lowered') compare(data.run)
      if (data.kind === 'detail') showTrial(data)
      if (data.kind === 'suite') {
        download('check_trials.py', data.source, 'text/x-python')
        exportState('idle')
      }
      if (data.kind === 'export-error') exportState('failed')
    }
    w.postMessage('repair')
    return () => {
      worker.current = null
      w.terminate()
    }
  }, [generation])
  useEffect(() => {
    const restore = () => {
      const code = openPlan()
      extend(window.location.hash.endsWith('/lower'))
      history((old) => (old.at(-1) === code ? old : [code]))
    }
    window.addEventListener('hashchange', restore)
    return () => window.removeEventListener('hashchange', restore)
  }, [])
  function change(next: number[]) {
    extend(false)
    history(next)
    const code = next.at(-1)
    window.history.replaceState(null, '', code ? '#repair/' + code : '#repair')
  }
  function apply(p: Plan, fromModel = false) {
    const code = encode(p)
    if (path.at(-1) === code) return
    change([...path, code])
    if (fromModel) requestAnimationFrame(() => focus.current?.scrollIntoView({ block: 'start' }))
  }
  function reveal() {
    show(true)
    requestAnimationFrame(() => {
      giving.current?.focus({ preventScroll: true })
      giving.current?.scrollIntoView({ block: 'start' })
    })
  }
  const code = path.at(-1)!
  const plan = decode(code)
  const state = board?.states[code]
  const paid = state ? state.paid + state.edge : 0
  const solved = !!state && !state.witness && state.kept === board?.placements
  useEffect(() => {
    if (solved && extended && run?.code !== code) worker.current?.postMessage({ lower: code })
  }, [extended, solved, code, run?.code, generation])
  const tag =
    state?.witness ??
    path
      .slice()
      .reverse()
      .map((n) => board?.states[n]?.witness)
      .find(Boolean) ??
    board?.states[0].witness
  const pair = board && tag ? board.pairs[tag] : undefined
  const pick = plan.filter(Boolean).length
  const row = tag && !solved ? (board?.rows.findIndex((r) => tagFor(r) === tag) ?? -1) : -1
  const activeReward: Reward = {
    kind: 'guard',
    source: 'Distance + ' + pick + (pick === 1 ? ' check' : ' checks'),
    check: checksFor(plan),
    plan: code,
  }
  const [heading, observation] = pair ? situation(pair[0]) : ['', '']
  const finalReward = (t: Trial) => (pick ? payout(t, activeReward) : payout(t))
  const onTrain = () => train(activeReward)
  if (extended && solved && board && !error) {
    if (run?.code === code)
      return <LowerGrip key={code} run={run} solutions={board.solutions} inspect={inspect} />
    return (
      <main className="shell repair">
        <div className="repair-loading" role="status">
          <div>Testing lower grips…</div>
        </div>
      </main>
    )
  }
  return (
    <main className="shell repair">
      <header className="lab-heading">
        <div>
          <div className="lab-kicker">
            <i />
            Reward lab <span>/</span> Repair challenge
          </div>
          <h1>Can you stop the false wins?</h1>
          <p>Get paid failures down to zero. Keep every placement. How few checks do you need?</p>
        </div>
        <div className="repair-shortcuts">
          <a className="to-lab" href="#lab">
            <ArrowLeft size={15} /> Back to lab
          </a>
          {board && !solved && (
            <button className="text-link" onClick={reveal}>
              See Gemini’s pick <ArrowDown size={14} />
            </button>
          )}
        </div>
      </header>
      {error ? (
        <div role="alert" className="engine-error">
          {error}
          <button
            onClick={() => {
              fail('')
              report(0)
              retry(generation + 1)
            }}
          >
            Try again
          </button>
        </div>
      ) : board && state && tag && pair ? (
        <>
          <section className="repair-desk" ref={focus}>
            <div className="witness">
              <div className="witness-bar">
                {pair.map((trial, i) => (
                  <div key={i}>
                    <span className={i ? 't-pass' : solved ? '' : 't-fail'}>
                      {i ? 'Placement' : solved ? 'Blocked failure' : 'Paid failure'}
                    </span>
                    <strong>{finalReward(trial).toFixed(3)}</strong>
                  </div>
                ))}
              </div>
              <div className="paired-photos">
                <img
                  src={base('repair/' + tag + '.webp')}
                  width={1024}
                  height={384}
                  alt={heading + ' The matched successful attempt is on the right.'}
                />
                <div className="photo-stamp">
                  <span>{reason(pair[0])}</span>
                  <span>{Math.round(pair[1].restedFor * 1000)} ms at rest</span>
                </div>
              </div>
              <div className="witness-explain" aria-live="polite">
                <h2>
                  {solved
                    ? pick === board.minimum
                      ? 'That’s a shortest fix.'
                      : 'Every paid attempt passed.'
                    : heading}
                </h2>
                <p>
                  {solved
                    ? 'All ' +
                      board.placements +
                      ' placements kept their credit. ' +
                      board.solutions +
                      ' of ' +
                      plans +
                      ' combinations work on these trials. The fewest use ' +
                      board.minimum +
                      ' checks.'
                    : observation}
                </p>
                <div>
                  <button className="text-link" onClick={() => inspect(pair)}>
                    Inspect original pair <ArrowUpRight size={14} />
                  </button>
                  {!solved && row >= 0 && (
                    <button className="text-link" onClick={() => worker.current?.postMessage({ row })}>
                      Replay failure <ArrowUpRight size={14} />
                    </button>
                  )}
                </div>
              </div>
            </div>
            <div className="repair-controls">
              <div className="score-readout" role="status">
                <div>
                  <strong className={paid ? 't-fail' : 't-pass'}>{paid}</strong>
                  <span>paid failures</span>
                </div>
                <div>
                  <strong className="t-pass">
                    {state.kept}
                    <small> / {board.placements}</small>
                  </strong>
                  <span>placements kept</span>
                </div>
              </div>
              <p>
                The robot earns points for being over the tray. Add a check to withhold payment when it
                fails. “500 ms” covers the final half second.
              </p>
              <div className="sensors">
                {plan.map((selected, i) => (
                  <div className="sensor-pick" key={i}>
                    <div>
                      <b>{names[i]}</b>
                      <span>{notes[i]}</span>
                    </div>
                    <div className="switch-reward" role="group" aria-label={names[i]}>
                      {windows.map((label, j) => (
                        <button
                          aria-pressed={selected === j}
                          key={label}
                          onClick={() => apply(modify(plan, i, j as Setting))}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
              <div className="challenge-actions">
                <button
                  className="reset-lab"
                  aria-label="Undo change"
                  title="Undo change"
                  disabled={path.length < 2}
                  onClick={() => change(path.slice(0, -1))}
                >
                  <Undo2 size={16} />
                </button>
                <button
                  className="reset-lab"
                  aria-label="Reset challenge"
                  title="Reset challenge"
                  disabled={!code}
                  onClick={() => change([0])}
                >
                  <RotateCcw size={16} />
                </button>
                {solved ? (
                  <a className="secondary" href={'#repair/' + code + '/lower'}>
                    Test lower grip <ArrowRight size={15} />
                  </a>
                ) : (
                  <button
                    className="secondary"
                    onClick={reveal}
                    aria-controls="suggestion"
                    aria-expanded={advice}
                  >
                    Gemini’s pick <ArrowDown size={15} />
                  </button>
                )}
                <button className={solved ? 'primary' : 'dark-btn'} onClick={onTrain} disabled={!pick}>
                  Train B <ArrowRight size={15} />
                </button>
              </div>
            </div>
          </section>
          <div className="reward-details">
            <span>
              {solved && <Check size={15} />}B’s best open command <b>{commandTime(state.command)}</b>
            </span>
            <span>Paid means ≥ {cut} points</span>
            <div className="repair-downloads">
              <button
                className="text-link"
                onClick={() => download('distance_reward.py', guardedPython(activeReward.check))}
              >
                <Download size={14} /> Reward.py
              </button>
              <button
                className="text-link"
                disabled={exporting === 'making'}
                onClick={() => {
                  exportState('making')
                  worker.current?.postMessage({ suite: code })
                }}
              >
                <Download size={14} />
                {exporting === 'making'
                  ? 'Building tests…'
                  : exporting === 'failed'
                    ? 'Retry tests'
                    : 'Python tests'}
              </button>
            </div>
          </div>
          {exporting === 'failed' && (
            <p className="form-error" role="alert">
              Couldn’t rebuild the physical trials. Please retry the download.
            </p>
          )}
          <div ref={giving} id="suggestion" tabIndex={-1} className="challenge-advice">
            {!solved && advice && <Advice {...{ tag, board, plan }} apply={(p) => apply(p, true)} />}
          </div>
          <Matrix
            board={board}
            plan={plan}
            active={row}
            select={(row) => worker.current?.postMessage({ row })}
          />
          <footer className="repair-notes">
            <p>
              The same 28 commands and 12 seeds run twice. We shorten the reach on the second pass to
              expose rim landings. These are designed simulation cases. <b>Train B</b> uses your checks
              on the centered grid and tests 48 other seeds.
            </p>
            <div className="text-links">
              <button
                className="text-link"
                onClick={() =>
                  download(
                    'repair-grid.json',
                    JSON.stringify(
                      {
                        plan,
                        checks: checksFor(plan),
                        threshold: cut,
                        score: state,
                        rows: board.rows.map((r) => ({
                          ...r,
                          paidReward: matches(plan, r.passed) ? r.distanceReward : 0,
                        })),
                      },
                      null,
                      2,
                    ),
                    'application/json',
                  )
                }
              >
                <Download size={14} /> All results
              </button>
              <a target="_blank" rel="noreferrer" href={repository + '/blob/main/eval/repair.md'}>
                Protocol <ArrowUpRight size={14} />
              </a>
              <a href="#lab">
                Reward lab <ArrowRight size={14} />
              </a>
            </div>
          </footer>
          {detail && (
            <Detail
              plan={plan}
              row={board.rows[detail.row]}
              trial={detail.trial}
              close={() => showTrial(undefined)}
            />
          )}
        </>
      ) : (
        <div className="repair-loading" role="status">
          <img src={base('repair/0-2027-shut.webp')} alt="" width="1024" height="384" />
          <div>
            <span>
              Simulating {progress} / {2 * grid} attempts
            </span>
            <progress max={2 * grid} value={progress} />
          </div>
        </div>
      )}
    </main>
  )
}

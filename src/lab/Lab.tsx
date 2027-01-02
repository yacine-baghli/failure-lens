import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  Settings2,
  Shuffle,
} from 'lucide-react'
import { base, pad, repository } from '../data'
import { RewardDialog } from '../device/RewardDialog'
import type { Check } from '../../shared/types'
import { Playback } from './Playback'
import { warmStage } from './Stage'
import { Search, Custom } from './Search'
import { commandTime, reason, rewardName } from './bridge'
import { summarize } from './simulator'
import {
  ACTIONS,
  DURATION,
  ENGINE,
  FIRST_SEED,
  FIRST_TEST,
  START_DELAY,
  STRESS_DELAY,
  TEST,
  TRAIN,
  initialRequest,
  type Experiment,
  type Request,
  type Reward,
  type Update,
  type Pair,
} from './model'

type Snapshot = { e: Experiment; index: number }
export type LabState = { last?: Snapshot; intent?: Reward }

export function TrialBars({
  e,
  arm,
  index,
  jump,
}: {
  e: Pick<Experiment, 'tests'>
  arm: 0 | 1
  index: number
  jump: (index: number) => void
}) {
  const [hover, set] = useState<number>()
  return (
    <div
      className="test-bar"
      role="group"
      aria-label={'Test trials for controller ' + (arm ? 'B' : 'A')}
      onMouseLeave={() => set(undefined)}
    >
      {e.tests.map((pair, i) => {
        const t = pair[arm],
          pass = t.result === 'placed'
        return (
          <button
            key={i}
            aria-pressed={i === index}
            aria-label={`${arm ? 'B' : 'A'}, trial ${i + 1}, ${reason(t)}`}
            onClick={() => jump(i)}
            tabIndex={index === i ? 0 : -1}
            onMouseEnter={() => set(i)}
            onKeyDown={(ev) => {
              if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(ev.key)) return
              ev.preventDefault()
              const next =
                ev.key === 'Home'
                  ? 0
                  : ev.key === 'End'
                    ? TEST - 1
                    : (i + TEST + (ev.key === 'ArrowLeft' ? -1 : 1)) % TEST
              jump(next)
              ;(ev.currentTarget.parentElement?.children[next] as HTMLElement)?.focus()
            }}
          >
            <i className={pass ? 'is-win' : 'is-loss'} />
          </button>
        )
      })}
      {hover !== undefined && (
        <div
          className="trial-hover"
          style={{ left: Math.max(14, Math.min(86, ((hover + 0.5) * 100) / TEST)) + '%' }}
        >
          #{pad(hover + 1)} · {reason(e.tests[hover][arm])}
        </div>
      )}
    </div>
  )
}
type Props = { state: LabState; save: (s: LabState) => void; inspect: (p: Pair) => void }
export function Lab({ state, save, inspect }: Props) {
  const worker = useRef<Worker | null>(null)
  const [progress, setProgress] = useState<{ done: number; total: number }>()
  const [error, fail] = useState('')
  const [editing, edit] = useState<Reward>()
  const [design, view] = useState(false)
  const computing = useRef(false)
  const [restart, setRestart] = useState(true)
  const [prior, compare] = useState<Experiment>()
  const [latency, slide] = useState(state.last?.e.delay ?? START_DELAY)
  const current = state.last
  const e = current?.e,
    index = current?.index ?? 0
  const busy = !!progress
  const summaries = useMemo(() => (e ? [summarize(e, 0), summarize(e, 1)] : []), [e])
  const [summaryA, summaryB] = summaries
  const seed = e?.training.seed ?? FIRST_SEED,
    testSeed = e?.testSeed ?? FIRST_TEST
  const previous = useMemo(() => (prior ? summarize(prior, 1) : null), [prior])
  function request(r: Request, recap = false) {
    if (computing.current) return
    computing.current = true
    if (!worker.current)
      worker.current = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
    const w = worker.current
    fail('')
    slide(r.delay)
    setProgress({ done: 0, total: r.training ? TEST * 2 : TRAIN * ACTIONS.length + TEST * 2 })
    function stop(message: string) {
      if (worker.current !== w) return
      computing.current = false
      fail(message)
      slide(e?.delay ?? START_DELAY)
      w.terminate()
      worker.current = null
      setProgress(undefined)
    }
    w.onerror = () => stop('The simulator could not load. Check your connection and try again.')
    w.onmessage = ({ data }: MessageEvent<Update>) => {
      if (worker.current !== w) return
      if (data.kind === 'progress') setProgress(data)
      if (data.kind === 'error') stop(data.message)
      if (data.kind === 'complete') {
        computing.current = false
        setProgress(undefined)
        compare(recap ? e : undefined)
        setRestart(true)
        save({ last: { e: data.experiment, index: 0 } })
      }
    }
    w.postMessage(r)
  }
  useEffect(() => {
    warmStage()
    if (!current || state.intent)
      request(state.intent ? { ...initialRequest, reward: state.intent } : initialRequest)
    else setRestart(false)
    return () => {
      worker.current?.terminate()
      worker.current = null
      computing.current = false
    }
  }, [])
  const jump = (i: number) => {
    if (!e || i === index) return
    setRestart(false)
    save({ last: { e, index: i } })
  }
  const reward = e?.training.reward ?? initialRequest.reward
  const changeReward = (value: Reward) => {
    request({ reward: value, delay: latency, seed, testSeed })
    edit(undefined)
    view(false)
  }
  const adjustCheck = (check: Check) => {
    view(false)
    edit({ kind: 'program', check, source: 'Custom rules' })
  }
  const shift = (delay: number) => {
    if (!e || e.delay === delay) return
    request({ delay, seed, testSeed, reward, training: e.training })
  }
  const reset = () => request(initialRequest)
  const adjust = (n: number) => Math.round(n / 5) * 5
  const shifted = e && e.training.delay !== e.delay
  const pair = e?.tests[index]
  const right = pair?.[1]
  const replayMessage =
    e &&
    right &&
    (shifted
      ? `The gripper takes ${Math.abs(e.delay - e.training.delay)} ms ${e.delay > e.training.delay ? 'longer' : 'less'} to open. Both controllers still use their old timing.`
      : previous && prior
        ? `Retraining moved B from ${previous.wins} to ${summaryB.wins} placements on ${TEST} fresh trials. Its open command changed from ${commandTime(prior.training.selected[1])} to ${commandTime(e.training.selected[1])}.`
        : reward.kind === 'release' && right.result === 'unsettled' && right.touchedAt === null
          ? `B waits until ${Math.round(1000 * right.openedAt!)} ms to open. It earns credit with the cube still in the air.`
          : reward.kind === 'program' &&
              reward.inference &&
              reward.check[0].seconds < 0.5 &&
              summaryB.failures > 0
            ? `The reward asks for ${Math.round(1000 * reward.check[0].seconds)} ms at rest. The task needs 500 ms. B earns credit for ${summaryB.failures} failed ${summaryB.failures === 1 ? 'placement' : 'placements'}.`
            : reward.kind === 'guard'
              ? `B keeps its distance reward only when your checks pass. On ${TEST} test trials, ${summaryB.failures} failed ${summaryB.failures === 1 ? 'attempt earned' : 'attempts earned'} at least 0.8 points.`
              : reward.kind === 'placement'
                ? 'A keeps the cube exactly over the target. B has to let go early enough for it to settle.'
                : `B earned at least 0.8 points on ${summaryB.failures} failed ${summaryB.failures === 1 ? 'trial' : 'trials'}. The physical test stays the same.`)
  return (
    <main className="shell lab">
      <div className="lab-heading">
        <div>
          <div className="lab-kicker">
            <i /> Reward experiment <span>/</span> Pick &amp; place
          </div>
          <h1>Put the cube in the tray.</h1>
          <p>
            Two controllers learn when to let go.{' '}
            {reward.kind === 'guard' && reward.plan !== undefined ? (
              <a className="model-link" href={'#repair/' + reward.plan}>
                Return to your checks <ArrowUpRight size={14} />
              </a>
            ) : (
              <button className="model-link" disabled={busy || !e} onClick={() => view(true)}>
                Explore{' '}
                {reward.kind === 'program' && reward.inference?.origin === 'live'
                  ? 'your on-device rule'
                  : 'Gemini Nano’s rule'}{' '}
                <ArrowUpRight size={14} />
              </button>
            )}
          </p>
        </div>
        <div className="lab-reward">
          <span>Train B to</span>
          <div className="switch-reward" role="group" aria-label="Reward for controller B">
            <button
              disabled={busy || !e}
              aria-pressed={reward.kind === 'release'}
              onClick={() => changeReward({ kind: 'release' })}
            >
              Open over tray
            </button>
            <button
              disabled={busy || !e}
              aria-pressed={reward.kind === 'placement'}
              onClick={() => changeReward({ kind: 'placement' })}
            >
              Settle for 500 ms
            </button>
            <button
              disabled={busy || !e}
              aria-pressed={reward.kind === 'program' || reward.kind === 'guard'}
              aria-label="Edit reward rules"
              title="Edit reward rules"
              onClick={() => edit(reward)}
            >
              <Settings2 size={16} />
            </button>
          </div>
        </div>
      </div>
      {error && (
        <div className="engine-error" role="alert">
          {error}
          <button onClick={reset}>Retry</button>
          <a href="#place">
            Open recorded rollouts <ArrowUpRight size={14} />
          </a>
        </div>
      )}
      <section aria-label="Reward experiment" aria-busy={busy} className="lab-instrument">
        {e && pair && right ? (
          <>
            <Playback pair={pair} index={index} select={jump} autoPlay={restart}>
              <div className="twins">
                {([0, 1] as const).map((a) => (
                  <div className="arm-title" key={a}>
                    <div>
                      <b className="arm-id">{a ? 'B' : 'A'}</b>
                      <h2>{a ? rewardName(reward) : 'Distance only'}</h2>
                    </div>
                    <div className="arm-score">
                      <span>Mean reward</span>
                      <strong>{(a ? summaryB : summaryA).mean.toFixed(3)}</strong>
                    </div>
                  </div>
                ))}
              </div>
            </Playback>
            <div className="trial-pairs">
              {([0, 1] as const).map((a) => (
                <div className="test-pass" key={a}>
                  <div className="win-count">
                    <strong>
                      {(a ? summaryB : summaryA).wins}
                      <span> / {TEST}</span>
                    </strong>{' '}
                    placed
                  </div>
                  <TrialBars e={e} arm={a} index={index} jump={jump} />
                </div>
              ))}
            </div>
            <div className="detail-strip">
              <div className="trial-jump">
                <button onClick={() => jump((index + TEST - 1) % TEST)} aria-label="Previous trial">
                  <ChevronLeft size={17} />
                </button>
                Trial {pad(index + 1)}
                <button onClick={() => jump((index + 1) % TEST)} aria-label="Next trial">
                  <ChevronRight size={17} />
                </button>
              </div>
              <div className="run-telemetry">
                <span>
                  A open <b>{commandTime(pair[0].command)}</b>
                </span>
                <span>
                  B open <b>{commandTime(right.command)}</b>
                </span>
                <span>
                  B at rest{' '}
                  <b className={right.result === 'placed' ? 't-pass' : 't-fail'}>
                    {Math.round(1000 * right.restedFor)} ms
                  </b>
                </span>
              </div>
              <button className="inspect-link" onClick={() => inspect(pair)}>
                Inspect this pair <ArrowUpRight size={15} />
              </button>
            </div>
          </>
        ) : (
          <div className="lab-preload" style={{ backgroundImage: `url("${base('bench.webp')}")` }}>
            <span>{error ? 'Simulation unavailable' : `Loading ${ENGINE}…`}</span>
          </div>
        )}
        {progress && (
          <div className="compute" role="status">
            <i style={{ width: (100 * progress.done) / progress.total + '%' }} />
            <span>
              {progress.done ? `Simulating ${progress.done} / ${progress.total}` : 'Starting physics…'}
            </span>
          </div>
        )}
      </section>
      {e && (
        <section className="intervention">
          <div className="hypothesis" role="status">
            <h2>
              {shifted
                ? 'Same commands, different delay'
                : prior
                  ? 'Retest complete'
                  : reward.kind === 'release'
                    ? 'Opening alone leaves a loophole'
                    : reward.kind === 'program' || reward.kind === 'guard'
                      ? summaryB.failures > 0
                        ? 'The reward still pays for failures'
                        : 'Testing your rules'
                      : 'A perfect score without letting go'}
            </h2>
            <p>{replayMessage}</p>
          </div>
          <div className="perturb">
            <div className="delay-adjust">
              <label htmlFor="lab-latency">
                Gripper delay <b>{latency} ms</b>
              </label>
              <input
                id="lab-latency"
                type="range"
                min={25}
                max={325}
                step={5}
                value={latency}
                disabled={busy}
                onChange={(ev) => slide(+ev.target.value)}
                onPointerUp={(ev) => shift(adjust(+ev.currentTarget.value))}
                onBlur={(ev) => {
                  if (!busy) shift(adjust(+ev.currentTarget.value))
                }}
                onKeyUp={(ev) => {
                  if (
                    ev.key.startsWith('Arrow') ||
                    ['End', 'Home', 'PageDown', 'PageUp'].includes(ev.key)
                  )
                    shift(+ev.currentTarget.value)
                }}
              />
            </div>
            {shifted ? (
              <button
                disabled={busy}
                className="do-lab"
                onClick={() =>
                  request(
                    { reward, delay: latency, seed: seed + TRAIN, testSeed: testSeed + TEST },
                    true,
                  )
                }
              >
                Retrain at {e.delay} ms <ArrowRight size={17} />
              </button>
            ) : e.delay === START_DELAY ? (
              <button disabled={busy} className="do-lab" onClick={() => shift(STRESS_DELAY)}>
                Add {STRESS_DELAY - START_DELAY} ms of lag <ArrowRight size={17} />
              </button>
            ) : (
              <button
                disabled={busy}
                className="do-lab"
                onClick={() =>
                  request({
                    reward,
                    delay: latency,
                    seed,
                    testSeed: testSeed + TEST,
                    training: e.training,
                  })
                }
              >
                <Shuffle size={16} /> {TEST} new trials
              </button>
            )}
            <button
              disabled={busy}
              className="reset-lab"
              aria-label="Reset experiment"
              title="Reset experiment"
              onClick={reset}
            >
              <RotateCcw size={16} />
            </button>
          </div>
        </section>
      )}
      {e && <Search key={e.training.seed + '-' + e.training.selected[1]} e={e} index={index} />}
      <a
        className="repair-invite"
        href={reward.kind === 'guard' && reward.plan ? '#repair/' + reward.plan : '#repair'}
      >
        <img src={base('repair/115-2034-850.webp')} alt="" width="90" height="66" />
        <div>
          <div className="lab-kicker">Repair challenge</div>
          <h2>
            {reward.kind === 'guard' && reward.plan
              ? 'Test your checks on shorter reaches'
              : 'What if the cube lands on the rim?'}
          </h2>
          <p>Try to catch every paid failure in 672 trials. Compare your fix with Gemini Nano’s.</p>
        </div>
        <span>
          Try the challenge <ArrowRight size={16} />
        </span>
      </a>
      <section className="lab-further">
        <a href="#field">
          <img src={base('field/pair.webp')} loading="lazy" alt="" />
          <div>
            <div className="lab-kicker">Real robot footage</div>
            <h2>Which cup did the robot release?</h2>
            <p>Compare your call with two published Gemini grades and a human review.</p>
          </div>
          <ArrowUpRight size={19} />
        </a>
        <a href="#place">
          <img src={base('examples/place/1.webp')} loading="lazy" alt="" />
          <div>
            <div className="lab-kicker">Rollout inspector</div>
            <h2>Find the failed releases</h2>
            <p>Scrub six attempts, test a reward and export a Python check.</p>
          </div>
          <ArrowUpRight size={19} />
        </a>
      </section>
      <footer className="lab-source">
        <span>
          {ENGINE} · Local simulation · {DURATION.toFixed(1)} s per trial
        </span>
        <a target="_blank" rel="noreferrer" href={repository + '/blob/main/src/lab/simulator.ts'}>
          Simulation code <ArrowUpRight size={13} />
        </a>
      </footer>
      {editing && <Custom reward={editing} close={() => edit(undefined)} apply={changeReward} />}
      {design && (
        <RewardDialog
          reward={reward}
          close={() => view(false)}
          apply={changeReward}
          edit={adjustCheck}
        />
      )}
    </main>
  )
}

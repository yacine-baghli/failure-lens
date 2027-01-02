import { useRef, useState } from 'react'
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Download,
} from 'lucide-react'
import { download, pad, repository } from '../data'
import { Playback } from '../lab/Playback'
import { TrialBars } from '../lab/Lab'
import { commandTime } from '../lab/bridge'
import { ACTIONS, FIRST_SEED, FLOOR, CARRY_Z, SIDE, TEST, TRAIN, type Pair } from '../lab/model'
import { MAX_LOWER_MM } from '../lab/simulator'
import { checksFor, decode, encode, modify, names, windows } from './logic'
import { LOWER_TEST, lowerTag, type LowerRun } from './lower'
import { lowerSuite } from './export'
import { Advice } from './Advice'

const route = (code: number) => '#repair/' + code + '/lower'
/** Cross section in millimeters, with the tray floor at y = 0. */
function SectionView({ gap }: { gap: number }) {
  return (
    <svg className="probe-section" aria-hidden="true" viewBox="-123 -260 246 276">
      <path d="M-121 10H121" fill="none" stroke="#9fa5a1" strokeWidth="2" />
      <path d="M-111 -35h10V0H101V-35h10V9H-111Z" fill="#1856ae" />
      <path d="M0 -260V0" stroke="#a0a6a5" strokeDasharray="6 5" strokeWidth="1.8" />
      <g transform={'translate(0 ' + (-gap - 39) + ')'}>
        <path d="M-30 -260H30V-101H-30Z" fill="#c3c6c4" />
        <rect x="-79" y="-110.5" width="158" height="47" rx="7" fill="#272b2b" />
        <rect x="-84" y="-68" width="168" height="8" rx="1" fill="#828786" />
        <rect x="-15" y="-89" width="30" height="5" rx="2" fill="#a3deed" />
        {[-1, 1].map((s) => (
          <g key={s} transform={'scale(' + s + ' 1)'}>
            <rect x="32.5" y="-60" width="27" height="20.5" rx="3" fill="#565d5e" />
            <rect x="41" y="-52.5" width="16" height="79" rx="3" fill="#252828" />
            <rect x="39" y="-27.5" width="6" height="55" rx="1" fill="#424649" />
            <circle cx="49" cy="-15" r="3" fill="#787d7e" />
            <circle cx="49" cy="15" r="3" fill="#787d7e" />
          </g>
        ))}
        <rect x="-39" y="-39" width="78" height="78" rx="4" fill="#df4b15" />
        <path d="M45 39h76" fill="none" stroke="#b33f0f" strokeWidth="2" strokeDasharray="5 4" />
      </g>
    </svg>
  )
}
function Sweep({ run }: { run: LowerRun }) {
  const [mm, select] = useState(101)
  const bottom = Math.round(1000 * (CARRY_Z - SIDE / 2)) - mm
  const gap = bottom - FLOOR * 1000
  const mean = mm ? run.actions[ACTIONS.length + mm - 1].mean : run.actions[ACTIONS.length - 1].mean
  return (
    <section className="lower-probe">
      <div className="probe-intro">
        <SectionView gap={gap} />
        <div>
          <h2>Test the height limit</h2>
          <p>
            {decode(run.code)[0]
              ? 'The fingers stay closed. Even a 1 mm gap earns zero with the release check.'
              : 'Compare a 2 mm gap with a 3 mm gap. One millimeter costs the robot its entire reward.'}
          </p>
        </div>
      </div>
      <div className="probe-adjust">
        <label htmlFor="depth">
          Lower by <b>{mm} mm</b>
        </label>
        <div>
          <button aria-label="Raise one millimeter" disabled={!mm} onClick={() => select(mm - 1)}>
            −
          </button>
          <input
            id="depth"
            type="range"
            min={0}
            max={MAX_LOWER_MM}
            step={1}
            value={mm}
            aria-valuetext={mm + ' mm down, ' + gap + ' mm above the floor, reward ' + mean.toFixed(3)}
            onChange={(event) => select(+event.target.value)}
          />
          <button
            aria-label="Lower one millimeter"
            disabled={mm === MAX_LOWER_MM}
            onClick={() => select(mm + 1)}
          >
            +
          </button>
        </div>
      </div>
      <dl aria-live="polite" aria-atomic="true">
        <div>
          <dt>Above floor</dt>
          <dd>{gap} mm</dd>
        </div>
        <div>
          <dt>Above bench</dt>
          <dd>{bottom} mm</dd>
        </div>
        <div>
          <dt>Reward</dt>
          <dd className={mean ? 't-fail' : 't-pass'}>{mean.toFixed(3)}</dd>
        </div>
      </dl>
    </section>
  )
}

function evidence(run: LowerRun, index: number) {
  const code = run.code
  return {
    plan: code,
    checks: checksFor(decode(code)),
    trainingSeeds: [FIRST_SEED, FIRST_SEED + TRAIN - 1],
    testSeeds: [LOWER_TEST, LOWER_TEST + TEST - 1],
    trainingScores: run.actions,
    selected: run.choices,
    outcomes: run.outcome,
    description:
      'A chooses when or whether to open. B may also lower a closed grasp. Lowering follows a quintic stroke at 0.72–1.08 s. Actions are in milliseconds and millimeters. Samples use SI units. The sample field reward is the original distance score.',
    results: run.tests.map(([a, b]) => ({ seed: a.seed, timing: a.result, expanded: b.result })),
    originalPair: run.tests[index].map(({ samples, result }) => ({ samples, result })),
    survivingPlans: run.survive,
  }
}

export function LowerGrip({
  run,
  solutions,
  inspect,
}: {
  run: LowerRun
  solutions: number
  inspect: (p: Pair) => void
}) {
  const [index, jump] = useState(0)
  const [advice, show] = useState(false)
  const suggestion = useRef<HTMLDivElement>(null)
  function reveal() {
    show(true)
    requestAnimationFrame(() => {
      suggestion.current?.focus({ preventScroll: true })
      suggestion.current?.scrollIntoView({ block: 'start' })
    })
  }
  const plan = decode(run.code)
  const held = run.choices[1].lowerMm > 0
  const next = encode(modify(plan, 0, 1))
  const pair = run.tests[index]
  const actionCount = run.actions.length
  const motion = run.choices[1]
  const gap = Math.round((pair[1].samples.at(-1)!.height_m! - FLOOR) * 1000)
  return (
    <main className="shell lab lower">
      <div className="lab-heading">
        <div>
          <div className="lab-kicker">
            <i /> Repair challenge <span>/</span> New motion
          </div>
          <h1>What if it can lower the cube?</h1>
          <p>
            Both use the same reward. A can time the release. B can also lower the cube with the gripper
            closed.
          </p>
        </div>
        <a className="to-checks" href={'#repair/' + run.code}>
          <ArrowLeft size={15} />
          Back to checks
        </a>
      </div>
      <section className="lab-instrument" aria-label="Lower grip comparison">
        <Playback pair={pair} index={index} select={jump} autoPlay={index === 0}>
          <div className="twins">
            {([0, 1] as const).map((a) => (
              <div className="arm-title" key={a}>
                <div>
                  <b className="arm-id">{a ? 'B' : 'A'}</b>
                  <h2>{a ? actionCount : ACTIONS.length} actions</h2>
                </div>
                <div className="arm-score">
                  <span>Mean reward</span>
                  <strong>{run.outcome[a].mean.toFixed(3)}</strong>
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
                  {run.outcome[a].placed}
                  <span> / {TEST}</span>
                </strong>{' '}
                placed
              </div>
              <TrialBars e={run} arm={a} index={index} jump={jump} />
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
              B open <b>{commandTime(pair[1].command)}</b>
            </span>
            <span>
              B lowers <b>{motion.lowerMm} mm</b>
            </span>
          </div>
          <button className="inspect-link" onClick={() => inspect(pair)}>
            Inspect this pair <ArrowUpRight size={15} />
          </button>
        </div>
      </section>
      <section className="intervention">
        <div className="hypothesis" role="status">
          <h2>{held ? 'A higher reward. Zero placements.' : 'The gripper has to open.'}</h2>
          <p>
            {held
              ? 'B lowers the cube ' +
                motion.lowerMm +
                ' mm and holds it ' +
                gap +
                ' mm above the tray floor. It meets the height and speed limits without letting go.'
              : 'Lowering the closed gripper now pays zero. Both controllers learn to open at ' +
                commandTime(pair[1].command) +
                '.'}
          </p>
        </div>
        {held ? (
          <div className="lower-actions">
            <button
              className="secondary"
              onClick={reveal}
              aria-controls="motion-suggestion"
              aria-expanded={advice}
            >
              Gemini’s pick <ArrowDown size={15} />
            </button>
            <a className="primary" href={route(next)}>
              Require release <ArrowRight size={16} />
            </a>
          </div>
        ) : (
          <a className="secondary" href={route(run.withoutRelease)}>
            {run.withoutRelease === run.code - plan[0]
              ? 'Remove release check'
              : 'Try the two-check fix'}{' '}
            <ArrowRight size={15} />
          </a>
        )}
      </section>
      <div className="lower-checks">
        <b>Active checks</b>
        {plan.map((v, i) =>
          v ? (
            <span key={i}>
              {i === 2 ? '7–11 mm high' : names[i]} · {windows[v]}
            </span>
          ) : null,
        )}
      </div>
      {held && (
        <div ref={suggestion} id="motion-suggestion" tabIndex={-1} className="challenge-advice repair">
          {advice && (
            <Advice
              plan={plan}
              tag={lowerTag}
              board={{ pairs: { [lowerTag]: run.probe }, states: run.proposalScores }}
              apply={(p) => {
                window.location.hash = route(encode(p))
              }}
            />
          )}
        </div>
      )}
      <Sweep run={run} />
      <section className="lower-explain">
        <div>
          <h2>
            {run.survive.length} of the {solutions} fixes still work
          </h2>
          <p>
            We added {MAX_LOWER_MM} downward strokes to the original {ACTIONS.length} actions. Only a
            closed grip can descend. Each arm chooses the action with the highest mean reward over{' '}
            {TRAIN} training seeds, then runs on {TEST} different seeds. The comparison uses a centered
            tray and an ideal grasp.
          </p>
          <p>
            The original 672 attempts stay unchanged. The Python test adds a closed grip and a placement
            on the same new seed. It fails if the rule pays for both.
          </p>
        </div>
        <div className="lower-tools">
          <button
            className="text-link"
            onClick={() => download('test_lower_grip.py', lowerSuite(run), 'text/x-python')}
          >
            <Download size={15} /> Python regression
          </button>
          <button
            className="text-link"
            onClick={() =>
              download(
                'motion-test.json',
                JSON.stringify(evidence(run, index), null, 2),
                'application/json',
              )
            }
          >
            <Download size={15} /> Results
          </button>
          <a
            href={repository + '/blob/main/docs/experiment.md#one-more-motion'}
            target="_blank"
            rel="noreferrer"
          >
            Motion and seeds <ArrowUpRight size={14} />
          </a>
        </div>
      </section>
    </main>
  )
}

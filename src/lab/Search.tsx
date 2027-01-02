import { useState } from 'react'
import { ChevronDown, Download, ArrowUpRight } from 'lucide-react'
import { Modal } from '../Modal'
import { RuleEditor, fromRules, compileCheck } from '../RuleEditor'
import { download, repository } from '../data'
import { savedChecks } from '../device/saved'
import { ACTIONS, HZ, SAMPLES, TEST, TRAIN, type Experiment, type Reward } from './model'
import { distanceLog, commandTime, exportLab, rewardName, signals } from './bridge'
import { summarize } from './simulator'

export function Custom({
  reward,
  close,
  apply,
}: {
  reward: Reward
  close: () => void
  apply: (r: Reward) => void
}) {
  const guarded = reward.kind === 'guard'
  const [rules, set] = useState(() =>
    fromRules(reward.kind === 'program' || guarded ? reward.check : savedChecks),
  )
  const [error, report] = useState('')
  return (
    <Modal
      title="Train with your own reward"
      subtitle={
        guarded
          ? 'The original distance reward is paid only when all selected conditions hold.'
          : 'Full credit requires every condition. Each partial match earns a share of 0.15 points.'
      }
      onClose={close}
    >
      <RuleEditor channels={Object.keys(signals)} rules={rules} update={set} />
      <div className="lab-custom">
        {error && <p role="alert">{error}</p>}
        <p>
          Use meters and seconds. The tray floor sits 0.009 m above the table. The controller will
          search all {ACTIONS.length} actions again.
        </p>
        <button className="secondary" onClick={() => set(fromRules(savedChecks))}>
          Restore defaults
        </button>
        <button
          className="primary"
          onClick={() => {
            try {
              apply(
                guarded
                  ? { kind: 'guard', check: compileCheck(rules), source: 'Distance + rules' }
                  : { kind: 'program', check: compileCheck(rules), source: 'Custom rules' },
              )
            } catch (e) {
              report((e as Error).message)
            }
          }}
        >
          Train controller
        </button>
      </div>
    </Modal>
  )
}

export function Search({ e, index }: { e: Experiment; index: number }) {
  const { training: t, delay, testSeed } = e
  const [which, select] = useState<number>()
  const at = which ?? ACTIONS.indexOf(t.selected[1])
  const point = t.scores[at]
  const metrics = summarize(e, 1)
  return (
    <details className="training-details">
      <summary>
        Why did it choose this timing?
        <ChevronDown size={17} />
      </summary>
      <div className="search-content">
        <div>
          <h2>Reward by open command</h2>
          <p>
            Each bar averages {TRAIN} training attempts. Select a command time to compare the two
            rewards.
          </p>
          <div className="search-legend">
            <span>Distance only</span>
            <span>{rewardName(t.reward)}</span>
          </div>
          <div className="sweep" role="group" aria-label="Training reward by command time">
            {t.scores.map(({ command, xy, patch }, i) => (
              <button
                key={i}
                aria-label={`${commandTime(command)}, A ${xy.toFixed(4)}, B ${patch.toFixed(4)}`}
                aria-pressed={i === at}
                onClick={() => select(i)}
                onFocus={() => select(i)}
                onPointerEnter={() => select(i)}
              >
                <i style={{ height: xy * 100 + '%' }} />
                <i style={{ height: patch * 100 + '%' }} />
              </button>
            ))}
          </div>
          <div className="sweep-scale">
            <span>150 ms</span>
            <span>800 ms</span>
            <span>Never</span>
          </div>
          <div className="sweep-data" aria-live="polite">
            <b>{commandTime(point.command)}</b>
            <span>A {point.xy.toFixed(5)}</span>
            <span>B {point.patch.toFixed(5)}</span>
          </div>
        </div>
        <div className="search-method">
          <h2>
            {ACTIONS.length} actions, {TRAIN * ACTIONS.length} training attempts
          </h2>
          <p>
            We vary when a gripper opens along a fixed path. Both rewards see the same attempts with
            small changes in travel time, jaw delay and release velocity. Each controller keeps the
            command with the highest mean reward.
          </p>
          <p>
            MuJoCo simulates the cube after release. A separate check at {HZ} Hz requires floor contact,
            the entire cube inside the tray and speed at most 20 mm/s for the last 500 ms. Reward rules
            see {SAMPLES} Hz logs.
          </p>
          <p>
            Controller B earned at least 0.8 points on {metrics.failures} failed{' '}
            {metrics.failures === 1 ? 'trial' : 'trials'} out of {TEST}. These results apply to this
            timing problem in simulation.
          </p>
          <dl>
            <div>
              <dt>Training</dt>
              <dd>
                {t.delay} ms · seeds {t.seed}–{t.seed + TRAIN - 1}
              </dd>
            </div>
            <div>
              <dt>Test</dt>
              <dd>
                {delay} ms · seeds {testSeed}–{testSeed + TEST - 1}
              </dd>
            </div>
          </dl>
          <div className="data-links">
            <button
              onClick={() =>
                download(
                  'release-experiment.json',
                  JSON.stringify(exportLab(e, index), null, 2),
                  'application/json',
                )
              }
            >
              <Download size={14} /> Results
            </button>
            <button
              onClick={() =>
                download('paired-log.json', JSON.stringify(distanceLog(e, index)), 'application/json')
              }
            >
              <Download size={14} /> Distance log
            </button>
            <a target="_blank" rel="noreferrer" href={repository + '/blob/main/docs/experiment.md'}>
              Protocol <ArrowUpRight size={14} />
            </a>
          </div>
        </div>
      </div>
    </details>
  )
}

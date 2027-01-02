import { Study } from './device/Study'
import { Benchmark } from './Benchmark'
import { useEffect, useState } from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  Download,
  ExternalLink,
  Eye,
  ShieldCheck,
  X,
} from 'lucide-react'
import { statistics, type EvalRow } from '../shared/stats'
import { base, repository } from './data'

interface LearnProps {
  choose: (id: string) => void
}
const rr = 'https://huggingface.co/datasets/teetone/RoboReward'
const helm = 'https://crfm.stanford.edu/helm/robo-reward-bench/v0.0.1/#/leaderboard'
const revision = '469b9af76e8539e8d2ac553b081307738fd92ca5'
const pct = (x: number) => (100 * x).toFixed(1) + '%'
type RecordSet = { source: 'helm' | 'live'; models: string[]; data: EvalRow[] }

export function Evaluation({ choose }: LearnProps) {
  const [record, setRecord] = useState<RecordSet>()
  const [problem, setProblem] = useState(false)
  const [local, showDevice] = useState(true)
  const [filter, setFilter] = useState<'All' | 'Errors' | 'Review'>('All')
  useEffect(() => {
    fetch(base('evaluation.json'))
      .then((r) => r.json())
      .then(setRecord)
      .catch(() => setProblem(true))
  }, [])
  if (!record)
    return (
      <main className="shell loading">
        {problem ? (
          <a href={repository + '/tree/main/eval'}>View the evaluation files on GitHub</a>
        ) : (
          'Loading evaluation…'
        )}
      </main>
    )
  const s = statistics(record.data),
    external = record.source === 'helm'
  const items = s.rows.filter(
    (r) => filter === 'All' || (filter === 'Errors' ? r.correct === false : r.correct === null),
  )
  return (
    <main className="shell learn evaluation">
      <div className="lab-kicker">
        <i /> Evaluation <span>/</span> RoboReward
      </div>
      <h1>Can you trust a video grade?</h1>
      <div className="eval-switch" role="group" aria-label="Evaluation source">
        <button aria-pressed={local} onClick={() => showDevice(true)}>
          On-device · Gemini Nano
        </button>
        <button aria-pressed={!local} onClick={() => showDevice(false)}>
          {external ? 'Stanford HELM' : 'Gemini API & HELM'}
        </button>
      </div>
      {local ? (
        <Study labels={record.data} />
      ) : (
        <>
          <div className="eval-source">
            <ShieldCheck size={19} />
            <div>
              <b>{external ? 'External benchmark replay' : 'Failure Lens video evaluation'}</b>
              <p>
                {external ? (
                  <>
                    This measures the app’s decision rule on{' '}
                    <a href={helm} target="_blank" rel="noreferrer">
                      Stanford HELM’s published Gemini 3 Pro and Flash scores
                    </a>
                    . The live Helium pipeline requires a separate evaluation.
                  </>
                ) : (
                  <>
                    We ran this app’s two independent <b>{record.models[0]}</b> inspections on each
                    original video. The inputs withheld labels, scores and filenames.
                  </>
                )}
              </p>
            </div>
          </div>
          <div className="eval-metrics panel">
            <div>
              <span>Agreement</span>
              <b>{pct(s.agreement)}</b>
              <small>
                {s.correct} of {s.decided} decisions
              </small>
            </div>
            <div>
              <span>Coverage</span>
              <b>{pct(s.decided / s.n)}</b>
              <small>{s.n - s.decided} sent to review</small>
            </div>
            <div>
              <span>False successes</span>
              <b>{s.falseWins}</b>
              <small>of {s.failures} decided failures</small>
            </div>
            <div>
              <span>Near misses caught</span>
              <b>
                {s.nearCorrect} / {s.near}
              </b>
              <small>among decided near misses</small>
            </div>
          </div>
          <div className="eval-note">
            The 95% Wilson interval for agreement is {pct(s.interval[0])}–{pct(s.interval[1])}. This
            small, stratified sample measures final outcomes. It cannot validate event timing, causal
            explanations, or safety on new hardware.
          </div>
          <section className="panel eval-detail">
            <div className="strip-head">
              <h2>Clip-level decisions</h2>
              <div className="filters">
                {(['All', 'Errors', 'Review'] as const).map((k) => (
                  <button key={k} aria-pressed={filter === k} onClick={() => setFilter(k)}>
                    {k}
                  </button>
                ))}
              </div>
            </div>
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Task</th>
                    <th>Human label</th>
                    <th>{external ? 'Pro' : 'Pass 1'}</th>
                    <th>{external ? 'Flash' : 'Pass 2'}</th>
                    <th>Decision</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((r) => {
                    const i = record.data.findIndex((d) => d.index === r.index)
                    const grades = (record.data[i] as EvalRow & { grades?: number[] }).grades
                    return (
                      <tr key={r.index}>
                        <td>
                          <a
                            href={`${rr}/blob/${revision}/test/${r.file}`}
                            target="_blank"
                            rel="noreferrer"
                          >
                            {r.task} <ExternalLink size={12} />
                          </a>
                        </td>
                        <td>
                          {r.grade === 5 ? 'Success' : r.grade === 4 ? 'Near miss' : 'Failure'} ·{' '}
                          {r.grade}
                        </td>
                        <td>{external ? (grades?.[0] ?? '—') : r.primary + '%'}</td>
                        <td>{external ? (grades?.[1] ?? '—') : r.secondary + '%'}</td>
                        <td
                          className={
                            r.correct ? 'success-text' : r.correct === null ? '' : 'danger-text'
                          }
                        >
                          <b>
                            {r.correct ? (
                              <Check size={14} />
                            ) : r.correct === null ? (
                              <Eye size={14} />
                            ) : (
                              <X size={14} />
                            )}
                            {r.verdict === null ? 'Review' : r.verdict ? 'Success' : 'Failure'}
                          </b>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
              {items.length === 0 && <p>No records in this filter.</p>}
            </div>
          </section>
          <Benchmark />
          <section className="reading">
            <h2>Scoring protocol</h2>
            <p>
              We fixed a seed of 20270101 and sampled 12 complete attempts (grade 5), six near misses
              (4) and two of each lower grade (1–3). Human-verified grades come from Lee et al.,
              RoboReward, CC BY 4.0.
            </p>
            <p>
              {external
                ? 'Each published 1–5 score becomes a binary vote. Only 5 counts as complete. A blank score or split vote triggers review.'
                : 'Success requires agreement above 50% on both inspections. Split votes, a 50% reading, or means from 40% to 60% inclusive trigger review.'}{' '}
              Reviewed clips count against coverage. Agreement uses only decided clips. Counting every
              review as a miss gives {s.correct}/{s.n} ({pct(s.correct / s.n)}).
            </p>
            <div className="text-links">
              <a href={base('evaluation.json')} download>
                <Download size={15} />
                Download scores
              </a>
              <a href={repository + '/tree/main/eval'} target="_blank" rel="noreferrer">
                Reproduce evaluation <ArrowUpRight size={15} />
              </a>
            </div>
          </section>
        </>
      )}
      <button className="primary" onClick={() => choose('place')}>
        Explore a failure <ArrowRight size={16} />
      </button>
    </main>
  )
}

export function Method({ live, choose }: LearnProps & { live: boolean }) {
  return (
    <main className="shell learn method notes">
      <div className="lab-kicker">
        <i /> Method <span>/</span> Release timing
      </div>
      <h1>What counts as a placement?</h1>
      <p className="lead">
        A cube directly over the tray can look perfect from above. These three side views show how much
        the reward can miss.
      </p>
      <div className="case-triptych">
        {[
          ['hero', 'Distance only', 'The jaws stay shut.', '103 mm above the floor'],
          ['air', 'Distance + open', 'The clock runs out.', '34 mm above the floor'],
          ['landing', 'Release + settle', 'The cube comes to rest.', '671 ms at rest'],
        ].map(([id, name, desc, reading]) => (
          <figure key={id}>
            <img src={base(id + '.webp')} width="720" height="525" alt={desc} />
            <figcaption>
              <h2>{name}</h2>
              <span>{reading}</span>
            </figcaption>
          </figure>
        ))}
      </div>
      <p className="photo-note">
        Blender renders of the first test trial for each reward, at the same 1.6 s deadline.
      </p>
      <article className="lab-notes">
        <section>
          <h2>How the controller learns</h2>
          <div>
            <p>
              The arm follows a fixed path. The controller chooses when to open, including the option to
              stay shut. Each of the 28 commands gets 12 attempts with different travel times, jaw
              delays and release velocities. Both rewards see exactly the same motion.
            </p>
            <p>
              A maximizes its horizontal alignment. B follows the rule you select. Each keeps a command
              with the highest mean reward. A tie favors keeping the jaws closed, then the middle of the
              widest group of winning times.
            </p>
            <p>
              MuJoCo simulates the cube after release. A separate referee tests floor contact, the
              entire cube’s footprint and a speed limit of 20 mm/s for the final half second. This
              experiment tests one timing decision. A physical robot also needs reliable perception,
              grasping and motion control.
            </p>
            <div className="text-links">
              <a href="#lab">
                Run the experiment <ArrowRight size={15} />
              </a>
              <a href={repository + '/blob/main/docs/experiment.md'}>
                Physics and seeds <ArrowUpRight size={15} />
              </a>
            </div>
          </div>
        </section>
        <section>
          <h2>Where Gemini helps</h2>
          <div>
            <p>
              We gave Gemini Nano a precise specification in English. It extracted five conditions and a
              time window. The browser checks the returned values, turns millimeters into meters and
              evaluates the conditions on recorded signals. Only validated comparisons enter the reward.
            </p>
            <p>
              In the lab, choose <b>Explore Gemini Nano’s rule</b> to see the instruction and response.
              Every browser can train on the saved replies. Supported Chrome desktops can run a new
              prompt locally. A model download may be required.
            </p>
            <p>
              The same model can inspect video. In five runs of a question about a real gripper, it
              called the open jaws closed four times. For an independent measurement, we checked two
              fixed regions where the open jaws appear. That test depends on the camera position.
            </p>
            <div className="text-links">
              <a href="#field">
                See the clips <ArrowRight size={15} />
              </a>
              <a href="#evaluation">
                Review the errors <ArrowRight size={15} />
              </a>
            </div>
          </div>
        </section>
        <section>
          <h2>When a fix fails</h2>
          <div>
            <p>
              We asked Gemini Nano to pick one of eight checks after seeing a labeled miss and a
              successful placement. We ran five pairs five times each. With final images alone, its
              check separated the pair in 17 of 25 requests. With sensor logs, it worked in 20 of 25.
            </p>
            <p>
              In the first run with logs, Gemini tried to reject a cube for being 12 mm off center. The
              limit was 62 mm. When we reported that both trials passed, it switched to speed. The cube
              had stopped 21 ms too late.
            </p>
            <p>
              Only one of the five runs with logs solved the whole challenge without feedback. These are
              repeated requests on five designed simulator cases.
            </p>
            <div className="text-links">
              <a href="#repair">
                Try the repair <ArrowRight size={15} />
              </a>
              <a href="#repair/55">
                See a rim landing <ArrowRight size={15} />
              </a>
              <a href={repository + '/blob/main/eval/repair.md'}>
                Study and answers <ArrowUpRight size={15} />
              </a>
            </div>
          </div>
        </section>
        <section>
          <h2>From failure to practice</h2>
          <div>
            <p>
              The inspector groups the moments where a task goes wrong. Compare a missed release with a
              completed placement, edit the conditions and replay the fix. Each failure includes a
              training exercise, difficulty levels and a Python check.
            </p>
            <p>
              Our three bundled examples use original scripted motion and recorded state. A high score
              on a failed attempt identifies a mismatch. It cannot tell us whether the controller
              deliberately exploited it.
            </p>
            <button className="text-link" onClick={() => choose('place')}>
              Open this rollout <ArrowRight size={15} />
            </button>
          </div>
        </section>
        <section>
          <h2>Data and model access</h2>
          <div>
            <p>
              <b>
                {live
                  ? 'The Gemini API connection is configured.'
                  : 'The Gemini API server is off here.'}
              </b>{' '}
              Local checks and private video review stay in the browser. On-device inference uses
              Chrome’s Prompt API. The app never sends those files to a model server.
            </p>
            <p>
              The optional server uses Google’s GenAI SDK. Two Gemini requests independently examine
              video or telemetry with the payout and labels hidden. A third sees the reward, groups
              failures and proposes training tasks. Human or simulator labels take priority. A split
              vote goes to review.
            </p>
            <p>
              API analyses send your inputs to Google. Share only de-identified material you have
              permission to use. Check model suggestions and measurements before putting a robot to
              work.
            </p>
            <div className="text-links">
              <a href={repository + '#setup'}>
                Server setup <ArrowUpRight size={15} />
              </a>
              <a href={repository + '/blob/main/docs/third-party.md'}>
                Sources and credits <ArrowUpRight size={15} />
              </a>
              <a href={base('third-party.txt')}>
                Licenses <ArrowUpRight size={15} />
              </a>
            </div>
          </div>
        </section>
      </article>
    </main>
  )
}

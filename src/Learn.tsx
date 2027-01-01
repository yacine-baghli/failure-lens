import { Benchmark } from './Benchmark'
import { useEffect, useState } from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  ChartNoAxesColumn,
  Check,
  Download,
  ExternalLink,
  Eye,
  Layers,
  ScanSearch,
  ShieldCheck,
  Sparkles,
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
    <main className="shell learn">
      <div className="eyebrow">
        <ChartNoAxesColumn size={16} />
        Evaluation
      </div>
      <h1>How often does the judge agree?</h1>
      <p className="lead">
        We compared the outcome decision with {s.n} human-verified labels from{' '}
        <a href={rr} target="_blank" rel="noreferrer">
          RoboRewardBench <ArrowUpRight size={15} />
        </a>
        . Six clips show a near miss, where the last step matters most.
      </p>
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
                We ran this app’s two independent <b>{record.models[0]}</b> inspections on each original
                video. The inputs withheld labels, scores and filenames.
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
        The 95% Wilson interval for agreement is {pct(s.interval[0])}–{pct(s.interval[1])}. This small,
        stratified sample measures final outcomes. It cannot validate event timing, causal explanations,
        or safety on new hardware.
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
                      {r.grade === 5 ? 'Success' : r.grade === 4 ? 'Near miss' : 'Failure'} · {r.grade}
                    </td>
                    <td>{external ? (grades?.[0] ?? '—') : r.primary + '%'}</td>
                    <td>{external ? (grades?.[1] ?? '—') : r.secondary + '%'}</td>
                    <td
                      className={r.correct ? 'success-text' : r.correct === null ? '' : 'danger-text'}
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
          We fixed a seed of 20270101 and sampled 12 complete attempts (grade 5), six near misses (4)
          and two of each lower grade (1–3). Human-verified grades come from Lee et al., RoboReward, CC
          BY 4.0.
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
      <button className="primary" onClick={() => choose('place')}>
        Explore a failure <ArrowRight size={16} />
      </button>
    </main>
  )
}

export function Method({ live, choose }: LearnProps & { live: boolean }) {
  const steps = [
    {
      icon: Eye,
      name: 'Observe the attempt',
      copy: 'Gemini Helium reads video frames and numeric state changes before seeing any reward or success label. It describes the goal, where each transition breaks, and what visibly changed.',
    },
    {
      icon: ScanSearch,
      name: 'Check the outcome twice',
      copy: 'A fresh Gemini request inspects the final state in reverse. The two readings can disagree. The app flags split votes and borderline estimates, and favors a recorded label when one is supplied.',
    },
    {
      icon: Layers,
      name: 'Group failures and design training',
      copy: 'Gemini clusters the evidence, identifies controllable variations, and writes rules over available signals. Frequency counts distinct affected rollouts. Suggested training settings still need simulator trials.',
    },
    {
      icon: ShieldCheck,
      name: 'Replay the reward',
      copy: 'The browser evaluates the rules on every trace. A complete pass earns 1. Otherwise shaping credit is at most 0.15. You can inspect the before-and-after table, test the curriculum checks, and export Python.',
    },
  ]
  return (
    <main className="shell learn method">
      <div className="eyebrow">
        <Sparkles size={16} />
        Method
      </div>
      <h1>A high reward can hide a failed task.</h1>
      <p className="lead">
        Failure Lens helps robotics teams find the attempts worth retraining, even when the reward
        function says everything worked.
      </p>
      <div className="method-demo panel">
        <img
          src={base('examples/place/1.webp')}
          alt="Robot holding an orange cube directly above the tray"
        />
        <div>
          <h2>One point for hovering</h2>
          <p>
            The orange cube is centered over the tray, so horizontal distance pays the maximum reward.
            The gripper never releases it.
          </p>
          <button className="text-link" onClick={() => choose('place')}>
            Open this rollout <ArrowRight size={15} />
          </button>
        </div>
      </div>
      <h2>How the Gemini pipeline works</h2>
      <div className="method-list">
        {steps.map(({ icon: Icon, name, copy }) => (
          <div key={name}>
            <div>
              <Icon size={20} />
            </div>
            <div>
              <h3>{name}</h3>
              <p>{copy}</p>
            </div>
          </div>
        ))}
      </div>
      <section className="reading">
        <h2>Where the evidence comes from</h2>
        <p>
          {live
            ? 'This server has a live Gemini route.'
            : 'This public replay build works locally in your browser. Live video analysis needs a server with Gemini access.'}{' '}
          The source below the chart identifies each result. Local checks use explicit telemetry rules
          and do not call a model. The example clips were rendered from an original kinematic
          simulation.
        </p>
        <p>
          Gemini estimates and visual flags can be wrong. Verify contact, clearance, and timing against
          independent measurements before deployment. An unexpected payout is evidence of a mismatch,
          not proof that a policy deliberately cheated.
        </p>
        <p>
          For professional use by adults. Share only de-identified material you have permission to use.
          The server reads input in memory and forwards live analyses to Google Gemini. Your local
          replay stays on your device.
        </p>
        <div className="text-links">
          <a href={repository + '#method'} target="_blank" rel="noreferrer">
            Research and architecture <ArrowUpRight size={15} />
          </a>
          <a href={repository + '#setup'} target="_blank" rel="noreferrer">
            Server setup <ArrowUpRight size={15} />
          </a>
        </div>
      </section>
    </main>
  )
}

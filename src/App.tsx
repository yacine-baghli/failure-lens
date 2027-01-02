import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Lab, type LabState } from './lab/Lab'
import { batchFor, signals as labSignals } from './lab/bridge'
import type { Pair } from './lab/model'
import { Field } from './Field'
import { Demo } from './Demo'
import { ReviewOutcomes } from './Review'
import { RewardEditor } from './RewardEditor'
import { Compare } from './Compare'
import {
  CirclePlay,
  Columns2,
  AlertTriangle,
  ArrowUpRight,
  Check,
  ChevronDown,
  Clock3,
  Download,
  FlaskConical,
  LoaderCircle,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Upload,
  X,
} from 'lucide-react'
import { EXAMPLES } from '../shared/input'
import { results } from '../shared/checks'
import { contracts, telemetryReport } from '../shared/reference'
import type { Report, ReviewLabels, Check as Program } from '../shared/types'
import {
  base,
  asset,
  activeCheck,
  repository,
  loadExample,
  includesAI,
  requestAnalysis,
  titles,
  count,
  type Draft,
  type Page,
  type Session,
  type Pane,
} from './data'
import {
  CodeModal,
  ExportModal,
  ProgressModal,
  UploadModal,
  Modal,
  type ActivityInfo,
  type ProgramInfo,
} from './Dialog'
import { RolloutStrip, Viewer, type Cue } from './Viewer'
import { Panels } from './Panels'
import { Timeline } from './Timeline'
import { Evaluation, Method } from './Learn'

const available = EXAMPLES.filter((id) => import.meta.env.VITE_CASES.split(',').includes(id))
const Repair = lazy(() => import('./repair/Repair'))
const nav = [
  ['lab', 'Reward lab'],
  ['repair', 'Repair'],
  ['workspace', 'Inspector'],
  ['field', 'Field test'],
  ['evaluation', 'Evaluation'],
  ['method', 'Method'],
] as const
function readRoute() {
  const key = window.location.hash.slice(1)
  return {
    page: (/^repair(\/\d{1,2}(\/lower)?)?$/.test(key)
      ? 'repair'
      : key === 'evaluation' || key === 'method' || key === 'demo' || key === 'field'
        ? key
        : key === 'workspace' || available.some((id) => id === key)
          ? 'workspace'
          : 'lab') as Page,
    example: available.find((id) => key === id),
  }
}
function Header({ page, open, go }: { page: Page; open: () => void; go: (p: Page) => void }) {
  return (
    <header className="header">
      <div className="shell head-inner">
        <button onClick={() => go('lab')} className="brand">
          <img src={base('lens.svg')} alt="" />
          Failure Lens
        </button>
        <nav aria-label="Main navigation">
          {nav.map(([id, label]) => (
            <button
              key={id}
              onClick={() => go(id)}
              aria-label={label}
              aria-current={id === page ? 'page' : undefined}
            >
              {id === 'lab' ? (
                <>
                  <span className="wide-tab">{label}</span>
                  <span className="short-tab">Lab</span>
                </>
              ) : (
                label
              )}
            </button>
          ))}
        </nav>
        <div className="head-actions">
          <a href={repository} target="_blank" rel="noreferrer" className="github">
            GitHub <ArrowUpRight size={15} />
          </a>
          <button
            className="watch-film"
            onClick={() => go('demo')}
            aria-current={page === 'demo' ? 'page' : undefined}
          >
            <CirclePlay size={16} /> Demo
          </button>
          <button aria-label="Upload rollouts" className="dark-btn" onClick={open}>
            <Upload size={15} />
            <span>
              Upload <span>rollouts</span>
            </span>
          </button>
        </div>
      </div>
    </header>
  )
}
function Choose({ session, choose }: { session: Session; choose: (id: string) => void }) {
  const [show, set] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!show) return
    const outside = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) set(false)
    }
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') set(false)
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [show])
  return (
    <div className="chooser" ref={ref}>
      <h1>
        {available.length === 1 && session.example ? (
          session.title
        ) : (
          <button
            onClick={() => set((v) => !v)}
            aria-label={session.title + ', choose example'}
            aria-expanded={show}
          >
            {session.title}
            <ChevronDown size={21} />
          </button>
        )}
      </h1>
      {show && (
        <div className="choices">
          <p>Example batches</p>
          {available.map((id, i) => (
            <button
              key={id}
              onClick={() => {
                set(false)
                choose(id)
              }}
            >
              <img src={asset(id, '1.webp')} alt="" />
              <div>
                <b>{titles[id]}</b>
                <span>{[6, 5, 4][i]} rollouts</span>
              </div>
              {id === session.example?.id && <Check size={16} />}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function Workspace({
  session,
  choose,
  live,
  rerun,
  onReplace,
  onEdit,
  onReview,
  train,
}: {
  train: () => void
  session: Session
  onReview: (labels?: ReviewLabels) => void
  choose: (id: string) => void
  live: boolean
  rerun: () => void
  onReplace: (report: Report) => void
  onEdit: (check?: Program) => void
}) {
  const { batch, report, example } = session
  const rows = useMemo(
    () => results(batch, report, session.manualCheck, session.labels),
    [batch, report, session.manualCheck, session.labels],
  )
  const initial = rows.find((r) => r.falseWin) ?? rows.find((r) => r.events.length) ?? rows[0]
  const pos = session.simulated
    ? batch.episodes[0].duration
    : example?.id === 'place'
      ? 5.08
      : (example?.posterTime ?? initial.events[0]?.start ?? 0)
  const [cue, setCue] = useState<Cue>({ i: initial.index, t: pos, play: false, preview: true })
  const [time, setTime] = useState(pos)
  const [open, setOpen] = useState(() =>
    report.clusters.findIndex((c) => initial.events.some((e) => c.events.includes(e.id))),
  )
  const [pane, setPane] = useState<Pane>('map')
  const [code, setCode] = useState<ProgramInfo | null>(null),
    [exporting, setExport] = useState(false),
    [evidence, setEvidence] = useState(false)
  const focus = useCallback(
    (i: number, t?: number, play = false, incident?: string) => {
      const row = rows[i]
      const when = Math.min(
        batch.episodes[i].duration,
        Math.max(0, t ?? row.events[0]?.start ?? example?.posterTime ?? 0),
      )
      setTime(when)
      setCue({ i, t: when, play, preview: t === undefined, incident })
      if (incident || i !== cue.i) {
        const g = report.clusters.findIndex((group) =>
          incident
            ? group.events.includes(incident)
            : row.events.some((e) => group.events.includes(e.id)),
        )
        setOpen(g)
      }
    },
    [rows, batch, example, report, cue.i],
  )
  const row = rows[cue.i]
  const [editing, setEditing] = useState(false)
  const [reviewing, setReviewing] = useState(false)
  const [compare, setCompare] = useState(false)
  const [notice, setNotice] = useState('')
  const [testId, setTest] = useState(0)
  useEffect(() => {
    if (testId && window.matchMedia('(max-width: 900px)').matches)
      document.querySelector('.inspector')?.scrollIntoView({ block: 'start' })
  }, [testId])
  function showReplay() {
    const n = rows.filter((r) => r.success !== null && r.success === r.fixed.success).length
    const verified = rows.filter((r) => r.success !== null).length
    setPane('audit')
    setTest((v) => v + 1)
    setNotice(
      verified
        ? `Replay finished · ${n} of ${verified} outcomes matched`
        : 'Replay finished · no independent labels',
    )
    setTimeout(() => setNotice(''), 4000)
  }
  return (
    <main className="shell workspace">
      <div className="summary">
        <div className="intro">
          <div className="title-line">
            <Choose session={session} choose={choose} />
            <span className="meta-count">{count(batch.episodes.length, 'rollout')}</span>
          </div>
          <p>{batch.task || report.observation.task}</p>
        </div>
        <div className="run-actions">
          {rows.length > 1 && (
            <button
              className="secondary compare-button"
              aria-label="Compare rollouts"
              title="Compare two rollouts"
              onClick={() => {
                focus(cue.i, time)
                setCompare(true)
              }}
            >
              <Columns2 size={16} />
              <span>Compare</span>
            </button>
          )}
          <button
            className="secondary export-button"
            aria-label="Export"
            title="Export"
            onClick={() => setExport(true)}
          >
            <Download size={16} />
            <span>Export</span>
          </button>
          {live && (
            <button className="secondary gemini-action" onClick={rerun}>
              <Sparkles size={16} />
              {session.source === 'live' ? 'Reanalyze' : 'Run with Gemini'}
            </button>
          )}
          <button className="primary" onClick={showReplay}>
            <FlaskConical size={16} />
            Test reward fix
          </button>
        </div>
      </div>
      {session.simulated && (
        <p className="pair-note">
          Both trials use the original distance score here. The physical labels come from MuJoCo. Use
          the reward audit to replay the fix on both logs.
        </p>
      )}
      <div className="layout">
        <div className="playback">
          <Viewer {...{ cue, focus, session, rows, time }} onTime={setTime} />
          <Timeline session={session} row={row} time={time} focus={focus} patched={pane === 'audit'} />
          <div className="evidence-bar">
            <button onClick={() => setEvidence(true)}>
              {report.model ? <Sparkles size={14} /> : <ShieldCheck size={14} />}
              {report.model
                ? `${session.source === 'saved' ? 'Saved' : 'Live'} · ${report.model}`
                : example
                  ? 'Simulation checks'
                  : session.simulated
                    ? 'MuJoCo checks'
                    : 'Local checks'}
              <span>View evidence</span>
              <ArrowUpRight size={13} />
            </button>
            <span>
              <Clock3 size={13} />
              {batch.episodes[cue.i].duration.toFixed(1)} s ·{' '}
              {session.simulated
                ? 'MuJoCo'
                : example
                  ? 'Simulation'
                  : session.playback[cue.i]
                    ? 'Video'
                    : 'Log'}
            </span>
          </div>
        </div>
        <Panels
          train={
            (session.simulated || example?.id === 'place') &&
            activeCheck(session).length > 0 &&
            activeCheck(session).every((rule) => Object.hasOwn(labSignals, rule.signal))
              ? train
              : undefined
          }
          selected={cue.incident}
          review={() => {
            focus(cue.i, time)
            setReviewing(true)
          }}
          edit={() => {
            focus(cue.i, time)
            setEditing(true)
          }}
          {...{ session, rows, pane, setPane, focus, open, setOpen, testId }}
          index={cue.i}
          showCode={(name, rules, reward) => setCode({ name, rules, reward })}
        />
      </div>
      <RolloutStrip session={session} rows={rows} focus={focus} index={cue.i} />
      {(available.length > 1 || !example) && (
        <section className="example-bottom">
          <h2>Explore examples</h2>
          <div>
            {available.map((id, i) => (
              <button key={id} onClick={() => choose(id)} aria-pressed={id === example?.id}>
                <img src={asset(id, '1.webp')} loading="lazy" alt="" />
                <div>
                  <strong>{titles[id]}</strong>
                  <span>{['Horizontal distance', 'Object identity', 'Peak closure'][i]}</span>
                </div>
                {id === example?.id ? <Check size={16} /> : <ArrowUpRight size={16} />}
              </button>
            ))}
          </div>
        </section>
      )}
      {reviewing && (
        <ReviewOutcomes
          session={session}
          rows={rows}
          index={cue.i}
          close={() => setReviewing(false)}
          apply={(labels) => {
            onReview(labels)
            setReviewing(false)
            setNotice('Review applied · reward audit updated')
            setTimeout(() => setNotice(''), 3500)
          }}
        />
      )}
      {editing && (
        <RewardEditor
          session={session}
          rows={rows}
          close={() => setEditing(false)}
          apply={(check) => {
            onEdit(check)
            setEditing(false)
            setPane('audit')
            setTest((n) => n + 1)
          }}
        />
      )}
      {compare && (
        <Compare session={session} rows={rows} index={cue.i} close={() => setCompare(false)} />
      )}
      {code && <CodeModal source={code} session={session} close={() => setCode(null)} />}
      {exporting && <ExportModal session={session} close={() => setExport(false)} />}
      {evidence && (
        <Modal title="Evidence and provenance" onClose={() => setEvidence(false)}>
          <div className="reading">
            <b>Success criterion</b>
            <p>{example?.criterion || report.observation.criterion}</p>
            {report.model ? (
              <>
                <b>
                  {report.model} · {session.source === 'live' ? 'Live' : 'Saved'} analysis
                </b>
                <p>
                  {report.usage.calls} calls · {new Date(report.generatedAt).toLocaleString()} ·{' '}
                  {(report.elapsedMs / 1000).toFixed(1)} s
                </p>
                <b>Observation · {report.observation.readings[cue.i].probability}% estimated success</b>
                <p>{report.observation.readings[cue.i].outcome}</p>
                <b>Second inspection · {report.reviews[cue.i].probability}%</b>
                <p>{report.reviews[cue.i].outcome}</p>
                {row.uncertain && (
                  <p>
                    The judges disagree or the estimate is borderline. Inspect the clip before training.
                  </p>
                )}
                {example && (
                  <button
                    className="secondary"
                    onClick={() => onReplace(telemetryReport(batch, contracts[example.id], example))}
                  >
                    Compare with simulator checks
                  </button>
                )}
              </>
            ) : (
              <>
                <b>{example ? 'Simulator measurements' : 'Trace measurements'}</b>
                <p>{report.observation.readings[cue.i].outcome}</p>
                <p>
                  {example
                    ? 'These original Blender clips share a clock with the 12 Hz simulator telemetry. Failure labels and drills come from explicit task rules.'
                    : session.simulated
                      ? 'The gripper follows a fixed trajectory. MuJoCo simulates the cube once released. The physical test runs at 240 Hz and the reward audit uses 120 Hz telemetry.'
                      : 'The checks run locally on the supplied signals and conditions.'}{' '}
                  This analysis made no model calls.
                </p>
              </>
            )}
            {row.source === 'human' && (
              <p>
                Your review marks this attempt as {row.success ? 'successful' : 'failed'}. The original
                analysis remains unchanged.
              </p>
            )}
            {row.source === 'deferred' && (
              <p>You marked this attempt unsure. It stays out of reward gaps and tests.</p>
            )}
            <b>Reward gap</b>
            <p>
              A gap occurs when the last logged payout crosses {formatThreshold(batch.threshold)} on an
              unsuccessful rollout, or stays below it on a success. A mismatch alone cannot establish
              intent.
            </p>
          </div>
        </Modal>
      )}
      {notice && (
        <div className="toast" role="status">
          <Check size={16} />
          {notice}
        </div>
      )}
    </main>
  )
}
function formatThreshold(v: number) {
  return Number(v.toFixed(4)).toString()
}

export default function App() {
  const [page, setPage] = useState<Page>(readRoute().page)
  const [session, setSession] = useState<Session>()
  const [lab, setLab] = useState<LabState>({})
  const [live, setLive] = useState(false)
  const [upload, setUpload] = useState(false)
  const [lastDraft, setLastDraft] = useState<Draft>()
  const [progress, setProgress] = useState<ActivityInfo>()
  const [error, setError] = useState(''),
    [loading, setLoading] = useState(false)
  const controller = useRef<AbortController | null>(null)
  const [revision, setRevision] = useState(0)
  const seq = useRef(0)
  function replace(value: Session) {
    setSession((old) => {
      if (old && !old.example && old.playback !== value.playback)
        old.playback.forEach((url) => URL.revokeObjectURL(url))
      return value
    })
    setRevision((n) => n + 1)
    setPage('workspace')
    window.history.replaceState(null, '', `#${value.example?.id ?? 'workspace'}`)
    window.scrollTo({ top: 0 })
  }
  function choose(id: string) {
    const tag = ++seq.current
    setLoading(true)
    setError('')
    loadExample(id)
      .then((value) => {
        if (tag === seq.current) replace(value)
      })
      .catch((e) => {
        if (tag === seq.current) setError(e.message)
      })
      .finally(() => {
        if (tag === seq.current) setLoading(false)
      })
  }
  function inspect(pair: Pair) {
    seq.current++
    const batch = batchFor(pair)
    const report = telemetryReport(batch, contracts.place, { id: 'cell', criterion: batch.criterion! })
    window.history.pushState(null, '', '#workspace')
    replace({
      title: 'Release timing',
      source: 'local',
      batch,
      report,
      simulated: pair,
      playback: ['', ''],
    })
  }
  function train() {
    if (!session) return
    setLab({
      intent: {
        kind: 'program',
        check: activeCheck(session),
        source: session.manualCheck
          ? 'Edited reward'
          : session.report.model
            ? 'Gemini rules'
            : 'Inspector rules',
      },
    })
    go('lab')
  }
  function go(p: Page) {
    seq.current++
    setLoading(false)
    window.location.hash = p === 'workspace' ? (session?.example?.id ?? 'workspace') : p
    setPage(p)
    window.scrollTo({ top: 0 })
  }
  useEffect(() => {
    function onRoute() {
      const r = readRoute()
      setPage(r.page)
      window.scrollTo({ top: 0 })
      if (r.page === 'workspace' && (!session || (r.example && r.example !== session.example?.id)))
        choose(r.example ?? 'place')
    }
    window.addEventListener('hashchange', onRoute)
    return () => window.removeEventListener('hashchange', onRoute)
  }, [session])
  useEffect(() => {
    const route = readRoute()
    if (route.page === 'workspace') choose(route.example ?? 'place')
    if (includesAI)
      fetch(base('api/health'), { signal: AbortSignal.timeout(10000) })
        .then((r) => r.json())
        .then((s) => setLive(!!s.live))
        .catch(() => setLive(false))
  }, [])

  async function analyze(draft?: Draft, ai = true) {
    const current = session
    seq.current++
    setLoading(false)
    if (!current && !draft) return
    let report: Report
    if (ai) {
      const control = new AbortController()
      controller.current = control
      setProgress({ detail: 'Preparing the batch', step: 0 })
      setError('')
      setUpload(false)
      setLastDraft(draft)
      try {
        report = await requestAnalysis(
          draft ?? { example: current!.example!.id },
          (m) => {
            if (control.signal.aborted || controller.current !== control) return
            if (m.type === 'progress')
              setProgress((old) => ({ ...old, step: m.step, detail: m.detail }))
            if (m.type === 'observations')
              setProgress((old) => ({ ...old!, observation: m.observation }))
          },
          control.signal,
          (draft?.batch ?? current!.batch).episodes.length,
        )
      } catch (e) {
        if (!control.signal.aborted) setError((e as Error).message)
        return
      } finally {
        if (controller.current === control) {
          controller.current = null
          setProgress(undefined)
        }
      }
      if (control.signal.aborted) return
    } else {
      setError('')
      report = telemetryReport(draft!.batch, draft!.check)
      setUpload(false)
    }
    if (draft) {
      const playback = draft.batch.episodes.map((ep) => {
        const f = draft.files.find((file) => file.name === ep.video)
        return f ? URL.createObjectURL(f) : ''
      })
      replace({
        batch: draft.batch,
        simulated: draft.simulated,
        report,
        playback,
        source: ai ? 'live' : 'local',
        files: draft.files,
        title: draft.title ?? 'Uploaded rollouts',
        labels: draft.batch === current?.batch ? current.labels : undefined,
      })
    } else if (current) replace({ ...current, report, source: 'live', manualCheck: undefined })
    setLastDraft(undefined)
  }
  const start = () => {
    setError('')
    setLastDraft(undefined)
    setUpload(true)
  }
  return (
    <>
      <Header page={page} go={go} open={start} />
      {page === 'lab' ? (
        <Lab state={lab} save={setLab} inspect={inspect} />
      ) : page === 'repair' ? (
        <Suspense fallback={<main className="shell loading">Opening the challenge…</main>}>
          <Repair
            train={(reward) => {
              setLab({ intent: reward })
              go('lab')
            }}
            inspect={inspect}
          />
        </Suspense>
      ) : page === 'field' ? (
        <Field live={live} analyze={analyze} />
      ) : page === 'workspace' ? (
        session ? (
          <Workspace
            train={train}
            key={revision}
            session={session}
            choose={choose}
            live={live}
            onReview={(labels) => setSession({ ...session, labels })}
            onEdit={(manualCheck) => setSession({ ...session, manualCheck })}
            onReplace={(report) =>
              replace({ ...session, report, source: 'local', manualCheck: undefined })
            }
            rerun={() =>
              analyze(
                session.example
                  ? undefined
                  : {
                      batch: session.batch,
                      files: session.files ?? [],
                      check: undefined,
                      simulated: session.simulated,
                      title: session.title,
                    },
              )
            }
          />
        ) : (
          <div className="shell loading">
            {loading ? (
              <>
                <LoaderCircle size={22} className="spin" />
                Loading rollouts…
              </>
            ) : (
              <button className="secondary" onClick={() => choose('place')}>
                <RefreshCw size={16} />
                Reload example
              </button>
            )}
          </div>
        )
      ) : page === 'demo' ? (
        <Demo open={() => go('lab')} />
      ) : page === 'evaluation' ? (
        <Evaluation choose={choose} />
      ) : (
        <Method live={live} choose={choose} />
      )}
      {upload && (
        <UploadModal
          live={live}
          previous={lastDraft}
          onClose={() => setUpload(false)}
          onStart={analyze}
        />
      )}
      {progress && (
        <ProgressModal
          progress={progress}
          close={() => {
            controller.current?.abort()
            setProgress(undefined)
          }}
        />
      )}
      {error && (
        <div className="toast error" role="alert">
          <AlertTriangle size={16} />
          {error}
          {lastDraft && (
            <button
              onClick={() => {
                setError('')
                setUpload(true)
              }}
            >
              Reopen
            </button>
          )}
          <button aria-label="Dismiss error" onClick={() => setError('')}>
            <X size={15} />
          </button>
        </div>
      )}
    </>
  )
}

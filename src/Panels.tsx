import { StressTest } from './StressTest'
import { useEffect, useMemo, useState } from 'react'
import {
  ListChecks,
  Pencil,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronRight,
  CircleAlert,
  CircleCheck,
  Code2,
  FlaskConical,
  Layers,
  ListFilter,
  Play,
  ScanSearch,
  ShieldAlert,
  TriangleAlert,
  X,
} from 'lucide-react'
import {
  activeCheck,
  asset,
  count,
  format,
  pad,
  type Session,
  type Row,
  type Focus,
  type Pane,
} from './data'
import { describeRule, replay } from '../shared/checks'
import type { Check as Program, Issue, Lesson } from '../shared/types'

export type ShowProgram = (name: string, rules: Program, reward: boolean) => void
interface PanelProps {
  train?: () => void
  session: Session
  rows: Row[]
  index: number
  selected?: string
  focus: Focus
  pane: Pane
  setPane: (pane: Pane) => void
  showCode: ShowProgram
  edit: () => void
  review: () => void
  testId: number
  open: number
  setOpen: (index: number) => void
}

function ModeImage({ session, issue }: { session: Session; issue: Issue }) {
  const index = issue.episode
  return (
    <div className="mode-shot">
      {session.example ? (
        <img src={asset(session.example.id, `${index + 1}.webp`)} alt="" />
      ) : session.playback[index] ? (
        <video
          muted
          playsInline
          preload="metadata"
          src={session.playback[index] + '#t=' + issue.start}
        />
      ) : (
        <ScanSearch size={24} />
      )}
    </div>
  )
}

function ReviewLink({ rows, review }: { rows: Row[]; review: () => void }) {
  const editable = rows.filter((row) => row.source !== 'provided')
  if (!editable.length) return null
  const labeled = editable.filter((row) => row.source === 'human').length
  const deferred = editable.filter((row) => row.source === 'deferred').length
  return (
    <div className="review-link">
      <button className="text-link" onClick={review}>
        <ListChecks size={16} />
        Review outcomes
      </button>
      <span>
        {labeled || deferred ? `${labeled} labeled · ${deferred} unsure` : 'Add your own labels'}
      </span>
    </div>
  )
}

function MapView({
  session,
  rows,
  index,
  focus,
  setPane,
  open,
  setOpen,
  selected,
  review,
}: PanelProps) {
  const { report } = session
  const failed = rows.filter((r) => r.success === false).length,
    uncertain = rows.filter((r) => r.success === null).length
  const over = rows.filter((r) => r.falseWin),
    under = rows.filter((r) => r.missedWin)
  const hasRewards = rows.some((r) => r.payout !== undefined)
  const [order, setOrder] = useState<'frequency' | 'time'>('frequency')
  const sorted = useMemo(() => {
    const issues = new Map(rows.flatMap((r) => r.events).map((e) => [e.id, e]))
    const groups = report.clusters.map((group, i) => {
      const events = group.events
        .map((id) => issues.get(id))
        .filter((e): e is Issue => !!e)
        .sort((a, b) => a.episode - b.episode || a.start - b.start)
      const unique = new Set(events.map((e) => e.episode)).size
      const onset = events.reduce((t, e) => Math.min(e.start, t), Infinity)
      return { group, i, events, unique, onset }
    })
    if (order === 'time') groups.sort((a, b) => a.onset - b.onset)
    return groups
  }, [report.clusters, rows, order])
  const jump = (event: Issue) => focus(event.episode, Math.max(0, event.start - 0.7), true, event.id)
  return (
    <div className="map-view">
      <div className="metrics">
        <div>
          <b>
            {failed}
            <small> / {rows.length}</small>
          </b>
          <span>Failed rollouts</span>
        </div>
        <div>
          <b>{report.clusters.length}</b>
          <span>Failure modes</span>
        </div>
        <div>
          <b className={over.length + under.length ? 'danger-text' : ''}>
            {hasRewards ? over.length + under.length : '—'}
          </b>
          <span>Reward gaps</span>
        </div>
      </div>
      <ReviewLink rows={rows} review={review} />
      {uncertain > 0 && (
        <p className="uncertain">
          {count(uncertain, 'rollout')} awaiting review. Excluded from gap counts.
        </p>
      )}
      {sorted.length > 0 ? (
        <>
          <div className="modes-head">
            <h2>Failure modes</h2>
            <button
              onClick={() => setOrder((o) => (o === 'time' ? 'frequency' : 'time'))}
              title="Change sort order"
            >
              <ListFilter size={14} />
              {order === 'frequency' ? 'By frequency' : 'By onset'}
            </button>
          </div>
          <div className="mode-list">
            {sorted.map(({ group, i, events, unique }) => {
              const chosen = open === i
              const active =
                (selected && events.find((e) => e.id === selected)) ||
                events.find((e) => e.episode === index) ||
                events[0]
              if (!active) return null
              const first = Math.floor(events.indexOf(active) / 6) * 6
              const repeated = events.length > unique
              return (
                <div key={i} className={'mode' + (chosen ? ' active' : '')}>
                  <button
                    className="mode-header"
                    aria-expanded={chosen}
                    onClick={() => {
                      setOpen(chosen ? -1 : i)
                      if (!chosen) focus(active.episode, active.start, false, active.id)
                    }}
                  >
                    <ModeImage session={session} issue={active} />
                    <span className="mode-label">
                      <strong>{group.label}</strong>
                      <span className="freq">
                        <span className="bar">
                          <i style={{ width: `${(100 * unique) / rows.length}%` }} />
                        </span>
                        <span>
                          {unique} / {rows.length}
                        </span>
                      </span>
                    </span>
                    <span className="onset">{format(active.start)}s</span>
                    <ChevronDown size={16} className="mode-caret" />
                  </button>
                  {chosen && (
                    <div className="mode-detail">
                      <p>
                        {active.evidence} {active.cause}
                      </p>
                      {repeated && (
                        <div className="event-position">
                          <span>
                            Event {events.indexOf(active) + 1} of {events.length} · {active.start}–
                            {active.end} s
                          </span>
                          {active.recovered && <span className="recovered-label">Recovered</span>}
                        </div>
                      )}
                      <div className="example-links">
                        {first > 0 && (
                          <button onClick={() => jump(events[first - 1])}>Earlier events</button>
                        )}
                        {events.slice(first, first + 6).map((e) => (
                          <button
                            key={e.id}
                            className={e.id === active.id && e.episode === index ? 'here' : ''}
                            aria-pressed={e.id === active.id && e.episode === index}
                            onClick={() => jump(e)}
                            title={`${e.start}s – ${e.end}s · ${e.evidence}`}
                          >
                            <Play size={10} fill="currentColor" />
                            Rollout {pad(e.episode + 1)}
                            {repeated ? ` · ${e.start}s` : ''}
                          </button>
                        ))}
                        {events.length > first + 6 && (
                          <button onClick={() => jump(events[first + 6])}>Later events</button>
                        )}
                        {!repeated && active.recovered && (
                          <span className="recovered-label">Recovered</span>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </>
      ) : (
        <div className="empty-card">
          <CircleCheck size={26} />
          <h3>No failure events detected</h3>
          <p>
            {failed
              ? 'Your review marks a failed outcome. The original analysis did not localize a failure.'
              : uncertain
                ? 'Check the uncertain outcomes against the source footage.'
                : 'Use the curriculum to stress-test these successes with harder variations.'}
          </p>
          <button className="text-link" onClick={() => setPane('curriculum')}>
            See curriculum <ArrowRight size={14} />
          </button>
        </div>
      )}
      {hasRewards && (
        <button
          className={'callout' + (!over.length && !under.length ? ' neutral' : '')}
          onClick={() => {
            const show =
              rows[index].falseWin || rows[index].missedWin ? rows[index] : (over[0] ?? under[0])
            if (show && show.index !== index) focus(show.index)
            setPane('audit')
          }}
        >
          {over.length || under.length ? <TriangleAlert size={19} /> : <ShieldAlert size={19} />}
          <div>
            <strong>
              {over.length
                ? 'High reward, failed task'
                : under.length
                  ? 'Success with low reward'
                  : 'No reward gaps observed'}
            </strong>
            <span>
              {over.length
                ? `${over.length} failed ${count(over.length, 'rollout', false)} scored ≥ ${format(session.batch.threshold)}.`
                : under.length
                  ? `${under.length} successes fell below the threshold.`
                  : 'Review the proposed success check.'}
            </span>
          </div>
          <ArrowRight size={17} />
        </button>
      )}
    </div>
  )
}

function ProgramButtons({
  title,
  check,
  showCode,
  withReward = false,
}: {
  title: string
  check: Program
  showCode: ShowProgram
  withReward?: boolean
}) {
  return (
    <button className="small-action" onClick={() => showCode(title, check, withReward)}>
      <Code2 size={15} />
      View Python
    </button>
  )
}

function Audit({ session, rows, focus, index, showCode, testId, edit, review, train }: PanelProps) {
  const { batch, report } = session
  const plan = report.audit
  const check = activeCheck(session)
  const [showSource, setShowSource] = useState(false)
  const [tested, setTested] = useState(false)
  const runs = tested || testId > 0 ? rows.map((r) => r.fixed) : null
  const [scoreMode, setScoreMode] = useState(false)
  useEffect(() => {
    if (testId > 0) {
      setTested(true)
      setScoreMode(true)
    }
  }, [testId, rows, check])
  const observed = rows.filter((r) => r.success !== null && r.payout !== undefined)
  const known = rows.filter((r) => r.success !== null)
  const before = observed.filter((r) => r.falseWin || r.missedWin).length
  const after = runs ? known.filter((r) => runs[r.index].success !== r.success).length : 0
  const row = rows[index]
  const reference =
    row.source === 'human' || row.source === 'deferred'
      ? 'Your review'
      : row.source === 'provided'
        ? session.example
          ? 'Simulator'
          : 'Provided label'
        : report.model
          ? 'Judge consensus'
          : 'Logged check'
  const independent = rows.filter((r) => r.source === 'human' || r.source === 'provided').length
  return (
    <div className="audit-view">
      <div className="panel-title">
        <h2>Reward audit</h2>
        <span className="label">Rollout {pad(index + 1)}</span>
      </div>
      <div className="score-row">
        <div>
          <span>Logged reward</span>
          <strong>{row.payout === undefined ? '—' : format(row.payout)}</strong>
        </div>
        <ArrowRight size={15} />
        <div>
          <span>{reference}</span>
          <strong className={row.success === null ? '' : row.success ? 'success-text' : 'danger-text'}>
            {row.success === null ? 'Review' : row.success ? 'Passed' : 'Failed'}
          </strong>
        </div>
        <ArrowRight size={15} />
        <div>
          <span>Revised reward</span>
          <strong className="violet">{format(row.fixed.reward)}</strong>
        </div>
      </div>
      <ReviewLink rows={rows} review={review} />
      <p className="explain">
        {session.labels && <b>Before review · </b>}
        {plan.cause}
      </p>
      {batch.rewardFn && (
        <div className="collapsible">
          <button onClick={() => setShowSource(!showSource)} aria-expanded={showSource}>
            <Code2 size={14} />
            Original reward function <ChevronDown size={14} />
          </button>
          {showSource && <pre>{batch.rewardFn}</pre>}
        </div>
      )}
      <div className="rule-head">
        <h3>{session.manualCheck ? 'Edited fix' : 'Proposed fix'}</h3>
        <div className="rule-actions">
          <button className="small-action" onClick={edit}>
            <Pencil size={14} />
            Edit fix
          </button>
          <ProgramButtons title="Revised reward" check={check} withReward showCode={showCode} />
        </div>
      </div>
      <p className="explain">
        {session.manualCheck
          ? `Your check requires ${count(check.length, 'condition')}. Open Edit fix to restore the original proposal.`
          : plan.correction}
      </p>
      <div className="tests">
        <button
          className="primary wide"
          onClick={() => {
            setTested(true)
            setScoreMode(true)
          }}
        >
          <FlaskConical size={16} />
          {runs ? 'Run tests again' : `Test fix on ${count(rows.length, 'rollout')}`}
        </button>
        {runs && (
          <div className="test-body" role="status">
            <div className={`test-summary ${after === 0 && known.length ? 'clean' : ''}`}>
              {after === 0 && known.length ? <CircleCheck size={18} /> : <CircleAlert size={18} />}
              <div>
                <b>
                  {!known.length
                    ? 'No decided outcomes'
                    : observed.length === known.length
                      ? `Reward gaps: ${before} → ${after}`
                      : `${known.length - after} / ${known.length} outcomes matched`}
                </b>
                <span>
                  {known.length
                    ? `${known.length} checked · ${rows.length - known.length} unverified`
                    : 'Review a rollout to add a label.'}
                </span>
                {independent < known.length && (
                  <span>
                    {independent} explicit labels · {known.length - independent} automatic decisions
                  </span>
                )}
              </div>
            </div>
            {train && (
              <button className="train-hook" onClick={train}>
                Train with this reward <ArrowRight size={15} />
              </button>
            )}
            <StressTest session={session} />
            <div className="test-table">
              <div>
                <span>Rollout</span>
                <span>Original</span>
                <span>Revised</span>
                <span>Match</span>
              </div>
              {rows.map((r, i) => (
                <button key={i} onClick={() => focus(i)} className={i === index ? 'chosen' : ''}>
                  <span>{pad(i + 1)}</span>
                  <span>{r.payout !== undefined ? format(r.payout) : '—'}</span>
                  <span>{format(runs[i].reward)}</span>
                  <span>
                    {r.success === null ? (
                      '—'
                    ) : r.success === runs[i].success ? (
                      <Check className="success-text" aria-label="Match" size={15} />
                    ) : (
                      <X className="danger-text" aria-label="Mismatch" size={15} />
                    )}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
      <div className="collapsible rules">
        <button aria-expanded={scoreMode} onClick={() => setScoreMode(!scoreMode)}>
          <ScanSearch size={15} />
          Check breakdown <ChevronDown size={14} />
        </button>
        {scoreMode &&
          check.map((rule, k) => (
            <div className="rule" key={k}>
              {row.fixed.conditions[k] ? (
                <Check className="success-text" size={14} />
              ) : (
                <X className="danger-text" size={14} />
              )}
              {describeRule(rule)}
            </div>
          ))}
      </div>
      <p className="caveat">
        {plan.caution}{' '}
        {session.source === 'local' &&
          !session.example &&
          independent < known.length &&
          'Matching your own conditions does not independently validate the task.'}
      </p>
    </div>
  )
}

function LessonCard({
  lesson,
  rows,
  rank,
  mode,
  ids,
  showCode,
  focus,
  opened,
  setOpened,
}: {
  lesson: Lesson
  rows: Row[]
  rank: number
  mode: string
  ids: number[]
  showCode: ShowProgram
  focus: Focus
  opened: boolean
  setOpened: () => void
}) {
  const [show, setShow] = useState(false)
  const scores = useMemo(
    () => (show ? rows.map((r) => replay(r.trace, lesson.check)) : null),
    [show, rows, lesson],
  )
  return (
    <article className={'lesson' + (opened ? ' current' : '')}>
      <button className="lesson-header" onClick={setOpened} aria-expanded={opened}>
        <span className="rank">{pad(rank)}</span>
        <span>
          <strong>{lesson.title}</strong>
          <small>
            {mode}
            {ids.length ? ` · ${count(ids.length, 'rollout')}` : ''}
          </small>
        </span>
        <ChevronDown size={16} />
      </button>
      {opened && (
        <div className="lesson-detail">
          <p>{lesson.variation}</p>
          <div className="levels">
            {lesson.levels.map((level, j) => (
              <span key={j}>
                {j > 0 && <ChevronRight size={13} />}
                <b>{level}</b>
              </span>
            ))}
          </div>
          <div className="why">
            <b>Why train this?</b> {lesson.rationale}
          </div>
          <div className="rule-actions">
            <ProgramButtons title={lesson.title} check={lesson.check} showCode={showCode} />
            <button className="small-action" onClick={() => setShow((v) => !v)}>
              <FlaskConical size={14} />
              {show ? 'Hide tests' : 'Test check'}
            </button>
          </div>
          {scores && (
            <div className="lesson-tests">
              <b>
                {scores.filter((r) => r.success).length} / {scores.length} existing rollouts pass
              </b>
              <div>
                {scores.map((r, i) => (
                  <button key={i} className={r.success ? 'pass' : ''} onClick={() => focus(i)}>
                    {r.success ? <Check size={12} /> : <X size={12} />}
                    {pad(i + 1)}
                  </button>
                ))}
              </div>
              <small>
                Replay uses the original traces. New variations still need to be run in your simulator.
              </small>
            </div>
          )}
        </div>
      )}
    </article>
  )
}

function Curriculum({ session, rows, showCode, focus }: PanelProps) {
  const [open, setOpen] = useState(0)
  const entries = [
    ...session.report.clusters.map((c) => ({
      mode: c.label,
      lesson: c.lesson,
      ids: rows.filter((r) => r.events.some((e) => c.events.includes(e.id))).map((r) => r.index),
    })),
    ...session.report.next.map((lesson) => ({ mode: 'Generalization', lesson, ids: [] })),
  ]
  return (
    <div className="curriculum-view">
      <div className="panel-title">
        <h2>Training curriculum</h2>
        <span className="label">{count(entries.length, 'task')}</span>
      </div>
      <p className="explain">
        Start with the most frequent failure. Increase difficulty once the policy passes the check
        consistently.
      </p>
      {entries.map((e, i) => (
        <LessonCard
          key={i}
          {...e}
          rank={i + 1}
          showCode={showCode}
          focus={focus}
          rows={rows}
          opened={open === i}
          setOpened={() => {
            setOpen(open === i ? -1 : i)
            if (i !== open && e.ids.length) focus(e.ids[0])
          }}
        />
      ))}
    </div>
  )
}

const panes = [
  { name: 'Failure map', id: 'map', Icon: ScanSearch },
  { name: 'Reward audit', id: 'audit', Icon: ShieldAlert },
  { name: 'Curriculum', id: 'curriculum', Icon: Layers },
] as const
export function Panels(props: PanelProps) {
  return (
    <aside className="panel inspector">
      <div className="pane-tabs" role="group" aria-label="Analysis view">
        {panes.map(({ name, id, Icon }) => (
          <button key={id} aria-pressed={props.pane === id} onClick={() => props.setPane(id)}>
            <Icon size={16} />
            {name}
          </button>
        ))}
      </div>
      {props.pane === 'map' ? (
        <MapView {...props} />
      ) : props.pane === 'audit' ? (
        <Audit {...props} />
      ) : (
        <Curriculum {...props} />
      )}
    </aside>
  )
}

import { VideoReview } from './device/VideoReview'
import { RuleEditor, compileCheck, firstRule, fromRules, type Editable } from './RuleEditor'
import { regression } from '../shared/challenge'
import { useRef, useState } from 'react'
import {
  AlertCircle,
  ArrowUpRight,
  Check,
  CheckCheck,
  Code2,
  Copy,
  Download,
  FileJson,
  FileVideo,
  FileUp,
  LoaderCircle,
  Monitor,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react'
import type { Check as Program, Observation } from '../shared/types'
import { python, results, signals } from '../shared/checks'
import { localCheck } from '../shared/reference'
import { activeCheck, base, download, readDraft, repository, type Session, type Draft } from './data'

import { Modal } from './Modal'
export { Modal }

export interface ProgramInfo {
  name: string
  rules: Program
  reward: boolean
}
export function CodeModal({
  source,
  close,
  session,
}: {
  source: ProgramInfo
  close: () => void
  session: Session
}) {
  const text = python(source.rules, source.reward)
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState(false)
  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      setTimeout(() => setCopied(false), 2200)
    } catch {
      setError(true)
    }
  }
  const used = Object.entries(signals(session.batch, session.report.observation)).filter(([k]) =>
    source.rules.some((r) => r.signal === k),
  )
  return (
    <Modal
      title={source.name}
      subtitle="Python 3 · Runs locally with the standard library"
      onClose={close}
      wide
    >
      <pre className="code-block" tabIndex={0}>
        <code>{text}</code>
      </pre>
      <details>
        <summary>Input channels</summary>
        <dl>
          {used.map(([k, d]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{d}</dd>
            </div>
          ))}
        </dl>
      </details>
      {error && (
        <p className="form-error">Copy is unavailable. Select the code above or download the file.</p>
      )}
      <div className="actions">
        <button className="secondary" onClick={copy}>
          {copied ? <CheckCheck size={16} /> : <Copy size={16} />}
          {copied ? 'Copied' : 'Copy code'}
        </button>
        <button
          className="primary"
          onClick={() => download(source.reward ? 'reward.py' : 'success.py', text)}
        >
          <Download size={16} />
          Download .py
        </button>
      </div>
    </Modal>
  )
}

export function ExportModal({ session, close }: { session: Session; close: () => void }) {
  const { batch, report, example } = session
  const stem = example?.id || 'rollout'
  const check = activeCheck(session)
  const replayed = results(batch, report, check, session.labels)
  const explicit = replayed.filter((r) => r.source === 'human' || r.source === 'provided')
  const automatic = replayed.filter((r) => r.source === 'rule' || r.source === 'consensus')
  const [labelsOnly, setLabelsOnly] = useState(explicit.length > 0)
  const tests = (labelsOnly ? explicit : replayed).flatMap((row) =>
    row.success === null ? [] : [{ samples: row.trace, success: row.success }],
  )
  function reportDownload() {
    const full = {
      title: session.title,
      source: session.source,
      batch,
      report,
      replay: replayed,
      reviewLabels: session.labels ?? {},
      rewardCheck: check,
      checkSource: session.manualCheck ? 'manual' : 'proposal',
    }
    download(stem + '-report.json', JSON.stringify(full, null, 2), 'application/json')
  }
  function pack() {
    const tasks = [...report.clusters.map((c) => ({ mode: c.label, ...c.lesson })), ...report.next]
    download(
      stem + '-curriculum.json',
      JSON.stringify(
        {
          task: batch.task || report.observation.task,
          signals: signals(batch, report.observation),
          tasks: tasks.map((t) => ({ ...t, python: python(t.check, false) })),
        },
        null,
        2,
      ),
      'application/json',
    )
  }
  function trajectory() {
    const log = {
      task: batch.task,
      criterion: batch.criterion,
      threshold: batch.threshold,
      rewardFn: batch.rewardFn,
      signals: signals(batch, report.observation),
      check,
      episodes: batch.episodes.map((ep, i) => ({
        name: ep.name,
        success: ep.success ?? session.labels?.[i] ?? undefined,
        samples: report.observation.metrics.length ? replayed[i].trace : ep.samples,
      })),
    }
    download(stem + '-traces.json', JSON.stringify(log, null, 2), 'application/json')
  }
  return (
    <Modal
      title="Export analysis"
      subtitle="Take the measurements and checks back to your training loop."
      onClose={close}
    >
      {session.manualCheck && (
        <p className="edit-export">
          Reward files use your edit. The full report includes the original proposal.
        </p>
      )}
      {session.labels && (
        <p className="edit-export">
          The full report includes your review and the original findings. Trajectory logs keep explicit
          labels. Deferred outcomes stay out of regression tests.
        </p>
      )}
      {!!automatic.length && !!explicit.length && (
        <label className="review-filter">
          <input
            type="checkbox"
            checked={labelsOnly}
            onChange={(e) => setLabelsOnly(e.target.checked)}
          />
          Use only provided and reviewed labels for regression tests
        </label>
      )}
      {!labelsOnly && !!automatic.length && (
        <p className="fine-print">
          Tests include automatic verdicts. Review these outcomes before training.
        </p>
      )}
      <div className="export-options">
        <button onClick={reportDownload}>
          <FileJson />
          <span>
            <b>Full report</b>JSON · evidence, outcomes, events and replay
          </span>
          <Download />
        </button>
        <button onClick={() => download('reward.py', python(check))}>
          <Code2 />
          <span>
            <b>Revised reward</b>Python · success check and bounded reward
          </span>
          <Download />
        </button>
        {tests.length > 0 && (
          <button onClick={() => download('test_reward.py', regression(check, tests))}>
            <Code2 />
            <span>
              <b>Reward regression tests</b>Python · check {tests.length} decided outcomes against the
              fix
            </span>
            <Download />
          </button>
        )}
        <button onClick={pack}>
          <FileJson />
          <span>
            <b>Training curriculum</b>JSON · parameters, levels and Python checks
          </span>
          <Download />
        </button>
        <button onClick={trajectory}>
          <FileJson />
          <span>
            <b>Trajectory logs</b>JSON · timestamped signals and terminal labels
          </span>
          <Download />
        </button>
      </div>
      <p className="fine-print">No video files are embedded in these downloads.</p>
    </Modal>
  )
}

interface UploadProps {
  live: boolean
  onClose: () => void
  onStart: (draft: Draft, runAI: boolean) => Promise<void>
  previous?: Draft
}
export function UploadModal({ live, onClose, onStart, previous }: UploadProps) {
  const fileInput = useRef<HTMLInputElement>(null)
  const [files, setFiles] = useState<File[]>(
    previous?.manifest ? [previous.manifest, ...previous.files] : (previous?.files ?? []),
  )
  const [task, setTask] = useState(previous?.batch.task ?? ''),
    [reward, setReward] = useState(previous?.batch.rewardFn ?? '')
  const [film, watch] = useState(false)
  const [privateReview, show] = useState<Draft>()
  const [ai, setAI] = useState(live),
    [drag, setDrag] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('')
  const [given, setGiven] = useState<Draft | undefined>(previous)
  const [sample, setSample] = useState(false)
  const [rules, setRules] = useState<Editable[]>([])
  function add(incoming: FileList | null) {
    if (incoming?.length) {
      // FileList is live. The input is reset immediately after the change event.
      const added = Array.from(incoming)
      setGiven(undefined)
      setSample(false)
      setError('')
      setRules([])
      setFiles((old) => [...old.filter((f) => !added.some((n) => n.name === f.name)), ...added])
    }
  }
  async function example() {
    setError('')
    try {
      const r = await fetch(base('sample-log.json'))
      if (!r.ok) throw Error()
      const data = await r.text()
      const file = new File([data], 'sample-log.json', { type: 'application/json' })
      const d = await readDraft([file], '', '')
      setRules([])
      setGiven(d)
      setFiles([file])
      setSample(true)
      setTask(d.batch.task)
      setReward(d.batch.rewardFn || '')
    } catch {
      setError('The sample log could not be loaded. Try again.')
    }
  }
  if (privateReview)
    return <VideoReview draft={privateReview} back={() => show(undefined)} close={onClose} />
  async function run() {
    setError('')
    setBusy(true)
    try {
      if (film) {
        if (files.some((f) => f.name.toLowerCase().endsWith('.json')))
          throw Error('For video review, remove JSON logs or switch to local checks.')
        if (!task.trim()) throw Error('Describe the task before reviewing the clip.')
        show(await readDraft(files, task, ''))
        return
      }
      const draft = given
        ? { ...given, batch: { ...given.batch, task: task.trim(), rewardFn: reward.trim() } }
        : await readDraft(files, task, reward)
      if (!ai) {
        const keys = Object.keys(draft.batch.signals)
        if (!keys.length)
          throw Error(
            'Local checks need a JSON trajectory. Choose Video review to inspect footage on this device.',
          )
        if (rules.length) draft.check = compileCheck(rules)
        else if (!draft.check) {
          setTask(draft.batch.task)
          setReward(draft.batch.rewardFn ?? '')
          setGiven(draft)
          setRules([firstRule(keys[0])])
          return
        }
      }
      await onStart(draft, ai)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal
      title="Analyze rollouts"
      subtitle={
        film
          ? 'Review footage privately. On supported desktops, Chrome can give a second opinion.'
          : ai
            ? 'Use Gemini to inspect video, logs, or both.'
            : 'Test recorded states against a measurable goal in your browser.'
      }
      onClose={onClose}
    >
      <div className="switcher">
        {live && (
          <button
            aria-pressed={ai}
            onClick={() => {
              watch(false)
              setAI(true)
              setError('')
            }}
          >
            <Sparkles size={15} />
            Gemini API
          </button>
        )}
        <button
          aria-pressed={!ai && !film}
          onClick={() => {
            watch(false)
            setAI(false)
            setError('')
          }}
        >
          <Monitor size={15} />
          Local checks
        </button>
        <button
          aria-pressed={film}
          onClick={() => {
            watch(true)
            setAI(false)
            setError('')
          }}
        >
          <FileVideo size={15} /> Video review
        </button>
      </div>
      <input
        ref={fileInput}
        type="file"
        multiple
        accept={film ? '.mp4,.mov,.webm' : '.mp4,.mov,.webm,.json'}
        hidden
        onChange={(e) => {
          add(e.target.files)
          e.target.value = ''
        }}
      />
      <button
        className={'dropzone' + (drag ? ' dragging' : '')}
        onClick={() => fileInput.current?.click()}
        onDragOver={(e) => {
          e.preventDefault()
          setDrag(true)
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault()
          setDrag(false)
          add(e.dataTransfer.files)
        }}
      >
        <FileUp size={24} />
        <b>
          {files.length
            ? 'Add more files'
            : film
              ? 'Choose videos'
              : ai
                ? 'Choose videos or a JSON log'
                : 'Choose a JSON log'}
        </b>
        <span>
          {film ? 'MP4, WebM or MOV' : ai ? 'MP4, WebM, MOV or JSON' : 'Optional matching videos'} · 6
          rollouts · 12 MB · 60 s each
        </span>
      </button>
      {!!files.length && (
        <div className="file-list">
          {files.map((f) => (
            <div key={f.name}>
              {f.name.endsWith('json') ? <FileJson size={15} /> : <FileVideo size={15} />}
              <span>{f.name}</span>
              <small>{(f.size / 1024).toFixed(0)} KB</small>
              <button
                aria-label={'Remove ' + f.name}
                onClick={() => {
                  setFiles((old) => old.filter((x) => x !== f))
                  setGiven(undefined)
                  setRules([])
                  if (sample) {
                    setSample(false)
                    setTask('')
                    setReward('')
                  }
                }}
              >
                <X size={14} />
              </button>
            </div>
          ))}
        </div>
      )}
      {!film && (
        <div className="sample-actions">
          <button className="text-link" onClick={example}>
            Load a sample log
          </button>
          <a href={base('sample-log.json')} download>
            <Download size={13} />
            JSON format
          </a>
        </div>
      )}
      <label className="field">
        Task {!film && <span>optional</span>}
        <textarea
          value={task}
          onChange={(e) => setTask(e.target.value)}
          maxLength={600}
          placeholder="e.g. Place the cube in the tray and let go."
          rows={2}
        />
      </label>
      {!film && (
        <label className="field">
          Current reward <span>optional · treated as text</span>
          <textarea
            value={reward}
            onChange={(e) => setReward(e.target.value)}
            className="mono"
            maxLength={2000}
            placeholder="reward = 1 - distance_to_target"
            rows={2}
          />
        </label>
      )}
      {!film && !ai && given && rules.length > 0 && (
        <RuleEditor channels={Object.keys(given.batch.signals)} rules={rules} update={setRules} />
      )}
      {!film && !ai && given && !!given.check && !rules.length && (
        <button
          className="text-link edit-check"
          onClick={() => {
            try {
              setRules(fromRules(localCheck(given.batch, given.check)))
            } catch (e) {
              setError((e as Error).message)
            }
          }}
        >
          Edit success conditions
        </button>
      )}
      <div className="data-use">
        <ShieldCheck size={16} />
        <p>
          {film ? (
            'Videos stay on this device. Label the outcome, mark a time and export your notes.'
          ) : ai ? (
            'Files and task details go to Google Gemini for analysis. Only upload public, synthetic or de-identified rollouts you can share. The app does not retain uploads.'
          ) : (
            <>
              Checks stay on this device.{' '}
              {live ? (
                'Local checks use recorded signals only.'
              ) : (
                <>
                  Switch to Video review for a private second opinion or{' '}
                  <a href={repository + '#setup'} target="_blank" rel="noreferrer">
                    connect a Gemini server <ArrowUpRight size={11} />
                  </a>
                  .
                </>
              )}
            </>
          )}
        </p>
      </div>
      {error && (
        <p className="form-error" role="alert">
          <AlertCircle size={15} />
          {error}
        </p>
      )}
      <div className="actions">
        <button className="secondary" onClick={onClose}>
          Cancel
        </button>
        <button disabled={busy || (!files.length && !given)} className="primary" onClick={run}>
          {busy ? (
            <LoaderCircle className="spin" size={15} />
          ) : ai ? (
            <Sparkles size={15} />
          ) : (
            <Check size={15} />
          )}
          {film
            ? 'Open video review'
            : ai
              ? 'Analyze with Gemini'
              : rules.length || given?.check
                ? 'Run checks'
                : 'Continue'}
        </button>
      </div>
    </Modal>
  )
}

export type ActivityInfo = { step: number; detail: string; observation?: Observation }
export function ProgressModal({ progress, close }: { progress: ActivityInfo; close: () => void }) {
  return (
    <Modal title="Analyzing with Gemini" onClose={close}>
      <div className="steps" aria-live="polite">
        {['Prepare input', 'Inspect rollouts', 'Verify the outcome', 'Generate and test checks'].map(
          (s, i) => (
            <div key={s} className={progress.step >= i ? 'active' : ''}>
              {i === progress.step ? (
                <LoaderCircle className="spin" size={17} />
              ) : i < progress.step ? (
                <Check size={16} />
              ) : (
                <span className="step-dot" />
              )}
              {s}
            </div>
          ),
        )}
      </div>
      <p className="fine-print">{progress.detail}</p>
      {progress.observation && (
        <div className="live-findings">
          {progress.observation.readings.map((r) => (
            <div key={r.id}>
              <span>Rollout {r.id + 1}</span>
              <div>
                {r.events.map((e, j) => (
                  <i
                    key={j}
                    style={{
                      left: `${(e.start / r.trace.at(-1)!.t) * 100}%`,
                      width: `${Math.max(1, ((e.end - e.start) / r.trace.at(-1)!.t) * 100)}%`,
                    }}
                  />
                ))}
              </div>
              <b>{r.events[0]?.title || 'No event'}</b>
            </div>
          ))}
        </div>
      )}
      <div className="actions">
        <button className="secondary" onClick={close}>
          Cancel analysis
        </button>
      </div>
    </Modal>
  )
}

import { useState } from 'react'
import { Check, ChevronLeft, ChevronRight, CircleHelp, LockKeyhole, RotateCcw, X } from 'lucide-react'
import type { ReviewLabels } from '../shared/types'
import { Modal } from './Dialog'
import { pad, type Session, type Row } from './data'

const outcomeName = (value: boolean | null) => (value === null ? 'Review' : value ? 'Pass' : 'Fail')

/** Show only the source evidence here. The supplied verdict, payout, original
 * verdict and proposed reward do not appear in the review player. */
function Evidence({ session, index }: { session: Session; index: number }) {
  const episode = session.batch.episodes[index]
  const src = session.playback[index]
  const frames = episode.samples
  const channels = Object.keys(session.batch.signals)
  const [broken, setBroken] = useState(false)
  const [position, seek] = useState(frames.length - 1)
  const frame = frames[position]
  return (
    <div className="review-evidence">
      {src && !broken && (
        <video
          src={src}
          controls
          muted
          playsInline
          preload="metadata"
          aria-label="Original rollout"
          onError={() => setBroken(true)}
        />
      )}
      {broken && (
        <p role="alert" className="form-error">
          Video unavailable. Mark this attempt unsure if the evidence is incomplete.
        </p>
      )}
      {!!channels.length && frame && (
        <div className="review-log">
          <div className="review-seek">
            <b>Recorded state</b>
            <span>{frame.t} s</span>
            <button
              aria-label="Previous measurement"
              disabled={!position}
              onClick={() => seek(position - 1)}
            >
              <ChevronLeft size={16} />
            </button>
            <input
              aria-label="Measurement index"
              type="range"
              min={0}
              max={frames.length - 1}
              value={position}
              onChange={(e) => seek(+e.currentTarget.value)}
            />
            <button
              aria-label="Next measurement"
              disabled={position === frames.length - 1}
              onClick={() => seek(position + 1)}
            >
              <ChevronRight size={16} />
            </button>
          </div>
          <div className="review-signals">
            {channels.map((key) => (
              <div key={key} title={session.batch.signals[key]}>
                <span>{key}</span>
                <b>{frame[key] ?? 'Unknown'}</b>
              </div>
            ))}
          </div>
        </div>
      )}
      {src && !!channels.length && (
        <p className="fine-print">Use the video controls and measurement slider independently.</p>
      )}
    </div>
  )
}

type Props = {
  session: Session
  rows: Row[]
  index: number
  close: () => void
  apply: (labels?: ReviewLabels) => void
}

export function ReviewOutcomes({ session, rows, index, close, apply }: Props) {
  const { batch, report } = session
  const [current, select] = useState(() =>
    rows[index].source !== 'provided'
      ? index
      : (
          rows.find((r) => r.success === null) ??
          rows.find((r) => r.source !== 'provided') ??
          rows[index]
        ).index,
  )
  const [labels, setLabels] = useState<ReviewLabels>(() => ({ ...session.labels }))
  const row = rows[current]
  const supplied = batch.episodes[current].success
  const value = supplied ?? labels[current]
  const eligible = rows.filter((r) => r.source !== 'provided')
  const evaluated = eligible.filter((r) => typeof labels[r.index] === 'boolean')
  const decided = evaluated.filter((r) => r.automatic !== null)
  const agree = decided.filter((r) => r.automatic === labels[r.index]).length
  const deferred = eligible.filter((r) => labels[r.index] === null).length
  const changed = JSON.stringify(labels) !== JSON.stringify(session.labels ?? {})
  function set(choice: boolean | null | undefined) {
    if (supplied !== undefined) return
    const next = { ...labels }
    if (choice === undefined) delete next[current]
    else next[current] = choice
    setLabels(next)
  }
  return (
    <Modal
      title="Review outcomes"
      subtitle="Check the original evidence before accepting an outcome. Your choices stay in this tab."
      onClose={close}
      size="editor"
    >
      <div className="review-task">
        <b>{batch.task || report.observation.task}</b>
        <p>{batch.criterion || report.observation.criterion}</p>
      </div>
      <div className="review-grid">
        <div>
          <div className="review-switch" role="group" aria-label="Review rollouts">
            <h3>Rollout {pad(current + 1)}</h3>
            {rows.map(({ index: i }) => {
              const locked = batch.episodes[i].success !== undefined
              return (
                <button
                  key={i}
                  aria-label={'Review rollout ' + pad(i + 1)}
                  aria-pressed={i === current}
                  onClick={() => select(i)}
                >
                  {pad(i + 1)}
                  {locked ? (
                    <LockKeyhole size={11} />
                  ) : labels[i] === null ? (
                    <CircleHelp size={12} />
                  ) : labels[i] !== undefined ? (
                    <Check size={12} />
                  ) : null}
                </button>
              )
            })}
          </div>
          <Evidence key={current} session={session} index={current} />
        </div>
        <div className="review-choices">
          <h3>Did it complete the task?</h3>
          {supplied !== undefined ? (
            <p className="fine-print">
              <LockKeyhole size={13} /> Provided label · {outcomeName(supplied)}. This outcome stays
              fixed.
            </p>
          ) : (
            <>
              <div className="review-votes" role="group" aria-label="Your verdict">
                <button aria-pressed={value === true} onClick={() => set(true)}>
                  <Check size={15} />
                  Pass
                </button>
                <button aria-pressed={value === false} onClick={() => set(false)}>
                  <X size={15} />
                  Fail
                </button>
                <button aria-pressed={value === null} onClick={() => set(null)}>
                  <CircleHelp size={15} />
                  Unsure
                </button>
              </div>
              <p className="fine-print">
                Unsure leaves the outcome out of reward gaps and exported tests.
              </p>
              {value !== undefined && (
                <div className="review-verdict">
                  <span>
                    {report.model ? 'Gemini decision' : 'Original check'} ·{' '}
                    <strong>{outcomeName(row.automatic)}</strong>
                  </span>
                  <button className="text-link" onClick={() => set(undefined)}>
                    <RotateCcw size={13} />
                    Reset
                  </button>
                </div>
              )}
            </>
          )}
          <div className="review-summary" role="status">
            <b>
              {evaluated.length} of {eligible.length} labeled · {deferred} unsure
            </b>
            <p>
              {decided.length
                ? `${report.model ? 'Gemini' : 'The original check'} agreed on ${agree} of ${decided.length} comparable outcomes.`
                : 'A label lets you compare the original verdict with your own.'}
            </p>
            {evaluated.length > decided.length && (
              <p>{evaluated.length - decided.length} previously undecided.</p>
            )}
          </div>
          <p className="fine-print">
            Review changes the audit and tests. Events and training tasks keep their original evidence.
          </p>
        </div>
      </div>
      <div className="actions">
        <button className="secondary" onClick={close}>
          Cancel
        </button>
        <button
          className="primary"
          disabled={!changed}
          onClick={() => apply(Object.keys(labels).length ? labels : undefined)}
        >
          <Check size={16} />
          Apply review
        </button>
      </div>
    </Modal>
  )
}

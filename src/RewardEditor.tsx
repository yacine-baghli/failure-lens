import { useMemo, useState } from 'react'
import { AlertCircle, Check, RotateCcw, X } from 'lucide-react'
import { replay, signals } from '../shared/checks'
import type { Check as Program } from '../shared/types'
import { activeCheck, format, pad, type Row, type Session } from './data'
import { Modal } from './Dialog'
import { RuleEditor, compileCheck, fromRules } from './RuleEditor'

/** Deliberately incomplete tests for the synthetic tasks. These are distinct
 * from the original numerical logging functions. Never use for new uploads. */
const shortcuts: Record<string, { title: string; check: Program }> = {
  place: {
    title: 'Only check horizontal alignment',
    check: [{ signal: 'offset_m', op: '<=', value: 0.062, scope: 'last', seconds: 0 }],
  },
  sort: {
    title: 'Only check the pink block',
    check: [{ signal: 'pink_offset_m', op: '<=', value: 0.062, scope: 'last', seconds: 0 }],
  },
  drawer: {
    title: 'Accept a single closed frame',
    check: [{ signal: 'gap_m', op: '<=', value: 0.005, scope: 'ever', seconds: 0 }],
  },
}

interface Props {
  session: Session
  rows: Row[]
  close: () => void
  apply: (check: Program | undefined) => void
}
export function RewardEditor({ session, rows, close, apply }: Props) {
  const { report, batch, example } = session
  const [draft, update] = useState(() => fromRules(activeCheck(session)))
  const proposal = report.audit.check
  const channels = signals(batch, report.observation)
  const preview = useMemo(() => {
    try {
      const check = compileCheck(draft)
      return { check, scores: rows.map((r) => replay(r.trace, check)), error: null }
    } catch (err) {
      return { check: null, scores: null, error: (err as Error).message }
    }
  }, [draft, rows])
  const original = useMemo(() => rows.map((r) => replay(r.trace, proposal)), [rows, proposal])
  const known = rows.filter((r) => r.success !== null)
  const independent = rows.filter((row) => row.source === 'provided' || row.source === 'human').length
  const mistakes = (scores: typeof original, goal: boolean) =>
    known.filter((r) => r.success === goal && scores[r.index].success !== goal)
  const baseline = mistakes(original, false).length + mistakes(original, true).length
  const wins = preview.scores ? mistakes(preview.scores, false) : []
  const missed = preview.scores ? mistakes(preview.scores, true) : []
  const errors = wins.length + missed.length
  const unchanged = JSON.stringify(fromRules(proposal)) === JSON.stringify(draft)
  const shortcut = example ? shortcuts[example.id] : undefined
  return (
    <Modal
      title="Edit the reward check"
      subtitle="Change one condition and see which outcomes change. All edits stay on this device."
      onClose={close}
      size="editor"
    >
      <div className="edit-grid">
        <div className="edit-rules">
          {shortcut && (
            <div className="shortcut">
              <strong>Try a shortcut</strong>
              <button className="text-link" onClick={() => update(fromRules(shortcut.check))}>
                {shortcut.title}
              </button>
            </div>
          )}
          <RuleEditor channels={Object.keys(channels)} rules={draft} update={update} />
          <details>
            <summary>Signal definitions</summary>
            <dl>
              {Object.entries(channels).map(([k, v]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
          </details>
        </div>
        <div className="edit-preview">
          <h3>Replay on the same rollouts</h3>
          {preview.error ? (
            <p className="form-error" role="alert">
              <AlertCircle size={16} />
              {preview.error}
            </p>
          ) : (
            <div className="test-body">
              <div
                role="status"
                className={'test-summary' + (errors === 0 && known.length ? ' clean' : '')}
              >
                {errors || !known.length ? <AlertCircle size={18} /> : <Check size={18} />}
                <div>
                  <b>{known.length ? `${baseline} → ${errors} mismatches` : 'No verified outcomes'}</b>
                  <span>
                    {wins.length} false successes · {missed.length} missed successes ·{' '}
                    {rows.length - known.length} unverified
                  </span>
                </div>
              </div>
              <div className="edit-table">
                <div>
                  <span>Trial</span>
                  <span>Outcome</span>
                  <span>Proposal</span>
                  <span>Draft</span>
                </div>
                {rows.map((r) => {
                  const score = preview.scores![r.index]
                  const match = r.success === null ? null : r.success === score.success
                  return (
                    <div key={r.index}>
                      <span title={batch.episodes[r.index].name}>{pad(r.index + 1)}</span>
                      <span>{r.success === null ? 'Review' : r.success ? 'Pass' : 'Fail'}</span>
                      <span>{format(original[r.index].reward)}</span>
                      <span className={match === false ? 'danger-text' : ''}>
                        {format(score.reward)}
                        {match === null ? null : match ? (
                          <Check size={14} aria-label="Match" className="success-text" />
                        ) : (
                          <X size={14} aria-label="Mismatch" />
                        )}
                      </span>
                    </div>
                  )
                })}
              </div>
            </div>
          )}
          <p className="fine-print">
            {example
              ? 'The simulator labels stay fixed.'
              : independent === rows.length
                ? 'The explicit labels stay fixed.'
                : report.model
                  ? 'Labels and model decisions stay fixed. Check model decisions against independent evidence.'
                  : 'Unlabeled rollouts keep their original local verdicts. Matching them only checks consistency.'}{' '}
            Full credit requires every condition. Incomplete attempts earn at most 0.15.
          </p>
          {preview.scores && wins.length > 0 && (
            <p className="edit-warning">
              {wins.length === 1 ? 'A failed attempt earns' : 'Failed attempts earn'} full credit on{' '}
              {wins.length === 1 ? 'trial' : 'trials'} {wins.map((r) => pad(r.index + 1)).join(', ')}.
            </p>
          )}
          <p className="fine-print">
            Applying updates reward replay, comparison and reward exports. The failure map and
            curriculum keep their original evidence.
          </p>
        </div>
      </div>
      <div className="actions edit-actions">
        <button className="text-link" onClick={() => update(fromRules(proposal))} disabled={unchanged}>
          <RotateCcw size={14} />
          Restore proposal
        </button>
        <button className="secondary" onClick={close}>
          Cancel
        </button>
        <button
          className="primary"
          disabled={!preview.check}
          onClick={() => {
            if (preview.check) apply(unchanged ? undefined : preview.check)
          }}
        >
          Apply &amp; test
        </button>
      </div>
    </Modal>
  )
}

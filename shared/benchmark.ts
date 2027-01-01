import { summarizeVotes } from './checks.js'
import { wilson } from './stats.js'

type Grade = 1 | 2 | 3 | 4 | 5
export type Pair = [index: number, human: Grade, pro: Grade | null, flash: Grade | null]
export const methods = ['Both agree', 'Pro only', 'Flash only', 'Always fail'] as const
export type Method = (typeof methods)[number]
export const categories = [
  'No success',
  'Minimal progress',
  'Partial completion',
  'Near miss',
  'Complete',
]

/** The individual grades are the published end-state scores. Never interpret
 * a 4 as a partial probability or silently turn a missing vote into failure. */
function vote([, , pro, flash]: Pair, method: Method) {
  if (method === 'Always fail') return false
  if (method === 'Pro only') return pro === null ? null : pro === 5
  if (method === 'Flash only') return flash === null ? null : flash === 5
  if (pro === null || flash === null) return null
  const pooled = summarizeVotes(pro === 5 ? 100 : 0, flash === 5 ? 100 : 0)
  return pooled.uncertain ? null : pooled.predicted
}

export function benchmark(rows: Pair[], method: Method) {
  const groups = categories.map((label, i) => ({
    label,
    grade: i + 1,
    n: 0,
    missed: 0,
    correct: 0,
    deferred: 0,
  }))
  for (const row of rows) {
    const group = groups[row[1] - 1]
    const verdict = vote(row, method)
    group.n++
    if (verdict === null) group.deferred++
    else if (verdict === (row[1] === 5)) group.correct++
    else group.missed++
  }
  const n = rows.length
  const deferred = groups.reduce((s, g) => s + g.deferred, 0)
  const decided = n - deferred
  const correct = groups.reduce((s, g) => s + g.correct, 0)
  const tp = groups[4].correct,
    fn = groups[4].missed
  const tn = correct - tp,
    fp = decided - correct - fn
  const balanced = tp + fn && tn + fp ? (tp / (tp + fn) + tn / (tn + fp)) / 2 : null
  return {
    n,
    decided,
    correct,
    deferred,
    coverage: n ? decided / n : 0,
    agreement: decided ? correct / decided : null,
    balanced,
    interval: wilson(correct, decided),
    tp,
    fp,
    tn,
    fn,
    groups,
  }
}

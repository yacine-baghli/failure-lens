import type { Sample } from './types.js'

type Comparable = { index: number; payout?: number; success: boolean | null }

/** Prefer a known opposite outcome, then the nearest terminal payout.
 * Ties stay in the original rollout order. Never treat a review as a failure. */
export function comparisonPeer(rows: Comparable[], focus: number) {
  const selected = rows.find((r) => r.index === focus)
  if (!selected) return undefined
  const priority = (r: Comparable) => (r.success === null ? 2 : r.success === selected.success ? 1 : 0)
  const distance = (r: Comparable) =>
    r.payout === undefined || selected.payout === undefined
      ? Infinity
      : Math.abs(r.payout - selected.payout)
  return rows
    .filter((r) => r !== selected)
    .sort((a, b) => priority(a) - priority(b) || distance(a) - distance(b) || a.index - b.index)[0]
    ?.index
}

export function sampleAt(trace: Sample[], seconds: number) {
  return trace.findLast((s) => s.t <= seconds + 1e-7)
}

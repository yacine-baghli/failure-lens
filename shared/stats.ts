import { summarizeVotes } from './checks.js'
export type EvalRow = {
  index: number
  file: string
  duration: number
  task: string
  grade: number
  primary: number | null
  secondary: number | null
}

export function wilson(k: number, n: number) {
  if (!n) return [0, 1]
  const z = 1.96,
    p = k / n,
    center = p + (z * z) / (2 * n),
    margin = z * Math.sqrt((p * (1 - p) + (z * z) / (4 * n)) / n),
    denom = 1 + (z * z) / n
  return [Math.max(0, (center - margin) / denom), Math.min(1, (center + margin) / denom)]
}

export function statistics(data: EvalRow[]) {
  const rows = data.map((row) => {
    const result =
      row.primary === null || row.secondary === null ? null : summarizeVotes(row.primary, row.secondary)
    const verdict = result === null || result.uncertain ? null : result.predicted
    const actual = row.grade === 5
    return { ...row, actual, verdict, correct: verdict === null ? null : actual === verdict }
  })
  const accepted = rows.filter((r) => r.verdict !== null),
    correct = accepted.filter((r) => r.correct).length
  const successes = accepted.filter((r) => r.actual)
  const failures = accepted.filter((r) => !r.actual)
  const near = accepted.filter((r) => r.grade === 4)
  const falseWins = failures.filter((r) => r.verdict === true).length
  const falseFailures = successes.filter((r) => r.verdict === false).length
  return {
    rows,
    n: data.length,
    decided: accepted.length,
    correct,
    falseWins,
    falseFailures,
    near: near.length,
    nearCorrect: near.filter((r) => r.correct).length,
    successes: successes.length,
    failures: failures.length,
    agreement: accepted.length ? correct / accepted.length : 0,
    interval: wilson(correct, accepted.length),
  }
}

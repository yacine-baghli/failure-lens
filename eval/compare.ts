import { readFileSync } from 'node:fs'
import { benchmark, methods, type Pair } from '../shared/benchmark.js'

const rows: Pair[] = JSON.parse(readFileSync('public/benchmark.json', 'utf8')).rows
const pct = (value: number | null) => (value === null ? '—' : (100 * value).toFixed(1) + '%')
console.table(
  methods.map((method) => {
    const s = benchmark(rows, method)
    return {
      method,
      correct: s.correct,
      decided: s.decided,
      agreement: pct(s.agreement),
      coverage: pct(s.coverage),
      balanced: pct(s.balanced),
      falseSuccess: s.fp,
      falseFailure: s.fn,
      review: s.deferred,
    }
  }),
)
const joint = benchmark(rows, 'Both agree')
console.table(joint.groups)
console.log('Wilson 95% interval on decided outcomes', joint.interval.map(pct))
console.log(joint.fp, 'false successes among', joint.tp + joint.fp, 'success calls.')

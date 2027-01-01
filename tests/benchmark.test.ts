import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { benchmark, methods, type Pair } from '../shared/benchmark.js'

const data: Pair[] = JSON.parse(readFileSync('public/benchmark.json', 'utf8')).rows
const sample: { index: number }[] = JSON.parse(readFileSync('eval/sample.json', 'utf8'))

test('the additional benchmark excludes every frozen row and accounts for every grade', () => {
  const all = [...data.map((d) => d[0]), ...sample.map((s) => s.index)].sort((a, b) => a - b)
  assert.equal(data.length, 2807)
  assert.deepEqual(
    all,
    Array.from({ length: 2831 }, (_, i) => i),
  )
  assert.ok(
    data.every(
      (row) =>
        row.length === 4 &&
        row[1] !== null &&
        row
          .slice(1)
          .every((score) => score === null || (Number.isInteger(score) && score >= 1 && score <= 5)),
    ),
  )
  const s = benchmark(data, 'Both agree')
  assert.deepEqual(
    s.groups.map((g) => g.n),
    [687, 639, 554, 412, 515],
  )
  assert.deepEqual(s.groups[3], {
    label: 'Near miss',
    grade: 4,
    n: 412,
    correct: 128,
    missed: 146,
    deferred: 138,
  })
  assert.equal(s.fp, s.tp)
  assert.equal(s.fp, 399)
  assert.equal(s.tn, 1320)
  assert.equal(s.fn, 39)
  assert.equal(s.deferred, 650)
  assert.equal(data.filter((d) => d[2] === null || d[3] === null).length, 12)
  assert.equal(s.correct, 1719)
  assert.equal(s.decided, 2157)
})

test('individual scores and abstentions use the same human completion threshold', () => {
  const scores = methods.map((m) => benchmark(data, m))
  assert.deepEqual(
    scores.map((s) => [s.correct, s.decided, s.deferred, s.fp, s.fn]),
    [
      [1719, 2157, 650, 399, 39],
      [2055, 2798, 9, 653, 90],
      [2032, 2804, 3, 708, 64],
      [2292, 2807, 0, 0, 515],
    ],
  )
  assert.equal(scores.at(-1)?.balanced, 0.5)
  for (const s of scores) {
    assert.equal(s.n, s.correct + s.fp + s.fn + s.deferred)
    assert.equal(s.decided, s.n - s.deferred)
    assert.equal(s.agreement, s.correct / s.decided)
  }
  const disputed: Pair[] = [
    [0, 5, 5, null],
    [1, 4, 4, 5],
  ]
  const consensus = benchmark(disputed, 'Both agree')
  assert.equal(consensus.decided, 0)
  assert.equal(consensus.balanced, null)
  assert.equal(consensus.agreement, null)
})

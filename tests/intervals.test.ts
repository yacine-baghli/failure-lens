import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseBatch } from '../shared/input.js'
import { replay, replayCurve, results } from '../shared/checks.js'
import { failureAt, eventBands } from '../shared/events.js'
import { telemetryReport } from '../shared/reference.js'
import type { Check, Rule, Sample } from '../shared/types.js'

const guard: Rule = { signal: 'contact', scope: 'always', op: '==', value: 0, seconds: 0 }
const trace = (values: (number | null)[]) => values.map((contact, t) => ({ t, contact, reward: 1 }))

test('recurring disturbances recover locally without overriding a breached invariant', () => {
  const batch = parseBatch(trace([0, 1, 1, 0, 1, 0, 0]))
  const report = telemetryReport(batch, [guard])
  const [row] = results(batch, report)
  assert.deepEqual(
    row.events.map((e) => [e.start, e.end, e.recovered]),
    [
      [1, 3, true],
      [4, 5, true],
    ],
  )
  assert.equal(row.success, false)
  assert.equal(row.falseWin, true)
  assert.equal(row.fixed.success, false)
  assert.equal(report.clusters.length, 1)
  assert.deepEqual(report.clusters[0].events, ['0.0', '0.1'])
  assert.equal(failureAt(row.events, 1)?.id, '0.0')
  assert.equal(failureAt(row.events, 3), undefined)
  assert.equal(failureAt(row.events, 4)?.id, '0.1')
  assert.equal(failureAt(row.events, 5), undefined)
})

test('ranks modes by distinct rollouts before number of occurrences', () => {
  const batch = parseBatch({
    episodes: [
      [0, 1, 0, 1, 0, 1, 0],
      [0, 0, 0],
    ].map((values) => ({
      samples: trace(values).map((s) => ({ ...s, clear: s.t === 0 ? 0 : 1 })),
    })),
  })
  const report = telemetryReport(batch, [guard, { ...guard, signal: 'clear', value: 1 }])
  assert.deepEqual(
    report.clusters.map((c) => [c.label, c.events.length]),
    [
      ['Clear mismatch', 2],
      ['Contact mismatch', 3],
    ],
  )
  assert.deepEqual(
    results(batch, report).map((r) => r.success),
    [false, false],
  )
})

test('tail clips the first violation to its window and retains later missing samples', () => {
  const batch = parseBatch(trace([1, 0, 1, 0, null, 0, 1]))
  const report = telemetryReport(batch, [{ ...guard, scope: 'tail', seconds: 3.5 }])
  const [row] = results(batch, report)
  assert.deepEqual(
    row.events.map((e) => [e.start, e.end, e.recovered]),
    [
      [2.5, 3, true],
      [4, 5, true],
      [6, 6, false],
    ],
  )
  assert.match(row.events[1].title, /unobserved/)
  assert.match(row.events[0].evidence, /at 2 s/)
  assert.equal(failureAt(row.events, 6)?.id, '0.2')
  assert.equal(row.success, false)
  const short = telemetryReport(batch, [{ ...guard, scope: 'tail', seconds: 6.5 }])
  assert.equal(short.clusters[0].label, 'Insufficient duration')
  const ever = telemetryReport(batch, [{ ...guard, scope: 'ever', value: 5 }])
  assert.equal(ever.observation.readings[0].events[0].start, 0)
  const last = telemetryReport(batch, [{ ...guard, scope: 'last' }])
  assert.equal(last.observation.readings[0].events[0].start, 6)
})

test('dense shading merges overlaps without discarding the selected evidence', () => {
  const batch = parseBatch(trace([1, 0, 1, 0, 1]))
  const report = telemetryReport(batch, [guard, { ...guard, op: '<=', value: 0 }])
  const [row] = results(batch, report)
  assert.equal(row.events.length, 6)
  assert.deepEqual(eventBands(row.events, 0.01), [
    { start: 0, end: 1 },
    { start: 2, end: 3 },
    { start: 4, end: 4 },
  ])
  assert.equal(eventBands(row.events, 1).length, 1)
  assert.equal(failureAt(row.events, 0, '0.1')?.id, '0.1')
})

test('one-pass prefix scores agree exactly with rescoring every trace prefix', () => {
  const samples: Sample[] = Array.from({ length: 401 }, (_, i) => ({
    t: i / 24 + (i % 4) * 0.0001,
    contact: i % 31 === 10 ? null : i % 43 === 13 ? 1 : 0,
  }))
  const rules: Check = [
    guard,
    { ...guard, scope: 'last' },
    { ...guard, scope: 'ever', value: 1 },
    ...[1e-9, 0.02, 0.5, 1.001, 8, 60].map((seconds) => ({
      ...guard,
      scope: 'tail' as const,
      seconds,
    })),
  ]
  for (const check of [[], rules, ...rules.map((r) => [r])]) {
    for (const trace of [
      samples,
      [...samples.slice(0, 30), { t: 0, contact: 0 }, ...samples.slice(30, 60)],
    ]) {
      const expected = trace.map((_, i) => replay(trace.slice(0, i + 1), check).reward)
      assert.deepEqual(replayCurve(trace, check), expected)
    }
  }
})

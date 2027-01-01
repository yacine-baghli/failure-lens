import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseBatch } from '../shared/input.js'
import { results } from '../shared/checks.js'
import { telemetryReport } from '../shared/reference.js'
import type { Check } from '../shared/types.js'

const check: Check = [{ signal: 'released', op: '==', value: 1, scope: 'last', seconds: 0 }]
const batch = parseBatch({
  episodes: [1, 0, 1, 1].map((released, i) => ({
    ...(i === 2 && { success: true }),
    samples: [
      { t: 0, released: 0, reward: 0 },
      { t: 1, released, reward: 1 },
    ],
  })),
})

test('a manual review leaves original evidence and supplied labels intact', () => {
  const report = telemetryReport(batch, check)
  const before = JSON.stringify({ batch, report })
  const initial = results(batch, report)
  const revised = results(batch, report, check, { 0: false, 1: null, 2: false })
  assert.deepEqual(
    revised.map((r) => [r.automatic, r.success, r.source, r.falseWin]),
    [
      [true, false, 'human', true],
      [false, null, 'deferred', false],
      [true, true, 'provided', false],
      [true, true, 'rule', false],
    ],
  )
  assert.deepEqual(
    revised.map((r) => r.events),
    initial.map((r) => r.events),
  )
  assert.deepEqual(
    revised.map((r) => r.fixed),
    initial.map((r) => r.fixed),
  )
  assert.equal(before, JSON.stringify({ batch, report }))
  assert.deepEqual(results(batch, report), initial)
})

test('a person can resolve an abstention without erasing the split vote', () => {
  const report = telemetryReport(batch, check)
  report.observation.readings[0].probability = 85
  report.reviews = [{ id: 0, outcome: 'Release is unclear', probability: 25 }]
  assert.equal(results(batch, report)[0].source, 'abstained')
  const [r] = results(batch, report, check, { 0: false })
  assert.equal(r.source, 'human')
  assert.equal(r.success, false)
  assert.equal(r.automatic, null)
  assert.equal(r.uncertain, true)
  assert.equal(r.falseWin, true)
})

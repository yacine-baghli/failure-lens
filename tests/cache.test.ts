import { test } from 'node:test'
import assert from 'node:assert/strict'
import { digest, inputDigest, validateSaved } from '../server/cache.js'
import { VERSION } from '../server/gemini.js'
import { example } from '../server/input.js'
import { observationSchema, prepareObservation } from '../server/observe.js'
import { completeReport, verifiedFile, readAnalysisStream } from '../shared/stream.js'
import { contracts, telemetryReport } from '../shared/reference.js'
import type { Example, Inputs, Report } from '../shared/types.js'

// Exercise only serialization and schema checks, without a model invocation.
// This fixture copies readings from simulator rules. It never leaves the test.
function schemaFixture(input: Inputs) {
  const batch = input.batch as Example
  const report = telemetryReport(batch, contracts[batch.id], batch)
  const payload: Report = {
    ...report,
    version: VERSION,
    model: 'schema-fixture',
    usage: { calls: 3, input: 1, output: 1 },
    reviews: batch.episodes.map((ep, id) => ({
      id,
      probability: ep.success ? 100 : 0,
      outcome: 'Schema validation',
    })),
    observation: {
      ...report.observation,
      readings: report.observation.readings.map((r) => ({
        id: r.id,
        events: r.events,
        outcome: r.outcome,
        probability: r.measuredSuccess ? 100 : 0,
        trace: [r.trace[0], r.trace.at(-1)!],
      })),
    },
  }
  payload.observation = prepareObservation(batch, observationSchema.parse(payload.observation))
  return { report: payload, inputs: inputDigest(input) }
}

test('a saved report is tied to the exact manifest, media order and pipeline version', async () => {
  const input = await example('drawer', 'public')
  const saved = schemaFixture(input)
  assert.deepEqual(validateSaved(input, saved), saved.report)
  assert.throws(
    () => validateSaved({ ...input, batch: { ...input.batch, task: 'Open' } }, saved),
    /changed/,
  )
  assert.throws(() => validateSaved({ ...input, media: [...input.media].reverse() }, saved), /changed/)
  for (const change of [
    (r: Report) => {
      r.version = 'old'
    },
    (r: Report) => {
      r.observation.criterion = 'Wrong specification'
    },
    (r: Report) => {
      r.audit.check[0].signal = 'reward'
    },
    (r: Report) => {
      r.clusters[0].events = ['9.0']
    },
    (r: Report) => {
      r.reviews.pop()
    },
    (r: Report) => {
      r.observation.readings[0].trace[1].t = 25
    },
    (r: Report) => {
      r.clusters[0].lesson.levels = []
    },
    (r: Report) => {
      r.audit.check[0].value = NaN
    },
    (r: Report) => {
      r.usage.calls = 2
    },
  ]) {
    const copy = structuredClone(saved)
    change(copy.report)
    assert.throws(() => validateSaved(input, copy))
  }
  const local = telemetryReport(input.batch, contracts.drawer, input.batch as Example)
  assert.throws(() => validateSaved(input, { inputs: saved.inputs, report: local }))
})

test('the client rejects stale bytes and a response missing a requested rollout', async () => {
  const input = await example('sort', 'public')
  const record = schemaFixture(input)
  const file = JSON.stringify(record)
  assert.equal(await verifiedFile(file, digest(file)), true)
  assert.equal(await verifiedFile(file + ' ', digest(file)), false)
  assert.equal(completeReport(record.report, 5), true)
  assert.equal(completeReport(record.report, 6), false)
  const response = () => new Response(JSON.stringify({ type: 'result', report: record.report })).body!
  await assert.rejects(
    readAnalysisStream(response(), () => {}, 6),
    /incomplete/,
  )
  assert.deepEqual(await readAnalysisStream(response(), () => {}, 5), record.report)
})

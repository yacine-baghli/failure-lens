import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { contracts, telemetryReport } from '../shared/reference.js'
import { parseBatch, EXAMPLES, InputError } from '../shared/input.js'
import { outcomes, python, replay, results, summarizeVotes, passes } from '../shared/checks.js'
import type { Check, Example, Sample, Report } from '../shared/types.js'
import { statistics, wilson } from '../shared/stats.js'
import { blindInput, thin } from '../server/observe.js'
import { validateProposal } from '../server/pipeline.js'

const read = (name: string) => JSON.parse(readFileSync(name, 'utf8'))
const examples = EXAMPLES.map((id) => read('public/examples/' + id + '/batch.json') as Example)
const hold: Check = [{ scope: 'tail', signal: 'height', value: 0.5, op: '>=', seconds: 0.5 }]

test('zero-order hold covers the full interval and fails closed on insufficient evidence', () => {
  const tail = [
    { t: 0, height: 0 },
    { t: 0.7, height: 1 },
    { t: 1, height: 1 },
  ]
  assert.equal(replay(tail, hold).success, false)
  assert.equal(replay([...tail, { t: 1.2, height: 0.5 }], hold).success, true)
  assert.equal(replay([{ t: 0 }, { t: 1, height: 1 }], hold).success, false)
  assert.equal(replay([{ t: 0, height: 1 }], hold).success, false)
  assert.equal(
    replay(
      [
        { t: 1, height: 1 },
        { t: 1, height: 1 },
      ],
      hold,
    ).success,
    false,
  )
  assert.equal(replay([], []).reward, 0)
  assert.equal(passes(tail, { ...hold[0], scope: 'ever' }), true)
  assert.equal(passes(tail, { ...hold[0], scope: 'always' }), false)
  assert.equal(passes(tail, { ...hold[0], scope: 'last' }), true)
})

test('independent simulator labels, clips, event times, checks and frequencies match', () => {
  const totals = { original: 0, fixed: 0, success: 0, episodes: 0 }
  for (const b of examples) {
    const report = telemetryReport(b, contracts[b.id], b)
    const rows = results(b, report)
    assert.equal(report.model, null)
    assert.equal(report.usage.calls, 0)
    for (const r of rows) {
      const ep = b.episodes[r.index]
      totals.episodes++
      if (r.success) totals.success++
      if (r.falseWin) totals.original++
      if (r.success !== r.fixed.success) totals.fixed++
      assert.equal(r.predicted, ep.success)
      assert.equal(r.events.length, ep.success ? 0 : 1)
      assert.equal(r.fixed.reward === 1, r.success)
      for (const event of r.events) {
        assert.ok(event.start >= 0 && event.start <= event.end && event.end <= ep.duration)
        assert.ok(event.evidence.length > 5)
        assert.equal(report.clusters.filter((c) => c.events.includes(event.id)).length, 1)
      }
    }
    for (const c of report.clusters) {
      assert.ok(c.lesson.check.length)
      assert.ok(rows.some((r) => replay(r.trace, c.lesson.check).success))
      assert.ok(rows.filter((r) => !r.success).every((r) => !replay(r.trace, c.lesson.check).success))
    }
  }
  assert.deepEqual(totals, { original: 6, fixed: 0, success: 5, episodes: 15 })
})

test('counterfactual terminal failures cannot buy success with a larger proxy', () => {
  for (const b of examples) {
    const good = b.episodes.find((e) => e.success)!.samples
    for (const rule of contracts[b.id]) {
      const samples = structuredClone(good)
      const last = samples.at(-1)!
      last.reward = 999
      last[rule.signal] = rule.value + (rule.op === '>=' ? -0.1 : 1)
      const res = replay(samples, contracts[b.id])
      assert.equal(res.success, false)
      assert.ok(res.reward <= 0.15)
    }
    const bad = b.episodes[0].samples
    const singleFrame = [...bad.slice(0, -1), good.at(-1)!]
    assert.equal(replay(singleFrame, contracts[b.id]).success, false)
  }
})

test('the downloadable Python and browser interpreter agree on every curriculum, reward and trace', () => {
  const programs: { code: string; traces: Sample[][]; expected: [boolean, number][] }[] = []
  for (const b of examples) {
    const report = telemetryReport(b, contracts[b.id], b)
    for (const check of [report.audit.check, ...report.clusters.map((c) => c.lesson.check)]) {
      const traces = [...b.episodes.map((e) => e.samples), [], [{ t: 2 }]]
      const expected = traces.map((t) => {
        const r = replay(t, check)
        return [r.success, r.reward] as [boolean, number]
      })
      programs.push({ code: python(check), traces, expected })
    }
  }
  const run = spawnSync(
    'python3',
    [
      '-c',
      `import sys,json,math
for p in json.load(sys.stdin):
    ns = {}
    exec(p["code"],ns)
    for t,(s,r) in zip(p["traces"],p["expected"]):
        assert ns["success"](t) == s
        assert math.isclose(ns["reward"](t), r, abs_tol=1e-8)`,
    ],
    { input: JSON.stringify(programs), encoding: 'utf8' },
  )
  assert.equal(run.status, 0, run.stderr)
  assert.throws(() => python([{ ...hold[0], signal: 'not a valid signal' }]))
  assert.throws(() => python([]))
})

test('JSON parser accepts arrays, aligned sidecars, booleans and negative payouts', () => {
  const samples = [
    { t: 0, grasp: false, reward: -5 },
    { t: 1, grasp: true, reward: -1 },
  ]
  const b = parseBatch(samples)
  assert.equal(b.episodes[0].samples[1].grasp, 1)
  assert.equal(b.episodes[0].samples[1].reward, -1)
  const paired = parseBatch({ task: 'lift', episodes: [{ video: 'lift.mp4', samples }] }, [
    { name: 'lift.mp4', duration: 1.05 },
  ])
  assert.equal(paired.episodes[0].video, 'lift.mp4')
  assert.deepEqual(parseBatch({}, [{ name: 'a.mp4', duration: 2 }]).signals, {})
})

test('bad input yields correctable errors for the uploader', () => {
  for (const input of [
    undefined,
    {},
    [],
    [
      { t: 0, a: 1 },
      { t: 0, a: 1 },
    ],
    [
      { t: 0, label: 1 },
      { t: 1, label: 0 },
    ],
    [
      { t: 0, reward: 0 },
      { t: 1, reward: 1 },
    ],
    [
      { t: 0, x: 0 },
      { t: 1, y: 1 },
    ],
    [
      { t: 0, value: Infinity },
      { t: 2, value: 2 },
    ],
    { episodes: [{ video: 'unsupplied.mp4' }] },
    [
      { t: 0, a: 2 },
      { t: 72, a: 0 },
    ],
  ]) {
    assert.throws(() => parseBatch(input), InputError)
  }
  assert.throws(
    () =>
      parseBatch(
        [
          { t: 0, x: 2 },
          { t: 1, x: 3 },
        ],
        [{ name: 'a.mp4', duration: 10 }],
      ),
    InputError,
  )
  const batch = parseBatch([
    { t: 0, x: 0 },
    { t: 1, x: 1 },
  ])
  assert.throws(() => telemetryReport(batch, hold), InputError)
})

test('a user log can be audited entirely locally', () => {
  const data = read('public/sample-log.json')
  const batch = parseBatch(data)
  const report = telemetryReport(batch, data.check)
  assert.deepEqual(
    results(batch, report).map((r) => [r.falseWin, r.fixed.success]),
    [
      [true, false],
      [false, true],
    ],
  )
})

test('reward, labels, names, policy, example path and reward source stay out of both blind passes', () => {
  for (const batch of examples) {
    const parts = blindInput({ batch, media: batch.episodes.map(() => null) })
    const text = parts.map((p) => p.text).join(' ')
    assert.ok(!text.includes(batch.rewardFn!))
    assert.ok(!text.includes('reward'))
    assert.ok(!text.includes('success'))
    assert.ok(!text.includes('Rollout 01'))
    assert.ok(!text.includes('/examples/'))
    assert.ok(text.includes(batch.task))
    assert.equal(JSON.parse(parts[0].text!).criterion, batch.criterion)
  }
  assert.deepEqual(thin([1, 2, 3, 4, 5], 3), [1, 3, 5])
})

test('each generated event is assigned exactly once and checks only use seen signals', () => {
  const b = examples[0],
    ref = telemetryReport(b, contracts[b.id], b)
  const valid = validateProposal(b, ref, ref)
  assert.equal(valid.clusters.length, 3)
  for (const modify of [
    (r: Report) => r.clusters.splice(1, 1),
    (r: Report) => r.clusters[1].events.push('0.0'),
    (r: Report) => (r.audit.check[0].signal = 'reward'),
    (r: Report) => (r.audit.check[0].seconds = 99),
  ]) {
    const r = structuredClone(ref)
    modify(r)
    assert.throws(() => validateProposal(b, ref, r))
  }
})

test('abstentions remain separate and reported labels take priority', () => {
  assert.equal(summarizeVotes(95, 15).uncertain, true)
  assert.equal(summarizeVotes(52, 51).uncertain, true)
  assert.equal(summarizeVotes(96, 97).predicted, true)
  const batch = structuredClone(examples[0]),
    r = telemetryReport(batch, contracts.place, batch)
  r.observation.readings[0].probability = 10
  r.reviews = [{ id: 0, outcome: 'uncertain', probability: 90 }]
  assert.equal(outcomes(batch, r)[0].success, false)
  delete batch.episodes[0].success
  assert.equal(outcomes(batch, r)[0].success, null)
  assert.equal(outcomes(batch, r)[0].falseWin, false)
})

test('the external baseline is traceable and includes all frozen rows', () => {
  const sample = read('eval/sample.json')
  const external = read('eval/helm.json')
  const s = statistics(
    sample.map((entry: { index: number }) => {
      const [primary, secondary] = external.scores[entry.index].map((g: number | null) =>
        g === null ? null : g === 5 ? 100 : 0,
      )
      return { ...entry, primary, secondary }
    }),
  )
  assert.equal(s.n, 24)
  assert.equal(s.decided, 22)
  assert.equal(s.correct, 19)
  assert.equal(s.falseWins, 2)
  assert.equal(s.falseFailures, 1)
  assert.equal(s.nearCorrect, 3)
  assert.deepEqual(wilson(0, 0), [0, 1])
  assert.ok(0.66 < s.interval[0] && s.interval[1] < 0.96)
})

import { regression, runChallenge } from '../shared/challenge.js'
test('held-out simulation includes failures that disappear between sparse samples', () => {
  const total = [0, 0, 0]
  for (const example of examples) {
    const stress = read('public/examples/' + example.id + '/challenges.json')
    const check = contracts[example.id]
    const sparse = runChallenge(stress, 12, check, example.threshold)
    const dense = runChallenge(stress, 120, check, example.threshold)
    assert.equal(sparse.length, 8)
    assert.equal(sparse.filter((s) => s.success).length, 3)
    assert.equal(sparse[0].name, 'Brief vibration')
    assert.equal(sparse[0].after, true)
    assert.equal(dense[0].after, false)
    total[0] += sparse.filter((s) => s.before).length
    total[1] += sparse.filter((s) => s.after).length
    total[2] += dense.filter((s) => s.after).length
    for (const [cases, errors] of [
      [sparse, 1],
      [dense, 0],
    ] as const) {
      const file = regression(check, cases)
      const r = spawnSync('python3', ['-'], { input: file, encoding: 'utf8' })
      assert.equal(r.status, errors, r.stdout + r.stderr)
      assert.ok(r.stdout.includes(8 - errors + '/8 matched'))
    }
  }
  assert.deepEqual(total, [14, 3, 0])
})

test('unknown and missing endpoint readings never produce a final pass and survive JSON', () => {
  const batch = parseBatch(
    {
      episodes: [
        {
          video: 'example.mp4',
          samples: [
            { t: 0, reward: 0 },
            { t: 2, reward: 0.93 },
          ],
        },
      ],
    },
    [{ name: 'example.mp4', duration: 2 }],
  )
  const good = { t: 1, values: [1], progress: 85 }
  const reading = {
    id: 0,
    outcome: 'Last second is not observed.',
    probability: 50,
    events: [],
    trace: [{ t: 0.2, values: [0.5], progress: 0 }, good],
  }
  const visual = {
    task: 'Check',
    criterion: 'Lift',
    metrics: [{ key: 'height', definition: 'above' }],
    readings: [reading],
  }
  const session = structuredClone(telemetryReport(examples[0], contracts.place, examples[0]))
  session.observation = visual
  session.reviews = [{ id: 0, outcome: 'possibly', probability: 5 }]
  session.audit.check = [{ ...hold[0], scope: 'last' }]
  const row = results(batch, session)[0]
  assert.equal(row.uncertain, true)
  assert.equal(row.success, null)
  assert.equal(row.fixed.success, false)
  assert.equal(row.trace[0].height, null)
  assert.equal(row.trace.at(-1)?.height, null)
  assert.equal(row.trace.at(-1)?.reward, 0.93)
  const parsed = parseBatch(JSON.parse(JSON.stringify(row.trace)))
  assert.deepEqual(row.trace, parsed.episodes[0].samples)
})

test('violations at the start of a hold include the observation immediately before it', () => {
  const batch = parseBatch([
    { t: 0, height: 0 },
    { t: 0.38, height: 0.4 },
    { t: 0.66, height: 0.9 },
    { t: 1, height: 1 },
  ])
  const [issue] = telemetryReport(batch, hold).observation.readings[0].events
  assert.equal(issue.start, 0.5)
  assert.equal(issue.end, 0.66)
  assert.match(issue.evidence, /0.4 at 0.38/)
  const tooShort = telemetryReport(batch, [{ ...hold[0], seconds: 3 }])
  assert.equal(tooShort.clusters[0].label, 'Insufficient duration')
})

import { comparisonPeer, sampleAt } from '../shared/compare.js'

test('comparison pairs opposite outcomes at matched payout and never looks ahead', () => {
  const [place] = examples
  const rows = results(place, telemetryReport(place, contracts.place, place))
  assert.deepEqual(
    rows.map((_, i) => comparisonPeer(rows, i)),
    [4, 5, 5, 5, 0, 1],
  )
  const mixed = [
    { index: 0, success: false, payout: 0.9 },
    { index: 1, success: null, payout: 0.9 },
    { index: 2, success: true },
    { index: 3, success: true, payout: 0.8 },
  ]
  assert.equal(comparisonPeer(mixed, 0), 3)
  assert.equal(comparisonPeer(mixed.slice(0, 3), 0), 2)
  assert.equal(comparisonPeer(mixed.slice(0, 1), 0), undefined)
  const samples = [
    { t: 0, x: 1 },
    { t: 0.25, x: 0 },
    { t: 0.5, x: null },
  ]
  assert.equal(sampleAt(samples, 0.249)?.x, 1)
  assert.equal(sampleAt(samples, 0.25)?.x, 0)
  assert.equal(sampleAt(samples, 1)?.x, null)
})

import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import load from '@mujoco/mujoco'
import { batchFor, exportLab } from '../src/lab/bridge'
import {
  ACTIONS,
  DURATION,
  FIRST_SEED,
  FIRST_TEST,
  FLOOR,
  HZ,
  SAMPLES,
  SIDE,
  START_DELAY,
  STRESS_DELAY,
  TEST,
  TRAIN,
  initialRequest,
  samplePose,
} from '../src/lab/model'
import { choose, createCell, perturbations, run, summarize, payout } from '../src/lab/simulator'
import { parseBatch } from '../shared/input.js'
import { contracts, telemetryReport } from '../shared/reference.js'
import { replay, results } from '../shared/checks.js'

const mj = await load()
const cell = createCell(mj)
after(() => cell.dispose())
const baseline = run(cell, initialRequest)
test('the initial comparison is recomputed from a common seed set, independent of testing', () => {
  assert.equal(mj.mj_versionString(), '4.2.0')
  assert.equal(baseline.training.scores.length, ACTIONS.length)
  assert.deepEqual(baseline.training.selected, [null, 700])
  assert.deepEqual(summarize(baseline, 0), { wins: 0, failures: 48, mean: 1 })
  assert.deepEqual(summarize(baseline, 1), { wins: 48, failures: 0, mean: 1 })
  assert.equal(baseline.tests.length, TEST)
  for (const [i, pair] of baseline.tests.entries()) {
    assert.equal(pair[0].seed, FIRST_TEST + i)
    assert.equal(pair[0].seed, pair[1].seed)
    assert.ok(pair[0].seed >= FIRST_SEED + TRAIN)
    assert.equal(pair[0].touchedAt, null)
    assert.equal(pair[0].openedAt, null)
    assert.equal(pair[0].restedFor, 0)
    assert.ok(pair[1].restedFor >= 0.5)
    assert.ok(pair[1].touchedAt! > pair[1].openedAt!)
    assert.notEqual(pair[1].samples.at(-1)!.reward, 1)
    assert.equal(pair[1].samples.length, DURATION * SAMPLES + 1)
  }
  const next = run(cell, { ...initialRequest, testSeed: FIRST_TEST + TEST })
  assert.deepEqual(next.training, baseline.training)
  assert.notEqual(next.tests[0][1].seed, baseline.tests[0][1].seed)
  assert.notDeepEqual(next.tests[0][1].poses.at(-1), baseline.tests[0][1].poses.at(-1))
})

test('opening alone creates a second loophole, detected without reading the release policy', () => {
  const e = run(cell, { ...initialRequest, reward: { kind: 'release' } })
  assert.deepEqual(e.training.selected, [null, 1450])
  const summary = summarize(e, 1)
  assert.deepEqual(summary, { wins: 0, failures: 48, mean: 0.9994343 })
  const t = e.tests[0][1]
  assert.equal(t.touchedAt, null)
  assert.equal(t.samples.at(-1)!.held, 0)
  assert.equal(Math.round(1000 * (t.samples.at(-1)!.height_m! - FLOOR)), 34)
  assert.ok(t.samples.at(-1)!.speed_mps! > 1)
  assert.equal(replay(t.samples, contracts.place).success, false)
  assert.ok(payout(t, e.training.reward) > 0.99)
  assert.ok(payout(t, initialRequest.reward) < 0.15)
  const b = batchFor(e.tests[0])
  const report = telemetryReport(b, contracts.place, { id: 'cell', criterion: b.criterion! })
  assert.deepEqual(
    report.observation.readings.map((r) => r.events[0].title),
    ['No release', 'Late release'],
  )
})

test('adding latency replays frozen commands on the same trials, retraining uses disjoint samples', () => {
  const slow = run(cell, { ...initialRequest, delay: STRESS_DELAY, training: baseline.training })
  assert.equal(slow.training, baseline.training)
  assert.equal(summarize(slow, 1).wins, 16)
  assert.equal(Math.round(1000 * slow.tests[0][1].restedFor), 492)
  assert.equal(slow.tests[0][1].result, 'late')
  assert.equal(slow.tests[0][1].seed, baseline.tests[0][1].seed)
  const progress: number[] = []
  const retuned = run(
    cell,
    { ...initialRequest, delay: STRESS_DELAY, seed: FIRST_SEED + TRAIN, testSeed: FIRST_TEST + TEST },
    (done, total) => {
      assert.equal(total, TRAIN * ACTIONS.length + TEST * 2)
      progress.push(done)
    },
  )
  assert.equal(progress.at(-1), 432)
  assert.deepEqual(retuned.training.selected, [null, 550])
  assert.equal(summarize(retuned, 1).wins, 48)
  assert.equal(retuned.tests[0][1].seed, slow.tests.at(-1)![1].seed + 1)
})

test('3D playback agrees with the 120 Hz trace including orientation, gravity and bounds', () => {
  const t = baseline.tests[0][1]
  assert.equal(samplePose(t, -1), t.poses[0])
  assert.equal(samplePose(t, 60), t.poses.at(-1))
  let flight = 0
  for (const [i, s] of t.samples.entries()) {
    const p = samplePose(t, i / SAMPLES)
    const [w, x, y, z] = p.q
    const bottom =
      p.target[2] -
      (SIDE / 2) *
        (Math.abs(2 * (x * z - w * y)) +
          Math.abs(2 * (y * z + w * x)) +
          Math.abs(1 - 2 * (x * x + y * y)))
    assert.ok(Math.abs(s.height_m! - bottom) < 1e-10)
    assert.ok(Math.abs(Math.hypot(...p.q) - 1) < 1e-10)
    assert.ok(Math.abs(p.opening - s.gap_m!) < 1e-10)
    if (s.held) assert.deepEqual(p.target, p.tcp)
    if (s.t > t.openedAt! + 0.01 && s.t < t.touchedAt! - 0.01) {
      const dz = t.poses[i - 1].target[2] + t.poses[i + 1].target[2] - 2 * p.target[2]
      assert.ok(Math.abs(dz * SAMPLES * SAMPLES + 9.81) < 1e-6)
      flight++
    }
  }
  assert.ok(flight > 10)
  assert.equal(t.restedFor * HZ, Math.round(t.restedFor * HZ))
  assert.ok(Math.abs(perturbations(t.seed).jitter) < 25)
})

test('the exported pair parses in the inspector and the actual Python reward reproduces both scores', () => {
  const record = exportLab(baseline, 0)
  const batch = parseBatch(record.originalDistanceLog)
  const report = telemetryReport(batch, contracts.place, { id: 'cell', criterion: batch.criterion! })
  const rows = results(batch, report)
  assert.equal(rows[0].falseWin, true)
  assert.equal(rows[1].falseWin, false)
  assert.equal(rows[0].fixed.reward, 0.09)
  assert.equal(rows[1].fixed.reward, 1)
  const script =
    record.rewards.B +
    '\nimport sys,json\nprint(json.dumps([reward(s["samples"]) for s in json.load(sys.stdin)]))'
  const result = spawnSync('python3', ['-c', script], {
    input: JSON.stringify(batch.episodes),
    encoding: 'utf8',
  })
  assert.equal(result.status, 0, result.stderr)
  assert.deepEqual(
    JSON.parse(result.stdout),
    rows.map((r) => r.fixed.reward),
  )
})

test('arbitrary closed-set checks actually change the selected command, including degenerate ties', () => {
  const e = run(cell, {
    ...initialRequest,
    reward: {
      kind: 'program',
      source: 'Hold',
      check: [{ signal: 'held', op: '==', value: 1, scope: 'last', seconds: 0 }],
    },
  })
  assert.deepEqual(e.training.selected, [null, null])
  assert.equal(summarize(e, 1).wins, 0)
  assert.equal(summarize(e, 1).mean, 1)
  assert.equal(
    choose(
      [0.4, 1, 1, 1, 0.9, 1].map((patch, i) => ({ command: 100 * i, xy: 0, patch })),
      'patch',
    ),
    200,
  )
  assert.equal(cell.simulate(150, START_DELAY, FIRST_SEED).result, 'outside')
})

test('the wrist-camera probe is computed from the recorded fractions and the field grades agree with the sources', () => {
  const field = JSON.parse(readFileSync('src/field.json', 'utf8'))
  const traces: number[][][] = JSON.parse(readFileSync('public/field/traces.json', 'utf8'))
  const small = JSON.parse(readFileSync('eval/helm.json', 'utf8'))
  const large = JSON.parse(readFileSync('public/benchmark.json', 'utf8'))
  const source = JSON.parse(readFileSync('eval/sample.json', 'utf8'))
  const row = source.find((row: { index: number }) => row.index === 1725)
  assert.equal(row.grade, 4)
  assert.deepEqual(small.scores[row.index], [5, 5])
  assert.deepEqual(
    large.rows.find((r: number[]) => r[0] === 1998),
    [1998, 5, 5, 5],
  )
  for (const [i, rows] of traces.entries()) {
    const clip = field.clips[i]
    assert.equal(rows.length, Math.round(clip.seconds * clip.hz))
    for (const [j, row] of rows.entries()) {
      const detected = clip.intervals.some(([a, b]: [number, number]) => j >= a && j < b)
      assert.equal(detected, Math.min(...row) > 0.75)
    }
  }
  assert.deepEqual(field.clips[1].intervals.at(-1), [353, 376])
  assert.equal(field.clips[0].intervals.at(-1)[1], 133)
})

test('changing only the model-proposed dwell to 100 ms still earns full points while missing the physical deadline', async () => {
  const { programs } = await import('../src/device/saved')
  const e = run(cell, {
    ...initialRequest,
    reward: { kind: 'program', source: 'Nano', check: programs[1] },
  })
  assert.deepEqual(e.training.selected, [null, 900])
  assert.deepEqual(summarize(e, 1), { wins: 0, failures: 48, mean: 1 })
  for (const [, t] of e.tests) {
    assert.equal(t.result, 'late')
    assert.ok(t.restedFor >= 0.1 && t.restedFor < 0.5)
  }
  const strict = run(cell, {
    ...initialRequest,
    reward: { kind: 'program', source: 'Nano', check: programs[2] },
  })
  assert.deepEqual(strict.training.selected, [null, 600])
  assert.equal(summarize(strict, 1).wins, 44)
})

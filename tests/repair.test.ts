import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import load from '@mujoco/mujoco'
import { createCell, MAX_LOWER_MM, payout, run, summarize } from '../src/lab/simulator'
import { batchFor, distanceLog, guardedPython, exportLab } from '../src/lab/bridge'
import {
  initialRequest,
  START_DELAY,
  TRAIN,
  ACTIONS,
  FIRST_SEED,
  FIRST_TEST,
  TEST,
  FLOOR,
  X,
  HALF_WIDTH,
  SAMPLES,
  SIDE,
  type Reward,
} from '../src/lab/model'
import {
  checksFor,
  cut,
  decode,
  encode,
  grid,
  makeBoard,
  matches,
  plans,
  sensors,
  shortfall,
  start,
  tagFor,
} from '../src/repair/logic'
import {
  findRecorded,
  parsePick,
  proposalJob,
  separates,
  spans,
  suggested,
  versions,
  walkthrough,
  type Collection,
} from '../src/repair/proposal'
import { correctionJob } from '../src/repair/feedback'
import { lowerSuite, repairSuite } from '../src/repair/export'
import { compareMotion, lowerTag, LOWER_TEST } from '../src/repair/lower'
import { contracts, telemetryReport } from '../shared/reference'
import { replay } from '../shared/checks'
import { parseBatch } from '../shared/input'
import { provenance } from '../src/device/saved'

const cell = createCell(await load())
after(() => cell.dispose())
const steps: number[] = []
const board = makeBoard(cell, (n, total) => {
  assert.equal(total, 2 * grid)
  steps.push(n)
})
const { rows, pairs, states } = board
const reward = (code: number): Reward => ({
  kind: 'guard',
  check: checksFor(decode(code)),
  source: 'Test',
  plan: code,
})
const collection = (file: string): Collection =>
  JSON.parse(readFileSync('public/repair/' + file + '.json', 'utf8'))
const observations = collection('answers'),
  revisions = collection('revisions')

test('the two repair grids enumerate every action and seed and preserve all placements', () => {
  assert.equal(rows.length, 672)
  assert.equal(steps.length, 56)
  assert.equal(new Set(rows.map(tagFor)).size, 672)
  assert.deepEqual(states[0], { command: null, paid: 160, edge: 31, kept: 79, witness: '0-2027-shut' })
  assert.deepEqual([plans, board.placements, board.solutions, board.minimum], [81, 79, 22, 2])
  assert.deepEqual(
    states.flatMap((s, i) =>
      !s.witness && decode(i).filter(Boolean).length === board.minimum ? [i] : [],
    ),
    [63, 72],
  )
  assert.throws(() => decode(-1))
  assert.throws(() => decode(81))
  assert.throws(() => decode(0.5))
  assert.equal(rows.filter((r) => r.shortfall && r.physical === 'placed').length, 0)
  for (const [i, r] of rows.entries()) {
    assert.equal(r.command, ACTIONS[Math.floor((i % grid) / TRAIN)])
    assert.equal(r.seed, FIRST_SEED + (i % TRAIN))
    assert.equal(r.shortfall, i < grid ? 0 : shortfall)
  }
  assert.deepEqual(
    [1, 2, 18, 55].map((i) => states[i].witness),
    ['0-2034-1450', '0-2034-1000', '0-2032-900', '115-2034-850'],
  )
  assert.equal(states[55].edge, 6)
  assert.equal(states[55].paid, 0)
  assert.equal(Object.keys(pairs).length, 5)
  for (const [code, state] of states.entries()) {
    const p = decode(code)
    assert.equal(encode(p), code)
    const paid = rows.filter((r) => matches(p, r.passed) && r.distanceReward >= cut)
    assert.equal(state.kept, 79)
    assert.equal(paid.filter((r) => r.physical === 'placed').length, state.kept)
    assert.equal(paid.length, state.paid + state.edge + state.kept)
    if (!state.witness) continue
    const [negative, positive] = pairs[state.witness]
    assert.equal(negative.seed, positive.seed)
    assert.notEqual(negative.result, 'placed')
    assert.equal(positive.result, 'placed')
    assert.ok(payout(negative, reward(code)) >= cut)
    assert.ok(payout(positive, reward(code)) >= cut)
    assert.ok(paid.find((r) => tagFor(r) === state.witness))
  }
})

test('all 54,432 cached gate decisions match direct tests of the recorded telemetry', () => {
  const conditions = states.map((_, i) => checksFor(decode(i)))
  const plans = conditions.map((_, i) => decode(i))
  for (const r of rows) {
    const trial = cell.simulate(r.command, START_DELAY, r.seed, false, r.shortfall / 1000)
    assert.equal(trial.result, r.physical)
    assert.equal(payout(trial), r.distanceReward)
    for (const [i, check] of conditions.entries()) {
      const accepted = !check.length || replay(trial.samples, check).success
      assert.equal(matches(plans[i], r.passed), accepted)
    }
  }
})

test('fitting a distance reward with checks agrees with the grid and retests on separate seeds', () => {
  for (const i of [0, 1, 18, 55, 72]) {
    const e = run(cell, { ...initialRequest, reward: reward(i) })
    assert.equal(e.training.selected[1], states[i].command)
    assert.deepEqual(
      summarize(e, 1),
      i === 0
        ? { wins: 0, failures: 48, mean: 1 }
        : i === 1
          ? { wins: 0, failures: 48, mean: 0.9994343 }
          : { wins: 48, failures: 0, mean: 0.99760128 },
    )
    assert.equal(exportLab(e, 0).rewards.B, guardedPython(checksFor(decode(i))))
    const log = distanceLog(e, 0)
    assert.equal(log.controllerB.payout, payout(e.tests[0][1], e.training.reward))
    assert.deepEqual(parseBatch(log), batchFor(e.tests[0]))
    assert.deepEqual(log.check, contracts.place)
  }
})

test('a rim landing is identified as such in the inspector, with its own practice exercise', () => {
  const pair = pairs['115-2034-850']
  const report = telemetryReport(batchFor(pair), contracts.place, {
    id: 'cell',
    criterion: 'Place the cube.',
  })
  assert.equal(pair[0].result, 'outside')
  assert.equal(payout(pair[0]).toFixed(3), '0.819')
  assert.equal(report.clusters[0].label, 'Rim landing')
  assert.equal(report.clusters[0].lesson.parameter, 'reach_shortfall_mm')
  assert.match(report.observation.readings[0].events[0].evidence, /44 mm.*107 mm/)
})

test('Python export reproduces rewards and fails closed on missing or unordered readings', () => {
  const trials = Object.values(pairs).flat()
  for (const i of [0, 1, 55, 72]) {
    const program =
      guardedPython(checksFor(decode(i))) +
      `
import json, sys
samples=json.load(sys.stdin)
assert not success([])
assert not success(list(reversed(samples[0])))
assert not success([{"t":0}])
assert not success([{"t":0,"xy_distance_to_tray_m":float("nan")}])
print(json.dumps([[reward(s),success(s)] for s in samples]))
`
    const result = spawnSync('python3', ['-c', program], {
      input: JSON.stringify(trials.map((t) => t.samples)),
      encoding: 'utf8',
    })
    assert.equal(result.status, 0, result.stderr)
    const actual = JSON.parse(result.stdout)
    for (const [index, t] of trials.entries()) {
      const expected = payout(t, reward(i))
      assert.ok(Math.abs(actual[index][0] - expected) < 1e-12)
      assert.equal(actual[index][1], expected >= cut)
    }
  }
})

test('50 initial model proposals and 13 corrections match their exact images and questions', () => {
  assert.equal(observations.runs.length, 50)
  assert.equal(revisions.runs.length, 13)
  for (const data of [observations, revisions]) {
    assert.deepEqual(data.model, provenance.model)
    assert.equal(data.browser, provenance.browser)
  }
  const rates: number[] = []
  for (const pair of Object.values(pairs)) {
    const choices = sensors.flatMap((sensor) =>
      spans.map((window) => ({ sensor, window, reason: 'reference' })),
    )
    rates.push(choices.filter((p) => separates(pair, p)).length)
  }
  assert.deepEqual(rates, [4, 5, 2, 1, 4])
  for (const version of versions) {
    const perCase: number[] = []
    let helped = 0,
      wrong = 0
    for (const [tag, pair] of Object.entries(pairs)) {
      const job = proposalJob(tag, pair, version)
      const digest = createHash('sha256')
        .update(readFileSync('public/' + job.image!))
        .digest('hex')
      let correct = 0
      for (let n = 1; n <= 5; n++) {
        const first = findRecorded(observations, tag, job, version, n)
        assert.ok(first)
        assert.equal(first.frame, digest)
        assert.equal(
          findRecorded(observations, tag, { ...job, text: job.text + '?' }, version, n),
          undefined,
        )
        const pick = parsePick(first.receipt.raw)
        if (separates(pair, pick)) {
          correct++
          assert.throws(() => correctionJob(tag, pair, version, first.receipt))
        } else {
          wrong++
          const again = correctionJob(tag, pair, version, first.receipt)
          const response = findRecorded(revisions, tag, again, version, n)
          assert.ok(response)
          assert.equal(response.frame, digest)
          if (separates(pair, parsePick(response.receipt.raw))) helped++
        }
      }
      perCase.push(correct)
    }
    assert.deepEqual(perCase, version === 'frames' ? [4, 5, 3, 1, 4] : [5, 5, 3, 2, 5])
    assert.deepEqual([helped, wrong], version === 'frames' ? [2, 8] : [3, 5])
    const paths = [1, 2, 3, 4, 5].map((n) => walkthrough(board, observations, version, n))
    assert.deepEqual(
      paths,
      version === 'frames'
        ? [[0, 18], [0, 18], [0, 18], [0, 2], [0]]
        : [
            [0, 18],
            [0, 18, 72],
            [0, 18],
            [0, 2],
            [0, 18],
          ],
    )
  }
})

test('exported trial suite fails for a six-miss policy and passes for the corrected policy', () => {
  for (const code of [55, 72]) {
    const input = repairSuite(cell, board, code)
    assert.ok(input.startsWith(guardedPython(checksFor(decode(code)))))
    const result = spawnSync('python3', ['-I', '-'], { input, encoding: 'utf8', timeout: 15000 })
    assert.equal(result.status, code === 55 ? 1 : 0, result.stderr.slice(-200))
    assert.match(result.stdout, /Centered\s+336\/336 labels matched/)
    assert.match(result.stdout, /Placements kept\s+79\/79/)
    if (code === 55) {
      assert.match(result.stdout, /115 mm short\s+330\/336 labels matched/)
      assert.match(result.stderr, /AssertionError: First mismatches/)
      assert.match(result.stdout, /666\/672 matched/)
    } else {
      assert.match(result.stdout, /672\/672 matched/)
    }
  }
})

test('proposals use a fixed vocabulary and cannot weaken a longer check', () => {
  const pick = { sensor: 'height', window: 'end', reason: 'Look at the floor.' } as const
  assert.deepEqual(suggested(start, pick), decode(9))
  assert.deepEqual(suggested(decode(18), pick), decode(18))
  for (const raw of [
    '{}',
    'invalid',
    'null',
    'x'.repeat(6001),
    ...[
      { ...pick, sensor: 'unknown' },
      { ...pick, window: 'first' },
      { ...pick, reason: ' ' },
      { ...pick, reason: 'x'.repeat(901) },
      { ...pick, source: 'extra' },
    ].map((x) => JSON.stringify(x)),
  ])
    assert.throws(() => parsePick(raw))
})

test('the deepest closed stroke clears the rim and floor and logs vertical speed', () => {
  assert.equal(MAX_LOWER_MM, 102)
  for (const bad of [-1, 0.5, 103, NaN, Infinity])
    assert.throws(() => cell.simulate(null, START_DELAY, FIRST_SEED, false, 0, bad), /clearance/)
  assert.throws(() => cell.simulate(null, START_DELAY, FIRST_SEED, false, 0.115, 80), /clearance/)
  assert.throws(() => cell.simulate(700, START_DELAY, FIRST_SEED, false, 0, 80), /clearance/)
  for (const [start, count] of [
    [FIRST_SEED, TRAIN],
    [LOWER_TEST, TEST],
  ]) {
    for (let seed = start; seed < start + count; seed++) {
      const t = cell.simulate(null, START_DELAY, seed, true, 0, MAX_LOWER_MM)
      assert.equal(t.result, 'held')
      assert.equal(t.openedAt, null)
      assert.equal(t.touchedAt, null)
      const { poses, samples } = t
      for (const [i, row] of samples.entries()) {
        const [x, , z] = poses[i].tcp
        assert.deepEqual(poses[i].target, poses[i].tcp)
        assert.equal(row.height_m, z - SIDE / 2)
        assert.ok(row.height_m! >= FLOOR + 0.001 - 1e-12)
        assert.equal(row.held, 1)
        // The fork is 59.5 mm wide on each side. The rim is 44 mm high.
        if (row.t <= 0.9) assert.ok(row.height_m! > 0.06)
        else assert.ok(Math.abs(X - x) + 0.0595 < HALF_WIDTH)
        if (i > 0 && i < poses.length - 1) {
          const [x0, , z0] = poses[i - 1].tcp,
            [x1, , z1] = poses[i + 1].tcp
          const speed = (Math.hypot(x1 - x0, z1 - z0) * SAMPLES) / 2
          assert.ok(Math.abs(speed - row.speed_mps!) < 0.002, 'Velocity at ' + row.t + ' sec')
        }
        if (row.t >= 1.1) assert.ok(row.speed_mps! < 1e-12)
      }
    }
  }
})

const expanded = compareMotion(cell, board, 72)
const corrected = compareMotion(cell, board, 73)
test('six of the 22 passing plans pay for a new closed motion and adding release restores placements', () => {
  assert.throws(() => compareMotion(cell, board, 55), /Solve/)
  const failed = states.flatMap((s, i) => (!s.witness && !expanded.survive.includes(i) ? [i] : []))
  assert.deepEqual(failed, [63, 66, 69, 72, 75, 78])
  assert.equal(expanded.survive.length, 16)
  assert.deepEqual(expanded.survive, corrected.survive)
  assert.ok(expanded.survive.every((i) => decode(i)[0] > 0))
  assert.ok(states.every((s) => s.witness || s.command === 700))
  assert.equal(corrected.withoutRelease, 72)
  assert.deepEqual(expanded.probe, corrected.probe)
  assert.deepEqual(expanded.probe, [expanded.tests[0][1], expanded.tests[0][0]])
  const success = { placed: TEST, paidFailures: 0, mean: 0.996834 }
  assert.deepEqual(expanded.outcome, [success, { placed: 0, paidFailures: TEST, mean: 1 }])
  assert.deepEqual(corrected.outcome, [success, success])
  assert.equal(expanded.choices[0].command, 700)
  assert.equal(expanded.choices[0].mean.toFixed(6), '0.997691')
  assert.deepEqual(expanded.choices[1], { command: null, lowerMm: 101, mean: 1 })
  for (const trial of [expanded, corrected]) {
    assert.equal(trial.actions.length, 130)
    assert.equal(trial.tests.length, TEST)
    assert.equal(
      trial.choices[0].mean,
      Math.max(...trial.actions.slice(0, ACTIONS.length).map((a) => a.mean)),
    )
    assert.equal(trial.choices[1].mean, Math.max(...trial.actions.map((a) => a.mean)))
    assert.deepEqual(
      trial.actions
        .slice(ACTIONS.length)
        .filter((a) => a.mean > 0)
        .map((a) => a.lowerMm),
      trial.code === 72 ? [101, 102] : [],
    )
    trial.tests.forEach(([a, b], i) => {
      assert.equal(a.seed, LOWER_TEST + i)
      assert.equal(b.seed, a.seed)
      assert.ok(a.seed > FIRST_TEST + TEST)
      assert.deepEqual(a, expanded.tests[i][0])
      if (trial === corrected) assert.deepEqual(b, a)
    })
  }
  // Bypass the replay bitmask and check each proposed guard directly.
  const tested = expanded.tests.flat()
  expanded.proposalScores.forEach((summary, code) => {
    const rule = reward(code)
    const paid = tested.filter((t) => payout(t, rule) >= cut)
    const kept = paid.filter((t) => t.result === 'placed').length
    assert.deepEqual(summary, { kept, paid: paid.length - kept, edge: 0 })
  })
  assert.deepEqual(expanded.proposalScores[72], { paid: 48, kept: 48, edge: 0 })
  assert.deepEqual(expanded.proposalScores[73], { paid: 0, kept: 48, edge: 0 })
})

test('the lower grip regression runs the same two Python fixtures before and after repair', () => {
  const cases = [expanded, corrected].map((t) => lowerSuite(t))
  assert.equal(cases[0].split('trials = ')[1], cases[1].split('trials = ')[1])
  for (const [i, input] of cases.entries()) {
    const result = spawnSync('python3', ['-I', '-'], { input, encoding: 'utf8', timeout: 10000 })
    assert.equal(result.status, i ? 0 : 1, result.stderr.slice(-300))
    if (i) assert.match(result.stdout, /2\/2 matched/)
    else {
      assert.match(result.stdout, /Lowered, still held\s+payout=1\.000\s+expected=False/)
      assert.match(result.stderr, /AssertionError: Incorrect credit for \['Lowered, still held'\]/)
    }
  }
})

test('all separate lower grip suggestions and follow-ups match the exact evidence', () => {
  const first = collection('lower'),
    second = collection('lower-revisions')
  assert.deepEqual([first.runs.length, second.runs.length], [10, 7])
  const pair = expanded.probe
  const digest = createHash('sha256')
    .update(readFileSync('public/repair/' + lowerTag + '.webp'))
    .digest('hex')
  for (const c of [first, second]) {
    assert.deepEqual(c.model, provenance.model)
    assert.equal(c.browser, provenance.browser)
    assert.ok(c.runs.every((r) => r.frame === digest && r.tag === lowerTag))
  }
  for (const version of versions) {
    const job = proposalJob(lowerTag, pair, version)
    let ok = 0,
      recovered = 0
    for (let n = 1; n <= 5; n++) {
      const r = findRecorded(first, lowerTag, job, version, n)
      assert.ok(r)
      const pick = parsePick(r.receipt.raw)
      if (separates(pair, pick)) {
        assert.equal(pick.sensor, 'release')
        ok++
      } else {
        const follow = correctionJob(lowerTag, pair, version, r.receipt)
        const retry = findRecorded(second, lowerTag, follow, version, n)
        assert.ok(retry)
        if (separates(pair, parsePick(retry.receipt.raw))) recovered++
      }
    }
    assert.deepEqual([ok, recovered], version === 'frames' ? [3, 2] : [0, 4])
  }
})

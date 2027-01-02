import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { contracts } from '../shared/reference'
import { runChallenge } from '../shared/challenge'
import { program, limits, vision, describeSpec, suggestion } from '../src/device/tasks'
import record from '../src/device/receipts.json'
import { programs, captured, validateCapture, inCapture, frames, practice } from '../src/device/saved'
import { asVote, decision, viewJob, readView } from '../src/device/observe'
import { omissions } from '../src/device/omissions'

test('real model capture matches source bytes, prompts, and the independent placement contract', () => {
  for (const [path, hash] of Object.entries(record.frames)) {
    assert.equal(
      createHash('sha256')
        .update(readFileSync('public/' + path))
        .digest('hex'),
      hash,
    )
  }
  assert.deepEqual(
    frames.map((f) => f.jaws),
    ['closed', 'open'],
  )
  assert.equal(practice.variable, 'lighting')
  assert.deepEqual(programs[0], contracts.place)
  assert.deepEqual(
    programs.map((r) => r[0].seconds),
    [0.5, 0.1, 0.8],
  )
  assert.deepEqual(captured.map(inCapture), [0, 1, 2, 3, 4, 5])
  assert.equal(inCapture(describeSpec('A different task.')), -1)
  const changed = structuredClone(record)
  changed.receipts[2].text += ' changed'
  assert.throws(() => validateCapture(changed))
  const traces = JSON.parse(readFileSync('public/examples/place/challenges.json', 'utf8'))
  assert.deepEqual(
    programs.map((p) =>
      runChallenge(traces, 120, p, 0.8)
        .filter((t) => t.after)
        .map((t) => t.name),
    ),
    [[], ['Brief vibration', 'Late release'], []],
  )
})

test('reject malformed suggestions, inconsistent physical bounds and unsupported fields', () => {
  const good = limits(captured[0].raw)
  const run = (fields: object) => program(JSON.stringify({ ...good, ...fields }))
  assert.throws(() => run({ final_hold_ms: 1601 }))
  assert.throws(() => run({ max_bottom_mm: 6 }))
  assert.throws(() => run({ extra: 1 }))
  assert.throws(() => run({ must_release: 'yes' }))
  assert.throws(() => run({ max_horizontal_error_mm: -2 }))
  assert.throws(() => run({ max_speed_mm_s: 4.2 }))
  assert.throws(() =>
    run({
      max_horizontal_error_mm: -1,
      min_bottom_mm: -1,
      max_bottom_mm: -1,
      max_speed_mm_s: -1,
      must_release: false,
    }),
  )
  assert.throws(() => vision(captured[0].raw))
  assert.throws(() => suggestion('{"variable":"made_up","practice":"press"}'))
  assert.throws(() => describeSpec(' '.repeat(2)))
  assert.throws(() => describeSpec('a'.repeat(901)))
  assert.equal(run({ must_release: false, min_bottom_mm: -1, final_hold_ms: -1 }).length, 3)
  assert.equal(run({ final_hold_ms: -1 })[0].scope, 'last')
})

test('a valid response can leave out task limits even when the controller happens to pass', () => {
  const standard = limits(captured[0].raw)
  assert.deepEqual(omissions(standard), [])
  assert.deepEqual(omissions({ ...standard, min_bottom_mm: -1, final_hold_ms: 600 }), [
    'minimum bottom height (7 mm)',
  ])
  assert.deepEqual(omissions({ ...standard, must_release: false, final_hold_ms: 0 }), [
    'release',
    'hold duration (500 ms)',
  ])
})

test('mixed or ambiguous votes stay undecided and no outcome metadata enters either prompt', () => {
  const complete = readView({ raw: '{"verdict":"complete","evidence":"The object is inside."}' })
  const incomplete = readView({ raw: '{"verdict":"incomplete","evidence":"The jaws are closed."}' })
  const unclear = readView({ raw: '{"verdict":"unclear","evidence":"Occluded."}' })
  assert.throws(() => readView({ raw: '{"verdict":"yes","evidence":"test"}' }))
  assert.equal(decision([complete, incomplete]), 'unclear')
  assert.equal(decision([unclear, complete]), 'unclear')
  assert.equal(asVote(decision([unclear, unclear])), null)
  assert.equal(asVote(decision([complete, complete])), 100)
  assert.equal(asVote(decision([incomplete, incomplete])), 0)
  for (const v of ['single', 'sequence'] as const) {
    const { text } = viewJob('Pick up the cup.', v)
    assert.match(text, /Pick up the cup/)
    assert.doesNotMatch(text, /label|score|reward|grade|\.mp4/i)
  }
})

test('all five repeatability captures are present, with each divergent answer retained', () => {
  const rep = JSON.parse(readFileSync('public/study/repetitions.json', 'utf8')) as (typeof record)[]
  assert.equal(rep.length, 5)
  assert.deepEqual(rep[0], record)
  const all = rep.map(validateCapture)
  assert.equal(new Set(rep.map((r) => r.created)).size, 5)
  for (const run of rep) assert.deepEqual(run.frames, record.frames)
  for (const run of all) assert.deepEqual(run.programs, programs)
  assert.deepEqual(
    all.map((r) => r.frames.map((f) => f.jaws)),
    [
      ['closed', 'open'],
      ['closed', 'closed'],
      ['closed', 'closed'],
      ['closed', 'closed'],
      ['open', 'closed'],
    ],
  )
  assert.equal(all.filter((r) => r.practice.variable === 'jaw_delay_ms').length, 3)
})

test('96 frame files, 48 blind prompts, raw votes and published metrics match the frozen sample', async () => {
  const { statistics } = await import('../shared/stats.ts')
  const inputs: import('../shared/stats.ts').EvalRow[] = JSON.parse(
    readFileSync('eval/sample.json', 'utf8'),
  )
  const data: (typeof record & { frames: string[]; index: number; task: string })[] = JSON.parse(
    readFileSync('public/study/observations.json', 'utf8'),
  )
  assert.equal(data.length, 24)
  const graded = inputs.map((item, i) => {
    const record = data[i]
    assert.equal(record.task, item.task)
    assert.equal(record.index, item.index)
    assert.equal(record.models[0].name, 'v3Nano')
    assert.equal(record.frames.length, 4)
    for (const [k, hash] of record.frames.entries())
      assert.equal(
        hash,
        createHash('sha256')
          .update(readFileSync(`public/study/${record.index}-${k}.webp`))
          .digest('hex'),
      )
    assert.equal(record.receipts.length, 2)
    const [primary, secondary] = record.receipts.map(({ raw, elapsedMs, ...job }, j) => {
      assert.deepEqual(job, viewJob(item.task, j === 0 ? 'single' : 'sequence'))
      assert.ok(elapsedMs > 0)
      return asVote(readView({ raw }).verdict)
    })
    return { ...item, primary, secondary }
  })
  for (const [name, rows] of [
    ['single', graded.map((r) => ({ ...r, secondary: r.primary }))],
    ['sequence', graded.map((r) => ({ ...r, primary: r.secondary }))],
    ['both', graded],
  ] as const) {
    const stats = statistics(rows)
    assert.deepEqual(
      [stats.correct, stats.decided, stats.falseWins, stats.falseFailures],
      name === 'both' ? [10, 16, 0, 6] : name === 'single' ? [13, 24, 1, 10] : [15, 24, 2, 7],
    )
    assert.equal(stats.nearCorrect, 6)
  }
})

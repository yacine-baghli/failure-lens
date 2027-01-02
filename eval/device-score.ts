import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
import { asVote, viewJob, views, readView } from '../src/device/observe.ts'
import { statistics, type EvalRow } from '../shared/stats.ts'
import type { Receipt } from '../src/device/tasks'
import type { Label } from './run.ts'

const source = process.env.DEVICE_DIR || '.work/eval-nano'
const hash = (data: Buffer) => createHash('sha256').update(data).digest('hex')
const sample: Label[] = JSON.parse(readFileSync('eval/sample.json', 'utf8'))
const data: EvalRow[] = []
const store = new Map<string, Buffer>()
const out = 'public/study'
const observations = sample.map((label) => {
  const { index, task } = label
  const run = JSON.parse(readFileSync(`${source}/${index}.json`, 'utf8'))
  assert.equal(index, run.index)
  assert.equal(task, run.task)
  assert.equal(hash(readFileSync(`.work/eval/${index}.mp4`)), run.video)
  assert.equal(run.frames.length, 4)
  assert.equal(run.receipts.length, 2)
  assert.deepEqual(
    run.models.map((m: { name: string }) => m.name),
    ['v3Nano'],
  )
  for (const [i, expected] of run.frames.entries()) {
    const fp = `${index}-${i}.webp`
    const bytes = readFileSync(source + '/' + fp)
    assert.equal(hash(bytes), expected)
    store.set(fp, bytes)
  }
  const [primary, secondary] = run.receipts.map((r: Receipt, i: number) => {
    const { raw, elapsedMs, ...job } = r
    assert.deepEqual(job, viewJob(task, views[i]))
    assert.ok(elapsedMs > 0)
    try {
      return asVote(readView({ raw }).verdict)
    } catch {
      return null
    }
  })
  data.push({ ...label, primary, secondary })
  return run
})
assert.equal(new Set(observations.map((o) => o.code)).size, 1)
assert.equal(new Set(observations.map((o) => o.browser)).size, 1)
for (const method of ['single', 'sequence', 'both']) {
  const { rows: _, ...stats } = statistics(
    data.map((row) => ({
      ...row,
      primary: method === 'sequence' ? row.secondary : row.primary,
      secondary: method === 'single' ? row.primary : row.secondary,
    })),
  )
  console.log(method, stats)
}
if (process.argv.includes('--publish')) {
  mkdirSync(out, { recursive: true })
  for (const [fp, bytes] of store) writeFileSync(out + '/' + fp, bytes)
  writeFileSync(out + '/observations.json', JSON.stringify(observations, null, 2) + '\n')
}

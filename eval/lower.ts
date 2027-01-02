/** An exploratory follow-up after the frozen comparison. A different action
 * can defeat the shortest repair. Keep all ten new requests separate. */
import load from '@mujoco/mujoco'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { createCell } from '../src/lab/simulator'
import { makeBoard } from '../src/repair/logic'
import { compareMotion, lowerTag } from '../src/repair/lower'
import {
  versions,
  parsePick,
  separates,
  proposalJob,
  sameQuestion,
  type Collection,
  type Run,
} from '../src/repair/proposal'

const folder = '.work/repair'
mkdirSync(folder, { recursive: true })
const cell = createCell(await load())
const b = makeBoard(cell)
const initial = compareMotion(cell, b, 72)
const revised = compareMotion(cell, b, 73)
cell.dispose()
const pair = initial.probe
assert.deepEqual(pair, revised.probe)
assert.deepEqual(pair, [initial.tests[0][1], initial.tests[0][0]])
console.log('Short fix', initial.choices, initial.outcome)
console.log('With release', revised.choices, revised.outcome)
console.log('Surviving plans', initial.survive)
const tag = lowerTag
writeFileSync(folder + '/lower.json', JSON.stringify({ pairs: { [tag]: pair } }))
const requests = []
for (let repetition = 1; repetition <= 5; repetition++) {
  for (const version of repetition % 2 ? versions : [...versions].reverse())
    requests.push({ tag, version, repetition, job: proposalJob(tag, pair, version) })
}
writeFileSync(folder + '/lower-requests.json', JSON.stringify(requests))
if (process.argv.includes('--publish')) {
  const root = process.env.REPAIR_DIR || folder + '/session'
  const metadata = new Set<string>()
  const runs: Run[] = requests.map(({ tag, version, repetition, job }) => {
    const { api, models, browser, code, ...raw } = JSON.parse(
      readFileSync(root + '/' + [tag, repetition, version].join('.') + '.json', 'utf8'),
    )
    assert.equal(api, 'Chrome Prompt API')
    assert.equal(models.length, 1)
    assert.equal(models[0].name, 'v3Nano')
    assert.ok(raw.receipt.elapsedMs > 0)
    metadata.add(JSON.stringify({ clientHash: code, browser, model: models[0] }))
    assert.deepEqual([raw.tag, raw.repetition, raw.version], [tag, repetition, version])
    assert.ok(sameQuestion(job, raw.receipt))
    assert.equal(
      raw.frame,
      createHash('sha256')
        .update(readFileSync('public/' + job.image))
        .digest('hex'),
    )
    return raw
  })
  assert.equal(metadata.size, 1)
  assert.equal(new Set(runs.map((r) => r.created)).size, runs.length)
  const capture: Collection & { clientHash: string } = { ...JSON.parse([...metadata][0]), runs }
  for (const version of versions) {
    const scores = runs
      .filter((r) => r.version === version)
      .map((r) => {
        try {
          return Number(separates(pair, parsePick(r.receipt.raw)))
        } catch {
          return 0
        }
      })
    console.log(version, scores.join(''))
  }
  writeFileSync('public/repair/lower.json', JSON.stringify(capture, null, 2) + '\n')
}

import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import load from '@mujoco/mujoco'
import { createCell } from '../src/lab/simulator'
import { makeBoard, sensors } from '../src/repair/logic'
import {
  parsePick,
  proposalJob,
  sameQuestion,
  separates,
  spans,
  versions,
  walkthrough,
  type Run,
  type Collection,
} from '../src/repair/proposal'
const root = process.env.REPAIR_DIR || '.work/repair/session'
const cell = createCell(await load())
const board = makeBoard(cell)
cell.dispose()
const { pairs, states } = board
const runs: Run[] = []
const codes = new Set<string>(),
  models = new Set<string>(),
  browsers = new Set<string>()
for (let repetition = 1; repetition <= 5; repetition++) {
  for (const [tag, pair] of Object.entries(pairs))
    for (const version of versions) {
      const {
        api,
        models: loaded,
        browser,
        code,
        ...run
      } = JSON.parse(readFileSync(root + '/' + [tag, repetition, version].join('.') + '.json', 'utf8'))
      assert.equal(api, 'Chrome Prompt API')
      assert.equal(loaded.length, 1)
      assert.equal(loaded[0].name, 'v3Nano')
      codes.add(code)
      models.add(JSON.stringify(loaded[0]))
      browsers.add(browser)
      assert.deepEqual([run.tag, run.version, run.repetition], [tag, version, repetition])
      const job = proposalJob(tag, pair, version)
      assert.ok(sameQuestion(job, run.receipt))
      assert.equal(
        run.frame,
        createHash('sha256')
          .update(readFileSync('public/' + job.image!))
          .digest('hex'),
      )
      assert.ok(run.receipt.elapsedMs > 0)
      runs.push(run)
    }
}
assert.equal(codes.size, 1)
assert.equal(browsers.size, 1)
assert.equal(models.size, 1)
assert.equal(new Set(runs.map((r) => r.created)).size, runs.length)
const data: Collection & { clientHash: string } = {
  clientHash: [...codes][0],
  browser: [...browsers][0],
  model: JSON.parse([...models][0]),
  runs,
}
for (const [tag, pair] of Object.entries(pairs)) {
  const count = sensors
    .flatMap((sensor) => spans.map((window) => separates(pair, { sensor, window, reason: '' })))
    .filter(Boolean).length
  console.log(tag, 'random', count + '/8')
}
for (const version of versions) {
  let total = 0
  for (const [tag, pair] of Object.entries(pairs)) {
    const shots = runs.filter((r) => r.tag === tag && r.version === version)
    const observed = shots.map((r) => {
      try {
        return Number(separates(pair, parsePick(r.receipt.raw)))
      } catch {
        return 0
      }
    })
    total += observed.reduce<number>((a, b) => a + b, 0)
    console.log(version, tag, observed.join(''))
  }
  console.log('Separated', total, '/', runs.length / 2)
  for (let r = 1; r <= 5; r++) {
    const path = walkthrough(board, data, version, r)
    console.log(
      version,
      r,
      path,
      path.map((id) => states[id].paid + states[id].edge),
    )
  }
}
if (process.argv.includes('--publish'))
  writeFileSync('public/repair/answers.json', JSON.stringify(data, null, 2) + '\n')

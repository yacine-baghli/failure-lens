/** Optional exploratory follow-up. Keep the originally scored runs intact. */
import { readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { makeBoard } from '../src/repair/logic'
import {
  parsePick,
  proposalJob,
  sameQuestion,
  separates,
  versions,
  type Collection,
  type Run,
} from '../src/repair/proposal'
import { correctionJob } from '../src/repair/feedback'
import { createCell } from '../src/lab/simulator'
import load from '@mujoco/mujoco'

const root = process.env.REPAIR_DIR || '.work/repair/session'
const cell = createCell(await load())
const { pairs } = makeBoard(cell)
cell.dispose()
const initial: Collection & { clientHash: string } = JSON.parse(
  readFileSync('public/repair/answers.json', 'utf8'),
)
const jobs = initial.runs.flatMap((r) => {
  const { tag, version, repetition, receipt } = r
  const pair = pairs[tag]
  assert.ok(sameQuestion(proposalJob(tag, pair, version), receipt))
  const pick = parsePick(receipt.raw)
  if (separates(pair, pick)) return []
  return [{ tag, version, repetition, job: correctionJob(tag, pair, version, receipt) }]
})
console.log('Rejections to revisit:', jobs.length)
writeFileSync('.work/repair/revisions.json', JSON.stringify(jobs))
if (process.argv.includes('--publish')) {
  const revised: Run[] = []
  for (const { tag, version, repetition, job } of jobs) {
    const { api, models, browser, code, ...r } = JSON.parse(
      readFileSync(root + '/feedback/' + [tag, repetition, version].join('.') + '.json', 'utf8'),
    )
    assert.equal(api, 'Chrome Prompt API')
    assert.equal(browser, initial.browser)
    assert.deepEqual(models, [initial.model])
    assert.equal(code, initial.clientHash)
    assert.deepEqual([r.tag, r.version, r.repetition], [tag, version, repetition])
    assert.ok(sameQuestion(job, r.receipt))
    assert.equal(
      r.frame,
      createHash('sha256')
        .update(readFileSync('public/' + job.image!))
        .digest('hex'),
    )
    revised.push(r)
  }
  for (const version of versions) {
    const group = revised.filter((r) => r.version === version)
    console.log(
      version,
      'now separates',
      group.filter((r) => separates(pairs[r.tag], parsePick(r.receipt.raw))).length,
      'of',
      group.length,
    )
  }
  writeFileSync(
    'public/repair/revisions.json',
    JSON.stringify({ ...initial, runs: revised }, null, 2) + '\n',
  )
}

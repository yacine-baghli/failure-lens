/** Reproduce the small exhaustive reward search and provide matched poses for Blender. */
import load from '@mujoco/mujoco'
import { mkdirSync, writeFileSync } from 'node:fs'
import { createCell } from '../src/lab/simulator'
import { decode, makeBoard } from '../src/repair/logic'
import { proposalJob, versions } from '../src/repair/proposal'
const cell = createCell(await load())
const board = makeBoard(cell)
cell.dispose()
const { states, pairs, placements, minimum, solutions } = board
console.log({ initial: states[0], placements, minimum, solutions })
for (const [id, pair] of Object.entries(pairs)) {
  const n = states.filter((s) => s.witness === id).length
  console.log(
    id,
    pair.map((t) => [t.result, t.command]),
    n,
    'plans',
  )
}
for (const [i, r] of states.entries())
  if (!r.witness && decode(i).filter(Boolean).length === minimum) console.log('Shortest:', decode(i), r)
mkdirSync('.work/repair', { recursive: true })
writeFileSync('.work/repair/board.json', JSON.stringify(board))
const tasks = []
for (let repetition = 1; repetition <= 5; repetition++) {
  for (const [i, [tag, pair]] of Object.entries(pairs).entries()) {
    const order = (i + repetition) % 2 ? versions : [...versions].reverse()
    for (const version of order)
      tasks.push({ repetition, tag, version, job: proposalJob(tag, pair, version) })
  }
}
writeFileSync('.work/repair/requests.json', JSON.stringify(tasks))

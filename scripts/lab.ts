/** Reproduce the four interventions in the film. No network or browser required. */
import load from '@mujoco/mujoco'
import { mkdirSync, writeFileSync } from 'node:fs'
import {
  initialRequest,
  ENGINE,
  FIRST_SEED,
  FIRST_TEST,
  STRESS_DELAY,
  TEST,
  TRAIN,
  type Experiment,
} from '../src/lab/model'
import { createCell, mjcf, run, summarize } from '../src/lab/simulator'

const mj = await load()
const cell = createCell(mj)
const dir = '.work/lab'
mkdirSync(dir, { recursive: true })
writeFileSync(dir + '/cell.xml', mjcf)
const fixed = run(cell, initialRequest)
const release = run(cell, { ...initialRequest, reward: { kind: 'release' } })
const delay = run(cell, { ...initialRequest, delay: STRESS_DELAY, training: fixed.training })
const retrain = run(cell, {
  ...initialRequest,
  delay: STRESS_DELAY,
  seed: FIRST_SEED + TRAIN,
  testSeed: FIRST_TEST + TEST,
})
function capture(name: string, experiment: Experiment) {
  const { training, delay, testSeed, tests } = experiment
  const results = [summarize(experiment, 0), summarize(experiment, 1)]
  const record = {
    engine: ENGINE,
    training,
    delay,
    testSeed,
    results,
    heldOut: tests.map((pair) =>
      pair.map((t) => ({
        seed: t.seed,
        result: t.result,
        openedAt: t.openedAt,
        touchedAt: t.touchedAt,
        restedFor: t.restedFor,
      })),
    ),
  }
  console.log(name, training.selected, results, tests[0][1].restedFor)
  writeFileSync(`${dir}/${name}.json`, JSON.stringify({ ...record, pair: tests[0] }))
  return { name, ...record }
}
const records = [
  capture('baseline', fixed),
  capture('open', release),
  capture('lag', delay),
  capture('retrain', retrain),
]
writeFileSync(dir + '/results.json', JSON.stringify(records, null, 2) + '\n')
cell.dispose()

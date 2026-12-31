import { readFileSync, writeFileSync } from 'node:fs'
import { statistics } from '../shared/stats.js'
import type { Prediction, Label } from './run.js'

const data: Label[] = JSON.parse(readFileSync('eval/sample.json', 'utf8'))
const helm = JSON.parse(readFileSync('eval/helm.json', 'utf8'))
const external = process.argv.includes('--helm')
const dirs = process.env.EVAL_DIR || '.work/predictions'
let model = ''
const list = data.map((d) => {
  if (external) {
    const pair = helm.scores[d.index]
    const [primary, secondary] = pair.map((x: number | null) => (x === null ? null : x === 5 ? 100 : 0))
    return { ...d, primary, secondary, grades: pair }
  }
  const result: Prediction = JSON.parse(readFileSync(dirs + '/' + d.index + '.json', 'utf8'))
  if (!result.observation || !result.review || result.index !== d.index)
    throw Error('Incomplete response for ' + d.index)
  if (model && model !== result.model) throw Error('Different models in one evaluation run')
  model = result.model
  return {
    ...d,
    primary: result.observation.readings[0].probability,
    secondary: result.review.probability,
  }
})
const { rows, ...stats } = statistics(list)
console.log(stats)
writeFileSync(
  'public/evaluation.json',
  JSON.stringify(
    { source: external ? 'helm' : 'live', models: external ? helm.models : [model], data: list },
    null,
    2,
  ) + '\n',
)

// Read one anonymous clip per trial. Grade and path are deliberately not part of Inputs.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs'
import { setTimeout as delay } from 'node:timers/promises'
import { Judge, MODEL, VERSION, safeError } from '../server/gemini.js'
import { observe, review } from '../server/observe.js'
import type { Inputs, Observation, Review } from '../shared/types.js'

export interface Label {
  index: number
  duration: number
  task: string
  grade: number
  file: string
}
export interface Prediction {
  index: number
  model: string
  version: string
  date: string
  observation?: Observation
  review?: Review
}
const sample: Label[] = JSON.parse(readFileSync('eval/sample.json', 'utf8'))
const where = process.env.EVAL_DIR || '.work/predictions'
mkdirSync(where, { recursive: true })
const n = Number(process.env.LIMIT ?? sample.length)
const spacing = Number(process.env.SPACING_MS ?? 7500)
for (const { index, duration, task } of sample.slice(0, n)) {
  const path = `${where}/${index}.json`
  const result: Prediction = existsSync(path)
    ? JSON.parse(readFileSync(path, 'utf8'))
    : { index, model: MODEL, version: VERSION, date: new Date().toISOString() }
  if (result.model !== MODEL || result.version !== VERSION)
    throw new Error('Choose a fresh EVAL_DIR for this version')
  const inputs: Inputs = {
    batch: {
      task,
      episodes: [{ name: 'rollout', duration, samples: [] }],
      signals: {},
      threshold: 0.8,
    },
    media: [
      { mimeType: 'video/mp4', data: readFileSync(`.work/eval/${index}.mp4`).toString('base64') },
    ],
  }
  for (const step of ['observation', 'review'] as const) {
    if (result[step]) continue
    let attempt = 0
    for (;;) {
      const judge = new Judge()
      try {
        if (step === 'observation') result.observation = await observe(judge, inputs)
        else result.review = (await review(judge, inputs))[0]
        writeFileSync(path, JSON.stringify(result, null, 2) + '\n')
        console.log(index, step, judge.usage)
        break
      } catch (e) {
        const err = safeError(e)
        console.error(index, step, err.code, err.message)
        if (process.env.DIAGNOSE)
          console.error(
            String((e as Error).message)
              .replaceAll(process.env.GEMINI_API_KEY || 'xxxxxxxxx', '[redacted]')
              .slice(0, 700),
          )
        if (++attempt > 2 || ![429, 502, 503, 504].includes(err.code) || process.env.DIAGNOSE)
          process.exit(1)
        await delay(err.code === 429 ? 65000 : 5000)
      }
    }
    await delay(spacing)
  }
}

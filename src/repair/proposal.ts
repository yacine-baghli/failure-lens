import type { Job, Receipt } from '../device/tasks'
import { replay } from '../../shared/checks'
import type { Pair, Trial } from '../lab/model'
import { checksFor, encode, modify, sensors, start, type Board, type Plan, type Sensor } from './logic'

export const versions = ['frames', 'measured'] as const
export type Version = (typeof versions)[number]
export const spans = ['end', 'last_500_ms'] as const
export type PickTest = { sensor: Sensor; window: (typeof spans)[number]; reason: string }
export const modelSchema = {
  type: 'object',
  properties: {
    sensor: { type: 'string', enum: [...sensors] },
    window: { type: 'string', enum: [...spans] },
    reason: { type: 'string' },
  },
  required: ['sensor', 'window', 'reason'],
  additionalProperties: false,
}

function summary(side: string, t: Trial) {
  const rows = t.samples.filter((v) => v.t >= 1.1)
  const label = (k: string, unit: number) => {
    const values = rows.map((r) => r[k]! * unit)
    const fmt = (v: number) => +v.toFixed(2)
    return (
      'end ' +
      fmt(values.at(-1)!) +
      ', min ' +
      fmt(Math.min(...values)) +
      ', max ' +
      fmt(Math.max(...values))
    )
  }
  return [
    side,
    'release (1=held, 0=free): ' + label('held', 1),
    'position (horizontal error in mm): ' + label('offset_m', 1000),
    'height (bottom in mm): ' + label('height_m', 1000),
    'speed (mm/s): ' + label('speed_mps', 1000),
  ].join('\n')
}

export function proposalJob(tag: string, pair: Pair, version: Version): Job {
  const history =
    version === 'measured'
      ? '\nSensor log over the last 500 ms, sampled at 120 Hz. Min and max include the full interval.\n' +
        summary('LEFT (failed)', pair[0]) +
        '\n' +
        summary('RIGHT (passed)', pair[1]) +
        '\n'
      : ''
  const text = `Task: Release the orange cube in the blue tray. It must rest there for the final 500 milliseconds.
These two final images show different attempts. An independent judge marked the LEFT attempt as a failure and the RIGHT attempt as a success. Both earn high reward for horizontal alignment.
Choose ONE additional test to reject the left attempt while keeping the right attempt. Select a sensor and a time window.
Available tests:
release: gripper no longer holds the cube (held = 0).
position: horizontal error at most 62 mm on each axis.
height: cube bottom between 7 and 11 mm above the table.
speed: cube speed at most 20 mm/s.
Window "end" tests only the last instant. Window "last_500_ms" requires the test throughout the final half second.${history}
Pick the single test that best separates these two attempts. Explain your choice in one short sentence using only the supplied evidence.`
  return { image: 'repair/' + tag + '.webp', text, schema: modelSchema }
}

export function parsePick(raw: string): PickTest {
  if (raw.length > 6000) throw Error('Response too large.')
  const parsed = JSON.parse(raw)
  if (
    !parsed ||
    typeof parsed !== 'object' ||
    Object.keys(parsed).length !== 3 ||
    !sensors.includes(parsed.sensor) ||
    !spans.includes(parsed.window) ||
    typeof parsed.reason !== 'string' ||
    !parsed.reason.trim() ||
    parsed.reason.length > 900
  )
    throw Error('Chrome did not return a usable test.')
  return parsed
}

export function suggested(plan: Plan, pick: PickTest): Plan {
  const i = sensors.indexOf(pick.sensor)
  // Adding a shorter check cannot remove an existing longer one.
  return modify(plan, i, pick.window === 'last_500_ms' || plan[i] === 2 ? 2 : 1)
}

export function separates(pair: Pair, pick: PickTest) {
  const check = checksFor(suggested(start, pick))
  return !replay(pair[0].samples, check).success && replay(pair[1].samples, check).success
}

export type Run = {
  version: Version
  tag: string
  repetition: number
  frame: string
  receipt: Receipt
  created: string
}
export type Collection = { browser: string; model: { name: string; version: string }; runs: Run[] }

/** Validate replays against the exact experiment and prompt. Never substitute a
 * captured response for a slightly different instruction. */
export function sameQuestion(job: Job, receipt: Receipt) {
  return (
    job.text === receipt.text &&
    job.image === receipt.image &&
    JSON.stringify(job.schema) === JSON.stringify(receipt.schema)
  )
}
export function findRecorded(
  collection: Collection,
  tag: string,
  job: Job,
  version: Version,
  rep: number,
) {
  const r = collection.runs.find((t) => t.repetition === rep && t.tag === tag && t.version === version)
  if (!r || !sameQuestion(job, r.receipt)) return
  return r
}
/** Follow the first answer for each encountered pair. Stop on a failed test.
 * There is no automatic retry or cherry-picking across repetitions. */
export function walkthrough(board: Board, collection: Collection, version: Version, rep: number) {
  const steps = [0]
  let plan = start
  for (let step = 0; step < 8; step++) {
    const before = board.states[encode(plan)]
    const tag = before.witness
    if (!tag) break
    const pair = board.pairs[tag]
    const job = proposalJob(tag, pair, version)
    const run = findRecorded(collection, tag, job, version, rep)
    if (!run) throw Error('Missing model observation for ' + tag)
    let pick: PickTest
    try {
      pick = parsePick(run.receipt.raw)
    } catch {
      break
    }
    if (!separates(pair, pick)) break
    const next = suggested(plan, pick)
    const after = board.states[encode(next)]
    if (after.kept < before.kept || after.paid + after.edge >= before.paid + before.edge) break
    steps.push(encode(next))
    plan = next
  }
  return steps
}

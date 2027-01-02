import type { Check, Rule } from '../../shared/types'

export const instruction =
  'Place the cube in the blue tray. It must be released, its center within 62 mm of the tray center along each horizontal axis, its bottom 7 to 11 mm above the table (the tray floor), and its speed at most 20 mm/s. All these conditions must hold throughout the last 500 ms.'
export const templates = [
  instruction,
  instruction.replace('500 ms', '100 ms'),
  instruction.replace('500 ms', '800 ms'),
]

type Schema = Record<string, unknown>
export interface Job {
  text: string
  schema: Schema
  image?: string
}
export type Receipt = Job & { raw: string; elapsedMs: number }
export type Vision = { jaws: 'open' | 'closed' | 'not visible'; evidence: string }
export type Suggestion = { variable: string; practice: string }
export type Limits = {
  must_release: boolean
  max_horizontal_error_mm: number
  min_bottom_mm: number
  max_bottom_mm: number
  max_speed_mm_s: number
  final_hold_ms: number
}
const object = (properties: Record<string, Schema>) => ({
  type: 'object',
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
})
const choice = (...values: string[]) => ({ type: 'string', enum: values })
const n = { type: 'integer' },
  b = { type: 'boolean' },
  s = { type: 'string' }

export function describeSpec(spec: string): Job {
  if (!spec.trim() || spec.length > 900) throw Error('Use between 1 and 900 characters for the task.')
  return {
    text: `Act as a precise robot reward designer. Convert the task specification below to numeric constraints. Copy the physical limits literally. Use integer millimeters, millimeters per second and milliseconds. For unspecified limits, put -1. Use true only if the gripper must let go.
Task specification: ${spec.trim()}`,
    schema: object({
      must_release: b,
      max_horizontal_error_mm: n,
      min_bottom_mm: n,
      max_bottom_mm: n,
      max_speed_mm_s: n,
      final_hold_ms: n,
    }),
  }
}

export const visionJob = (image: string): Job => ({
  text: 'This photo is from a camera attached to a robot gripper. Look at the two black fingers in the lower part of the image. Are they close together (touching or nearly touching) or spread wide apart? If you can see a wide gap between them, select open. Otherwise select closed. Give one brief piece of evidence.',
  schema: object({ jaws: choice('open', 'closed', 'not visible'), evidence: s }),
  image,
})

export const stressors = [
  'object_color',
  'camera_pitch',
  'jaw_delay_ms',
  'target_size',
  'lighting',
  'arm_base_height',
]
export const drill: Job = {
  text: `Which environment variable would best expose failures where a robot lines a cube up over a tray but never opens its jaws? Goal: ${instruction} Choose one variable. Propose an actionable, one-sentence suggestion for practicing this skill.`,
  schema: object({ variable: choice(...stressors), practice: s }),
}
export const frameJobs = [visionJob('field/1725.webp'), visionJob('field/1998.webp')]
export const plannedJobs = [...templates.map(describeSpec), drill, ...frameJobs]

function fields(raw: string, keys: string[]) {
  if (raw.length > 12_000) throw Error('The response was too long. Try a shorter instruction.')
  const parsed = JSON.parse(raw)
  if (
    !parsed ||
    typeof parsed !== 'object' ||
    Object.keys(parsed).length !== keys.length ||
    !keys.every((key) => Object.hasOwn(parsed, key))
  )
    throw Error('Incomplete model response. Your previous reward is unchanged.')
  return parsed
}
function sentence(value: unknown) {
  return typeof value === 'string' && !!value.trim() && value.length <= 800
}
export function vision(raw: string): Vision {
  const r = fields(raw, ['jaws', 'evidence'])
  if (!['open', 'closed', 'not visible'].includes(r.jaws) || !sentence(r.evidence))
    throw Error('Invalid visual observation.')
  return r
}
export function suggestion(raw: string): Suggestion {
  const r = fields(raw, ['variable', 'practice'])
  if (!stressors.includes(r.variable) || !sentence(r.practice)) throw Error('Invalid exercise.')
  return r
}
export function limits(raw: string): Limits {
  const keys = [
    'max_horizontal_error_mm',
    'min_bottom_mm',
    'max_bottom_mm',
    'max_speed_mm_s',
    'final_hold_ms',
  ]
  const r = fields(raw, ['must_release', ...keys])
  if (
    typeof r.must_release !== 'boolean' ||
    keys.some((k) => !Number.isSafeInteger(r[k]) || r[k] < -1 || r[k] > 10000)
  )
    throw Error('Expected a release flag and integer limits. Your previous reward is unchanged.')
  if (r.final_hold_ms > 1600) throw Error('This trial lasts 1,600 ms. The proposed hold exceeds it.')
  if (r.max_bottom_mm >= 0 && r.min_bottom_mm > r.max_bottom_mm)
    throw Error('The model proposed incompatible height limits.')
  return r
}

/** Closed grammar. The device can choose physical limits but never provide code. */
export function program(raw: string): Check {
  const spec = limits(raw)
  const seconds = Math.max(spec.final_hold_ms, 0) / 1000
  const check: Check = []
  const add = (signal: string, op: Rule['op'], v: number) => {
    if (v !== -1) check.push({ signal, op, value: v / 1000, scope: seconds ? 'tail' : 'last', seconds })
  }
  if (spec.must_release) add('held', '==', 0)
  add('offset_m', '<=', spec.max_horizontal_error_mm)
  add('height_m', '>=', spec.min_bottom_mm)
  add('height_m', '<=', spec.max_bottom_mm)
  add('speed_mps', '<=', spec.max_speed_mm_s)
  if (!check.length) throw Error('The model returned no measurable conditions.')
  return check
}

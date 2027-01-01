import type { Batch, Rollout, Sample } from './types.js'

export const MAX_CLIPS = 6,
  MAX_BYTES = 12 * 1024 * 1024,
  MAX_SECONDS = 60,
  MAX_BATCH_SECONDS = 120
export const EXAMPLES = ['place', 'sort', 'drawer'] as const
export const reserved =
  /^(?:t|time|timestamp|reward|score|success|probability|progress|label|outcome|done|is_success|constructor|prototype|__proto__)$/i
export const channelName = /^[A-Za-z][A-Za-z0-9_]{0,39}$/
export class InputError extends Error {}
function expect(v: unknown, message: string): asserts v {
  if (!v) throw new InputError(message)
}
function record(x: unknown): x is Record<string, unknown> {
  return typeof x === 'object' && x !== null && !Array.isArray(x)
}
function number(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= 1e12
}
function string(v: unknown, limit: number, name: string) {
  if (v === undefined) return ''
  expect(
    typeof v === 'string' && v.length <= limit,
    `${name} should be text up to ${limit} characters.`,
  )
  return v.trim()
}
export interface FileInfo {
  name: string
  duration: number
}

/** A JSON list is one trace. A batch can include named episodes with optional MP4/WebM/MOV sidecars.
 * Local video pointers must match an attached filename. No user-supplied URL is fetched. */
export function parseBatch(data: unknown, files: FileInfo[] = []): Batch {
  if (Array.isArray(data)) data = { episodes: [{ samples: data }] }
  expect(record(data), 'Use a JSON object or an array of timestamped samples.')
  const task = string(data.task, 600, 'Task')
  const criterion = string(data.criterion, 650, 'Completion criterion')
  const rewardFn = string(data.rewardFn, 2000, 'Reward function')
  const threshold = data.threshold ?? 0.8
  expect(number(threshold), 'Provide a finite high-reward threshold.')
  const hints = data.signals ?? {}
  expect(record(hints), 'Use a dictionary to describe the signal names.')
  const signals: Record<string, string> = {}
  const seen = new Set<string>()
  const raw = data.episodes ?? (data.samples ? [data] : files.map((f) => ({ video: f.name })))
  expect(
    Array.isArray(raw) && raw.length > 0 && raw.length <= MAX_CLIPS,
    'Add one to six rollouts in a single batch.',
  )
  let total = 0
  const episodes: Rollout[] = raw.map((ep, i) => {
    const label = `Rollout ${i + 1}`
    expect(record(ep), `${label} must be an object.`)
    const video =
      string(ep.video, 240, 'Video filename') ||
      (raw.length === 1 && files.length === 1 ? files[0].name : '')
    const file = files.find((f) => f.name === video)
    if (video) {
      expect(file, `Attach the video named “${video}” or remove its video field.`)
      expect(!seen.has(video), 'Give each video a unique filename.')
      seen.add(video)
    }
    const name = string(ep.name, 90, 'Rollout name') || video.slice(0, 90) || label
    const rows = ep.samples ?? []
    expect(Array.isArray(rows) && rows.length <= 1500, `${label} supports up to 1,500 samples.`)
    expect(file || rows.length >= 2, `${label} needs a video or at least two logged samples.`)
    let last = -1
    const samples: Sample[] = rows.map((rawRow, j) => {
      expect(record(rawRow), `${label}, sample ${j + 1} must be an object.`)
      const t = rawRow.t
      expect(
        number(t) && t >= 0 && t > last,
        `${label} needs increasing t values in seconds starting at zero.`,
      )
      last = t
      const sample: Sample = { t }
      for (const [key, v] of Object.entries(rawRow)) {
        if (key === 't') continue
        if (key !== 'reward') {
          expect(
            channelName.test(key) && !reserved.test(key),
            `Use numeric channel names like "gap_m". “${key.slice(0, 40)}” is invalid or reserved.`,
          )
          signals[key] =
            string(Object.hasOwn(hints, key) ? hints[key] : undefined, 200, 'Signal description') || key
          if (v === null) {
            sample[key] = null
            continue
          }
        }
        expect(number(v) || typeof v === 'boolean', `${label}, ${key} must be numeric or boolean.`)
        sample[key] = Number(v)
      }
      return sample
    })
    const duration = file?.duration ?? last
    expect(
      number(duration) && duration >= 0.25 && duration <= MAX_SECONDS,
      `${label} must be between 0.25 and ${MAX_SECONDS} seconds.`,
    )
    total += duration
    expect(!samples.length || samples[0].t === 0, `Start ${label} at t=0.`)
    expect(
      !samples.length || Math.abs(duration - last) <= 0.25,
      `Align the end of the log with ${label} (within 0.25 s).`,
    )
    expect(
      ep.success === undefined || typeof ep.success === 'boolean',
      'Put a boolean success label on the episode, or leave it out.',
    )
    return {
      name,
      duration,
      samples,
      ...(video && { video }),
      ...(ep.success !== undefined && { success: ep.success }),
    }
  })
  expect(
    files.length === seen.size,
    'Attach exactly one matching video per video field, with unique filenames.',
  )
  expect(
    total <= MAX_BATCH_SECONDS,
    `Limit the batch to ${MAX_BATCH_SECONDS} seconds of footage or telemetry.`,
  )
  const keys = Object.keys(signals)
  expect(keys.length <= 12, 'Choose up to 12 relevant numeric state signals.')
  for (const ep of episodes) {
    if (keys.length) {
      expect(
        ep.samples.length >= 2 && ep.samples.every((s) => keys.every((k) => Object.hasOwn(s, k))),
        'Include the same state signals at every timestep of every rollout in this batch.',
      )
    } else expect(ep.video, 'A log needs at least one state channel besides reward and time.')
  }
  return { task, ...(criterion && { criterion }), rewardFn, threshold, signals, episodes }
}

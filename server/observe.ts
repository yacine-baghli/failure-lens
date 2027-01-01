import { MediaProcessing, VideoMetadataContentLayer, type Part } from '@google/genai'
import { z } from 'zod'
import type { Inputs, Observation, Review, Sample } from '../shared/types.js'
import { reserved } from '../shared/input.js'
import { AnalysisError, type Judge } from './gemini.js'

const percentage = z.number().min(0).max(100)
const seconds = z.number().min(0)
const sentence = z.string().trim().min(1).max(650)
const verdict = z.object({
  id: z.number().int().min(0).max(5),
  outcome: sentence,
  probability: percentage,
})
const measure = z.object({
  key: z.string().regex(/^[a-z][a-z0-9_]{0,29}$/),
  definition: sentence,
})
const issue = z.object({
  start: seconds,
  end: seconds,
  title: z.string().min(1).max(96),
  evidence: sentence,
  cause: sentence,
  recovered: z.boolean(),
})
const tracePoint = z.object({
  t: seconds,
  progress: percentage,
  values: z.array(z.number().min(0).max(1)).max(4),
})
const reading = verdict.extend({
  trace: z.array(tracePoint).min(2).max(14),
  events: z.array(issue).max(5),
})
export const observationSchema = z.object({
  task: sentence,
  criterion: sentence,
  metrics: z.array(measure).max(4),
  readings: z.array(reading).min(1).max(6),
})
// prepareObservation can append one final outcome when all five recorded
// incidents recovered. It never increases the wire schema's event allowance.
export const storedObservationSchema = observationSchema.extend({
  readings: z
    .array(reading.extend({ events: z.array(issue).max(6) }))
    .min(1)
    .max(6),
})
export const reviewSchema = z.object({ reviews: z.array(verdict).min(1).max(6) })

const common = `Every input episode is independent and starts at t=0. Report exactly one reading per supplied zero-based numeric id. All times are decimal seconds. When a criterion is provided it defines completion, including every threshold, time window and unit. Preserve that specification exactly. Judge the specified task, including each required object, direction, contact, release and final state. Do not add requirements. When the user specifies no task, infer the most plausible one and say so. Do not assume a successful demonstration. A near miss, partial completion, an object still in the grasp when placement requires release, or momentary transit through a required resting state is incomplete. Conversely, do not penalize incidental actions or camera motion. Separate a recovered error from terminal failure.
For outcome, give a concrete, short final-state observation. Set probability to your estimated chance (0 to 100) the whole task succeeded at the end. Use 50 for genuinely unverifiable outcomes. Resolve borderline cases using explicit measurements if available. Do not rely on elapsed time or apparent intent.`

const observePrompt =
  common +
  `
First define the task and its absolute success criterion in one sentence each. For each rollout describe evidence before assigning a probability. Build a non-monotonic trace with 5–9 meaningful checkpoints, including t=0, any contact, break or recovery, and the end. Progress is 0–100 percent of the goal reached at that instant, not confidence. It can stall, regress or end below 100.
If numeric state channels are supplied, return metrics=[] and values=[] at each checkpoint. Otherwise define 2–4 task-specific, visually checkable binary predicates shared across episodes (lowercase snake_case, e.g. within_bin, fingers_clear, block_still). Define each in physical terms. Do not use reward, success, probability, time, or progress as a predicate. For each trace point, values is the aligned vector of these predicates, 1 observed true, 0 false, 0.5 unobservable.
Localize distinct actual errors in events. Give each a concrete 2–5 word title, evidence (one visible fact, under 23 words) and cause (one likely mechanical explanation, under 25 words, mark uncertainty). State if the error recovered. Use the earliest visible break as start, and recovery or clip end as end. Merge symptoms of one continuous error. If a task is incomplete, include the decisive unresolved event. If only the final outcome is missing, mark only that interval. Do not fabricate errors in a successful rollout.`
const reviewPrompt =
  common +
  `
Perform a fresh outcome inspection. Work backward from the terminal frame and check the strongest evidence both for and against completion. Distinguish the object from the gripper and check the relative pose. In cropped or ambiguous views express uncertainty. Do not invent causes. Return a review per id.`

export function thin<T>(rows: T[], n: number): T[] {
  if (rows.length <= n) return rows
  return Array.from({ length: n }, (_, i) => rows[Math.round((i * (rows.length - 1)) / (n - 1))])
}

// Only task observations cross this boundary. Never expose the payout, label,
// filenames, example identifiers, or generating policy to either judge.
export function blindInput({ batch, media }: Inputs): Part[] {
  const parts: Part[] = [
    {
      text: JSON.stringify({
        task: batch.task || null,
        criterion: batch.criterion || null,
        signals: batch.signals,
      }),
    },
  ]
  for (const [id, ep] of batch.episodes.entries()) {
    const clip = media[id]
    const keys = Object.keys(batch.signals)
    const table = keys.length
      ? thin(ep.samples, 64).map((s: Sample) => [s.t, ...keys.map((k) => s[k] ?? null)])
      : []
    parts.push({
      text: JSON.stringify({ id, duration: ep.duration, columns: ['t', ...keys], rows: table }),
    })
    if (clip)
      parts.push({
        inlineData: clip,
        mediaProcessing: MediaProcessing.STATIC,
        videoMetadata: {
          fps: Math.min(4, Math.max(0.5, Math.round((36 / ep.duration) * 10) / 10)),
          contentLayers: [VideoMetadataContentLayer.FRAMES],
        },
      })
  }
  parts.push({
    text: 'Evaluate all episodes using the numeric ids above. Use independent times for each.',
  })
  return parts
}

function ordered<T extends { id: number }>(arr: T[], n: number): T[] {
  const sorted = [...arr].sort((a, b) => a.id - b.id)
  if (sorted.length !== n || sorted.some((item, i) => item.id !== i)) {
    throw new AnalysisError(502, 'The model missed an episode. Please try fewer rollouts.')
  }
  return sorted
}
export async function observe(judge: Judge, inputs: Inputs): Promise<Observation> {
  const n = inputs.batch.episodes.length
  const data = await judge.ask(observePrompt, blindInput(inputs), observationSchema, 2200 + n * 1150)
  return prepareObservation(inputs.batch, data)
}

export function prepareObservation(
  batch: Inputs['batch'],
  data: z.infer<typeof observationSchema>,
): Observation {
  const n = batch.episodes.length
  if (batch.criterion) data.criterion = batch.criterion
  data.readings = ordered(data.readings, n)
  const needMetrics = Object.keys(batch.signals).length === 0
  if (!needMetrics) data.metrics = []
  const names = new Set(data.metrics.map((m) => m.key))
  if (
    needMetrics &&
    (names.size < 1 || names.size !== data.metrics.length || [...names].some((k) => reserved.test(k)))
  ) {
    throw new AnalysisError(
      502,
      'The video judge could not identify measurable signals. Try adding a task description or log.',
    )
  }
  for (const [i, r] of data.readings.entries()) {
    const dur = batch.episodes[i].duration
    const clamp = (t: number) => {
      if (t > dur + 0.05)
        throw new AnalysisError(
          502,
          'A reported observation fell outside the clip. Please retry with shorter, aligned episodes.',
        )
      return Math.min(dur, Math.round(t * 1000) / 1000)
    }
    const unique = new Map<number, (typeof r.trace)[number]>()
    for (const p of r.trace) {
      if (needMetrics && p.values.length !== data.metrics.length)
        throw new AnalysisError(502, 'Incomplete visual measurements. Try analyzing this clip again.')
      p.t = clamp(p.t)
      p.t = p.t <= 0.025 ? 0 : p.t >= dur - 0.025 ? dur : p.t
      if (!needMetrics) p.values = []
      unique.set(p.t, p)
    }
    r.trace = [...unique.values()].sort((a, b) => a.t - b.t)
    if (r.trace.length < 2)
      throw new AnalysisError(502, 'Insufficient time points in the model response. Try a longer clip.')
    for (const e of r.events) {
      if (e.end < e.start)
        throw new AnalysisError(
          502,
          'A reported interval ended before its onset. Please retry the analysis.',
        )
      e.start = clamp(e.start)
      e.end = clamp(Math.max(e.start, e.end))
    }
    if (r.probability < 50 && !r.events.some((e) => !e.recovered)) {
      r.events.push({
        title: 'Incomplete outcome',
        start: r.trace.at(-1)!.t,
        end: dur,
        evidence: r.outcome,
        cause: 'The terminal condition is missing. The onset could not be localized.',
        recovered: false,
      })
    }
  }
  return data
}
export async function review(judge: Judge, inputs: Inputs): Promise<Review[]> {
  const n = inputs.batch.episodes.length
  const result = await judge.ask(reviewPrompt, blindInput(inputs), reviewSchema, 900 + n * 250)
  return ordered(result.reviews, n)
}

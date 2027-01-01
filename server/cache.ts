/** Build-time validation for optional saved reports. Only the two file digests
 * enter the JavaScript bundle. The SDK and validators run on Node. */
import { createHash } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { z } from 'zod'
import type { Inputs, Report } from '../shared/types.js'
import { completeReport } from '../shared/stream.js'
import { VERSION } from './gemini.js'
import { prepareObservation, storedObservationSchema, reviewSchema } from './observe.js'
import { validateProposal } from './pipeline.js'

export const digest = (bytes: string) => createHash('sha256').update(bytes).digest('hex')
export const inputDigest = (input: Inputs) => digest(JSON.stringify(input))

const count = z.number().int().nonnegative()
const details = z.object({
  model: z.string().trim().min(1).max(150),
  version: z.literal(VERSION),
  generatedAt: z.iso.datetime(),
  elapsedMs: count,
  usage: z.object({ input: count, output: count, calls: z.literal(3) }),
})

export function validateSaved(input: Inputs, candidate: unknown): Report {
  const { batch } = input
  const saved = candidate as { inputs?: string; report?: Report } | null
  if (saved?.inputs !== inputDigest(input))
    throw Error('The task, signals, labels or video files changed.')
  const report = saved.report
  if (!completeReport(report, batch.episodes.length))
    throw Error('Missing Gemini readings or analysis stages.')
  const observation = prepareObservation(batch, storedObservationSchema.parse(report.observation))
  const { reviews } = reviewSchema.parse({ reviews: report.reviews })
  const proposal = validateProposal(batch, { observation, reviews }, report)
  const parsed = { observation, reviews, ...proposal, ...details.parse(report) }
  if (!isDeepStrictEqual(parsed, report)) throw Error('Saved evidence is inconsistent or noncanonical.')
  return parsed
}

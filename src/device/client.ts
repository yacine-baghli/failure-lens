/// <reference types="dom-chromium-ai" />
import { plannedJobs, type Job, type Receipt } from './tasks'
const options: LanguageModelCreateCoreOptions = {
  expectedInputs: [{ type: 'text', languages: ['en'] }, { type: 'image' }],
  expectedOutputs: [{ type: 'text', languages: ['en'] }],
  samplingMode: 'most-predictable',
}

export async function availability(): Promise<Availability> {
  if (typeof LanguageModel === 'undefined' || !window.isSecureContext) return 'unavailable'
  // Chromium test shells can expose a text echo under the same interface.
  // Only offer this path with the actual Chrome product brand.
  const ua = (navigator as Navigator & { userAgentData?: { brands: { brand: string }[] } })
    .userAgentData
  if (!ua?.brands.some(({ brand }) => brand === 'Google Chrome')) return 'unavailable'
  try {
    return await LanguageModel.availability(options)
  } catch {
    return 'unavailable'
  }
}

export type DeviceProgress = (stage: string) => void
/** Called only from a user gesture. Model downloads are handled by Chrome. A new
 * session clone sees only one input. No prior response or grade is included. */
export async function requestDevice(
  jobs: Job[],
  root: string,
  update: DeviceProgress,
  signal: AbortSignal,
  images?: (Blob | Blob[])[] | ((i: number) => Promise<Blob[]>),
): Promise<Receipt[]> {
  if (typeof LanguageModel === 'undefined') throw Error('Chrome’s Prompt API is unavailable.')
  const session = await LanguageModel.create({
    ...options,
    signal,
    monitor: (m) =>
      m.addEventListener('downloadprogress', (event) =>
        update('Preparing Chrome model · ' + Math.round(100 * event.loaded) + '%'),
      ),
  })
  try {
    const receipts: Receipt[] = []
    for (const [i, job] of jobs.entries()) {
      signal.throwIfAborted()
      update(
        jobs.length === 1
          ? 'Running on this device…'
          : !job.image
            ? 'Running prompt ' + (i + 1) + ' of ' + jobs.length + '…'
            : `Running check ${i + 1} of ${jobs.length}…`,
      )
      const start = performance.now()
      const model = await session.clone({ signal })
      try {
        const content: LanguageModelMessageContent[] = []
        if (job.image) {
          let value = typeof images === 'function' ? await images(i) : images?.[i]
          if (!value) {
            if (!/^field\/(1725|1998)\.webp$/.test(job.image)) throw Error('Frame unavailable.')
            const r = await fetch(root + job.image, { signal })
            if (!r.ok) throw Error('Could not load the final frame.')
            value = await r.blob()
          }
          for (const item of Array.isArray(value) ? value : [value])
            content.push({ type: 'image', value: item })
        }
        content.push({ type: 'text', value: job.text })
        const prompt: LanguageModelPrompt = [{ role: 'user', content }]
        const raw = await model.prompt(prompt, {
          responseConstraint: job.schema,
          signal: AbortSignal.any([signal, AbortSignal.timeout(105_000)]),
        })
        if (!raw?.trim()) throw Error('Empty model response.')
        receipts.push({ ...job, raw, elapsedMs: Math.round(performance.now() - start) })
      } finally {
        model.destroy()
      }
    }
    return receipts
  } finally {
    session.destroy()
  }
}

export function capture(update: DeviceProgress, signal: AbortSignal) {
  return requestDevice(plannedJobs, '/', update, signal)
}

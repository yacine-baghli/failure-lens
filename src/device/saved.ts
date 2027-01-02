import record from './receipts.json'
import { plannedJobs, program, suggestion, vision, type Job, type Receipt } from './tasks'

/** A saved answer can be used only for the same instruction and response schema.
 * Tests also verify the bytes of both input images against the capture manifest. */
function sameRequest(receipt: Receipt | undefined, job: Job) {
  return (
    receipt &&
    receipt.text === job.text &&
    receipt.image === job.image &&
    JSON.stringify(receipt.schema) === JSON.stringify(job.schema)
  )
}
export function validateCapture(saved: { models: { name: string }[]; receipts: Receipt[] }) {
  if (
    saved.models.length !== 1 ||
    saved.models[0].name !== 'v3Nano' ||
    saved.receipts.length !== plannedJobs.length ||
    !plannedJobs.every((j, i) => sameRequest(saved.receipts[i], j))
  )
    throw Error(
      'The Chrome model capture is stale. Re-run npm run capture:device and review the receipts.',
    )
  const receipts = saved.receipts
  const programs = receipts.slice(0, 3).map((r) => program(r.raw))
  const practice = suggestion(receipts[3].raw)
  const frames = receipts.slice(4).map((r) => vision(r.raw))
  return { programs, practice, frames }
}
export const { programs, practice, frames } = validateCapture(record)
export const savedChecks = programs[0]
export const captured: Receipt[] = record.receipts
export const provenance = {
  api: record.api,
  browser: record.browser,
  model: record.models[0],
  created: record.created,
}
export function inCapture(job: Job) {
  return captured.findIndex((r) => sameRequest(r, job))
}

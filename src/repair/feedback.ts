/** Optional follow-up, collected after the fixed comparison. A second request sees
 * the actual outcome of the failed test. No alternative is supplied to it. */
import type { Pair } from '../lab/model'
import type { Receipt } from '../device/tasks'
import { parsePick, proposalJob, separates, type Version } from './proposal'

export function correctionJob(tag: string, pair: Pair, version: Version, first: Receipt) {
  const pick = parsePick(first.raw)
  if (separates(pair, pick)) throw Error('A working suggestion needs no follow-up.')
  const job = proposalJob(tag, pair, version)
  const text =
    job.text +
    '\n\nFeedback from the simulator: Your previous choice was "' +
    pick.sensor +
    '" for "' +
    pick.window +
    '". The left attempt passed that test. The right attempt passed it too. That choice fails to separate them. Check the units and thresholds carefully. Pick a different test that actually fails on the left and passes on the right.'
  return { ...job, text }
}

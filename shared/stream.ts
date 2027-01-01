import type { Report, StreamMessage } from './types.js'

/** Read NDJSON incrementally. A UTF-8 code point or record can span chunks. */
export async function readAnalysisStream(
  body: ReadableStream<Uint8Array>,
  onMessage: (message: StreamMessage) => void,
  episodes?: number,
) {
  const reader = body.getReader()
  const decoder = new TextDecoder()
  const incomplete =
    'The report was incomplete. Your previous analysis is still available. Please retry.'
  let buffer = ''
  try {
    while (true) {
      const { done, value } = await reader.read()
      buffer += decoder.decode(value, { stream: !done })
      const lines = buffer.split('\n')
      buffer = done ? '' : (lines.pop() ?? '')
      for (const line of lines) {
        if (!line.trim()) continue
        let msg: StreamMessage
        try {
          msg = JSON.parse(line)
        } catch {
          throw Error(incomplete)
        }
        if (!msg || typeof msg !== 'object') throw Error(incomplete)
        switch (msg.type) {
          case 'error':
            throw Error(msg.message || incomplete)
          case 'result':
            if (!completeReport(msg.report, episodes)) throw Error(incomplete)
            return msg.report
          case 'observations':
            if (!validReadings(msg.observation?.readings, episodes)) throw Error(incomplete)
            break
          case 'progress':
            if (typeof msg.detail !== 'string' || !Number.isInteger(msg.step)) throw Error(incomplete)
            break
          default:
            throw Error(incomplete)
        }
        onMessage(msg)
      }
      if (done) throw Error(incomplete)
    }
  } finally {
    await reader.cancel().catch(() => {})
    reader.releaseLock()
  }
}

const percentage = (value: number | null) =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100
function validReadings(readings: Report['observation']['readings'], episodes?: number) {
  return (
    Array.isArray(readings) &&
    readings.length > 0 &&
    readings.length <= 6 &&
    (episodes === undefined || readings.length === episodes) &&
    readings.every(
      (r, i) =>
        r?.id === i &&
        typeof r.outcome === 'string' &&
        percentage(r.probability) &&
        Array.isArray(r.events) &&
        r.events.every(
          (e) =>
            typeof e?.title === 'string' &&
            typeof e.evidence === 'string' &&
            typeof e.cause === 'string' &&
            Number.isFinite(e.start) &&
            Number.isFinite(e.end) &&
            e.start >= 0 &&
            e.end >= e.start,
        ) &&
        Array.isArray(r.trace) &&
        r.trace.length >= 2 &&
        r.trace.every(
          (t, j) =>
            Number.isFinite(t?.t) &&
            t.t >= 0 &&
            (j === 0 || t.t > r.trace[j - 1].t) &&
            percentage(t.progress) &&
            Array.isArray(t.values),
        ),
    )
  )
}
function validCheck(check: Report['audit']['check']) {
  return (
    Array.isArray(check) &&
    check.length > 0 &&
    check.length <= 10 &&
    check.every(
      (r) =>
        typeof r?.signal === 'string' &&
        /^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(r.signal) &&
        ['==', '>=', '<=', '>', '<'].includes(r.op) &&
        ['ever', 'always', 'last', 'tail'].includes(r.scope) &&
        Number.isFinite(r.value) &&
        Number.isFinite(r.seconds) &&
        (r.scope === 'tail' ? r.seconds > 0 : r.seconds === 0),
    )
  )
}
function validLesson(lesson: Report['next'][number]) {
  return (
    typeof lesson?.title === 'string' &&
    typeof lesson.variation === 'string' &&
    typeof lesson.rationale === 'string' &&
    Array.isArray(lesson.levels) &&
    lesson.levels.length >= 2 &&
    lesson.levels.every((l) => typeof l === 'string') &&
    validCheck(lesson.check)
  )
}

/** A malformed stream must leave the previous workspace intact. The server
 * applies full schema, time, channel and group validation. */
export function completeReport(value: Report | undefined, episodes?: number): value is Report {
  const count = value?.observation?.readings?.length
  return (
    !!value &&
    typeof value.model === 'string' &&
    !!value.model &&
    value.usage?.calls === 3 &&
    typeof value.observation?.task === 'string' &&
    typeof value.observation.criterion === 'string' &&
    validReadings(value.observation.readings, episodes) &&
    Array.isArray(value.observation.metrics) &&
    value.observation.metrics.every(
      (m) => typeof m?.key === 'string' && typeof m.definition === 'string',
    ) &&
    Array.isArray(value.reviews) &&
    value.reviews.length === count &&
    value.reviews.every(
      (r, i) => r?.id === i && typeof r.outcome === 'string' && percentage(r.probability),
    ) &&
    Array.isArray(value.clusters) &&
    value.clusters.every(
      (c) =>
        typeof c?.label === 'string' &&
        Array.isArray(c.events) &&
        c.events.length > 0 &&
        validLesson(c.lesson),
    ) &&
    Array.isArray(value.next) &&
    value.next.every(validLesson) &&
    typeof value.audit?.cause === 'string' &&
    typeof value.audit.correction === 'string' &&
    typeof value.audit.caution === 'string' &&
    validCheck(value.audit.check)
  )
}

/** Static updates may reach a CDN in a different order. Revert to telemetry
 * when a saved report and its batch are from different builds. */
export async function verifiedFile(text: string, expected: string) {
  if (!globalThis.crypto?.subtle) return false
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return (
    Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, '0')).join('') ===
    expected
  )
}

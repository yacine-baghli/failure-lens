import { GoogleAuth } from 'google-auth-library'
import { AnalysisError } from './gemini.js'

export interface Counter {
  day: string
  today: number
  total: number
}
const empty: Counter = { day: '', today: 0, total: 0 }
export interface Caps {
  daily: number
  total: number
}
function cap(value: string | undefined, fallback: number) {
  const n = Number(value ?? fallback)
  if (!Number.isSafeInteger(n) || n < 0) throw Error('Run limits must be non-negative integers.')
  return n
}

/** Reserve before the first paid request. Failed/cancelled attempts still count. */
export function reserve(count: Counter, day: string, caps: Caps): Counter {
  const today = day === count.day ? count.today : 0
  if (![today, count.total].every((n) => Number.isSafeInteger(n) && n >= 0))
    throw Error('Invalid usage counters.')
  if (count.total >= caps.total)
    throw new AnalysisError(
      429,
      'The live demo allowance is used up. Explore the examples or run local checks.',
    )
  if (today >= caps.daily)
    throw new AnalysisError(
      429,
      'The daily demo allowance has been reached. Saved examples still work. Please retry tomorrow.',
    )
  return { day, today: today + 1, total: count.total + 1 }
}

/** Use object generation preconditions to protect concurrent updates, even during
 * a cold start or revision rollout. No uploads or identifiers touch the bucket. */
async function takeSlot(auth: GoogleAuth, bucket: string, day: string, caps: Caps) {
  const host = 'https://storage.googleapis.com'
  const path = `/storage/v1/b/${encodeURIComponent(bucket)}/o`
  for (let attempt = 0; attempt < 4; attempt++) {
    const current = await auth.request<Counter>({
      url: host + path + '/runs.json?alt=media',
      timeout: 5000,
      retry: false,
      validateStatus: (s) => s === 200 || s === 404,
      headers: { 'Cache-Control': 'no-cache' },
      responseType: 'json',
    })
    const found = current.status === 200
    const generation = found ? current.headers.get('x-goog-generation') : '0'
    if (!generation || !/^\d+$/.test(generation)) throw Error('Could not verify usage counters.')
    const next = reserve(found ? current.data : empty, day, caps)
    const result = await auth.request({
      method: 'POST',
      url: host + '/upload' + path + `?uploadType=media&name=runs.json&ifGenerationMatch=${generation}`,
      timeout: 5000,
      retry: false,
      headers: { 'Content-Type': 'application/json' },
      data: JSON.stringify(next),
      validateStatus: (s) => s === 200 || s === 201 || s === 412,
    })
    if (result.status !== 412) return
  }
  throw new AnalysisError(429, 'Another analysis just started. Try again in a moment.', 5)
}

export function allowance() {
  const caps = {
    daily: cap(process.env.RUN_LIMIT_PER_DAY, 50),
    total: cap(process.env.RUN_LIMIT_TOTAL, Number.MAX_SAFE_INTEGER),
  }
  const bucket = process.env.RUN_LIMIT_BUCKET
  const auth = bucket
    ? new GoogleAuth({ scopes: ['https://www.googleapis.com/auth/devstorage.read_write'] })
    : null
  let counters = empty
  return async function claim() {
    const day = new Date().toISOString().slice(0, 10)
    if (bucket && auth) {
      try {
        await takeSlot(auth, bucket, day, caps)
      } catch (e) {
        if (e instanceof AnalysisError) throw e
        throw new AnalysisError(
          503,
          'Could not check the demo allowance. Try again later or use local checks.',
        )
      }
    } else counters = reserve(counters, day, caps)
  }
}

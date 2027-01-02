import { MAX_BYTES, parseBatch, InputError, EXAMPLES } from '../shared/input'
import { contracts, telemetryReport } from '../shared/reference'
import { completeReport, readAnalysisStream, verifiedFile } from '../shared/stream'
import { results } from '../shared/checks'
import type { Pair } from './lab/model'
import type { Check, Example, Report, StreamMessage, Batch, Media, ReviewLabels } from '../shared/types'

export const repository = 'https://github.com/yacine-baghli/failure-lens'
export const titles: Record<string, string> = {
  place: 'Pick & place',
  sort: 'Color sorting',
  drawer: 'Drawer closure',
}
export const base = (path: string) => import.meta.env.BASE_URL + path.replace(/^\//, '')
export const asset = (id: string, file: string) => base(`examples/${id}/${file}`)
export const includesAI = !import.meta.env.VITE_STATIC
export const pad = (i: number) => String(i).padStart(2, '0')
export const stamp = (t: number) => `${pad(Math.floor(t / 60))}:${(t % 60).toFixed(2).padStart(5, '0')}`
export const format = (v: number) => v.toFixed(2)
export const count = (n: number, noun: string, useNumber = true) =>
  `${useNumber ? n + ' ' : ''}${noun}${n === 1 ? '' : 's'}`
export type Row = ReturnType<typeof results>[number]
export type Box = [number, number, number, number]
export type Session = {
  batch: Batch
  title: string
  example?: Example
  simulated?: Pair
  boxes?: Box[][]
  playback: string[]
  files?: File[]
  report: Report
  manualCheck?: Check
  labels?: ReviewLabels
  source: 'local' | 'live' | 'saved'
}
export const activeCheck = (session: Session) => session.manualCheck ?? session.report.audit.check
export type Page = 'lab' | 'repair' | 'workspace' | 'field' | 'evaluation' | 'method' | 'demo'
export type Pane = 'map' | 'audit' | 'curriculum'
export type Focus = (i: number, t?: number, play?: boolean, incident?: string) => void
export function download(filename: string, data: string, type = 'text/plain') {
  const url = URL.createObjectURL(new Blob([data], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

const cache = new Map<string, Session>()
export async function loadExample(id: string): Promise<Session> {
  if (cache.has(id)) return cache.get(id)!
  if (!EXAMPLES.some((key) => id === key)) throw Error('Unknown example')
  const manifest: Record<string, { batch: string; report: string }> = import.meta.env.VITE_SAVED
  const expected = manifest[id]
  const suffix = expected ? '?v=' + expected.report.slice(0, 16) : ''
  const [raw, tracking] = await Promise.all(
    ['batch', 'boxes'].map(async (key) => {
      const r = await fetch(asset(id, key + '.json') + suffix, { signal: AbortSignal.timeout(15000) })
      if (!r.ok) throw Error('Could not open the example. Check the connection and retry.')
      return r.text()
    }),
  )
  const batch: Example = JSON.parse(raw),
    boxes: Box[][] = JSON.parse(tracking)
  let saved: Report | undefined
  if (expected) {
    try {
      if (await verifiedFile(raw, expected.batch)) {
        const response = await fetch(asset(id, 'report.json') + suffix, {
          signal: AbortSignal.timeout(8000),
        })
        const text = await response.text()
        if (response.ok && (await verifiedFile(text, expected.report))) {
          const { report } = JSON.parse(text)
          if (completeReport(report, batch.episodes.length)) saved = report
        }
      }
    } catch {
      // The measured traces below remain usable if a cached report is unavailable.
    }
  }
  const report = saved ?? telemetryReport(batch, contracts[id], batch)
  const item: Session = {
    batch,
    example: batch,
    boxes,
    title: batch.title,
    playback: batch.episodes.map((e) => base(e.video!) + suffix),
    report,
    source: saved ? 'saved' : 'local',
  }
  cache.set(id, item)
  return item
}

export function readDuration(file: File): Promise<{ name: string; duration: number }> {
  return new Promise((resolve, reject) => {
    const v = document.createElement('video'),
      url = URL.createObjectURL(file)
    const clean = () => {
      v.onloadedmetadata = null
      v.onerror = null
      clearTimeout(timeout)
      URL.revokeObjectURL(url)
      v.removeAttribute('src')
    }
    const error = () => {
      clean()
      reject(new InputError(`Could not read ${file.name}. Use a browser-compatible MP4 or WebM file.`))
    }
    const timeout = setTimeout(error, 10000)
    v.preload = 'metadata'
    v.onerror = error
    v.onloadedmetadata = () => {
      const duration = Math.round(v.duration * 1000) / 1000
      if (!Number.isFinite(duration)) return error()
      clean()
      resolve({ name: file.name, duration })
    }
    v.src = url
  })
}

export type Draft = {
  batch: Batch
  files: File[]
  manifest?: File
  check: unknown
  simulated?: Pair
  title?: string
}
export async function readDraft(inputs: File[], task: string, rewardFn: string): Promise<Draft> {
  const manifests = inputs.filter((f) => f.name.toLowerCase().endsWith('.json'))
  const videos = inputs.filter((f) => !manifests.includes(f))
  if (manifests.length > 1) throw new InputError('Use one JSON file with an episodes array.')
  if (videos.length > 6 || videos.reduce((n, f) => n + f.size, 0) > MAX_BYTES)
    throw new InputError('Add at most six videos and 12 MB in total.')
  const json = manifests[0]
  if (json?.size > 1_000_000) throw new InputError('Keep your JSON log under 1 MB.')
  let data
  try {
    data = json ? JSON.parse(await json.text()) : {}
  } catch {
    throw new InputError('Unable to parse the JSON. Check the file and try again.')
  }
  if (Array.isArray(data)) data = { samples: data }
  if (!data || typeof data !== 'object')
    throw new InputError('Use a JSON object or an array of logged samples.')
  if (task.trim()) data.task = task.trim()
  if (rewardFn.trim()) data.rewardFn = rewardFn.trim()
  const details = await Promise.all(videos.map(readDuration))
  return { batch: parseBatch(data, details), files: videos, manifest: json, check: data.check }
}

async function serialize(file: File) {
  const mimeType: Media['mimeType'] = file.name.toLowerCase().endsWith('.mov')
    ? 'video/quicktime'
    : file.name.toLowerCase().endsWith('.webm')
      ? 'video/webm'
      : 'video/mp4'
  const data = await new Promise<string>((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result).split(',')[1])
    r.onerror = () => reject(new Error('Could not open the selected file.'))
    r.readAsDataURL(file)
  })
  return { name: file.name, mimeType, data }
}

export async function requestAnalysis(
  input: { example: string } | Draft,
  onMessage: (m: StreamMessage) => void,
  signal: AbortSignal,
  episodes: number,
): Promise<Report> {
  const body =
    'example' in input
      ? input
      : { batch: input.batch, files: await Promise.all(input.files.map(serialize)) }
  const deadline = AbortSignal.timeout(235_000)
  try {
    const res = await fetch(base('api/analyze'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.any([signal, deadline]),
    })
    if (!res.ok || !res.body) {
      const info = await res.json().catch(() => ({}))
      throw Error(
        info.message || 'The analysis server is unavailable. You can still run checks locally.',
      )
    }
    return await readAnalysisStream(res.body, onMessage, episodes)
  } catch (error) {
    if (deadline.aborted) throw Error('The analysis timed out. Try a shorter clip or run local checks.')
    if (!signal.aborted && error instanceof TypeError)
      throw Error('The analysis connection was interrupted. Check your connection or run local checks.')
    throw error
  }
}

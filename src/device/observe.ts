import type { Job, Receipt } from './tasks'
import { availability, requestDevice } from './client'
export { availability }

export const moments = [0.05, 0.5, 0.85, 1] as const
export type View = 'single' | 'sequence'
export const views: View[] = ['single', 'sequence']
export type Verdict = 'complete' | 'incomplete' | 'unclear'
export type Observation = { evidence: string; verdict: Verdict }
export type Pair = [Observation, Observation]
export const asVote = (v: Verdict) => (v === 'unclear' ? null : v === 'complete' ? 100 : 0)
export const decision = (pair: Pair): Verdict =>
  pair[0].verdict === pair[1].verdict ? pair[0].verdict : 'unclear'
const values = ['complete', 'incomplete', 'unclear']
/** Both prompts see only task text and pixels, each in a fresh session clone. */
export function viewJob(task: string, view: View): Job {
  if (!task.trim() || task.length > 600) throw Error('Describe the task in up to 600 characters.')
  const intro =
    view === 'single'
      ? 'Here is the last frame of a robot video.'
      : 'Here are four frames of a robot video in chronological order, including the final frame.'
  return {
    image: view,
    text: `${intro} The robot's task is "${task.trim()}". Did it fully complete the task by the end? Look at the objects and the gripper. Describe one specific visible detail in one short sentence. Select complete only for clear success, incomplete for a visible failure or unfinished task, and unclear if you cannot tell.`,
    schema: {
      type: 'object',
      properties: { evidence: { type: 'string' }, verdict: { type: 'string', enum: values } },
      required: ['evidence', 'verdict'],
      additionalProperties: false,
    },
  }
}
export function readView(r: Pick<Receipt, 'raw'>): Observation {
  const v = JSON.parse(r.raw)
  if (
    !v ||
    Object.keys(v).length !== 2 ||
    !values.includes(v.verdict) ||
    typeof v.evidence !== 'string' ||
    !v.evidence.trim() ||
    v.evidence.length > 800
  )
    throw Error('Chrome returned an invalid visual observation.')
  return v
}

function waitFor(video: HTMLVideoElement, event: string, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const close = () => {
      clearTimeout(timer)
      video.removeEventListener(event, ok)
      video.removeEventListener('error', fail)
      signal.removeEventListener('abort', fail)
    }
    const ok = () => {
      close()
      resolve()
    }
    const fail = () => {
      close()
      reject(Error('Could not read this video frame. Try a browser-compatible MP4.'))
    }
    const timer = setTimeout(fail, 12000)
    video.addEventListener(event, ok)
    video.addEventListener('error', fail)
    signal.addEventListener('abort', fail)
    if (signal.aborted) fail()
  })
}

export async function sampleFrames(clip: Blob, signal: AbortSignal) {
  const url = URL.createObjectURL(clip)
  const video = document.createElement('video')
  video.muted = true
  video.playsInline = true
  video.preload = 'auto'
  try {
    const first = waitFor(video, 'loadeddata', signal)
    video.src = url
    await first
    const { videoWidth: w, videoHeight: h, duration } = video
    if (!(w > 0 && h > 0 && duration > 0 && duration <= 60))
      throw Error('Choose a video up to 60 s long.')
    const canvas = document.createElement('canvas')
    const scale = Math.min(1, 640 / Math.max(w, h))
    canvas.width = Math.max(1, Math.round(w * scale))
    canvas.height = Math.max(1, Math.round(h * scale))
    const g = canvas.getContext('2d', { alpha: false })!
    const frames: Blob[] = []
    for (const at of moments) {
      signal.throwIfAborted()
      const seek = waitFor(video, 'seeked', signal)
      video.currentTime = at === 1 ? Math.max(0, duration - 0.001) : at * duration
      await seek
      g.drawImage(video, 0, 0, canvas.width, canvas.height)
      frames.push(
        await new Promise<Blob>((resolve, reject) =>
          canvas.toBlob(
            (b) => (b ? resolve(b) : reject(Error('Frame encoding failed.'))),
            'image/webp',
            0.92,
          ),
        ),
      )
    }
    return frames
  } finally {
    video.removeAttribute('src')
    video.load()
    URL.revokeObjectURL(url)
  }
}

/** Reproduction entrypoint. Reuse the exact frames for both reads. */
export async function observeClip(
  clip: Blob,
  task: string,
  signal: AbortSignal,
  update: (stage: string) => void,
) {
  const frames = await sampleFrames(clip, signal)
  const receipts = await requestDevice(
    views.map((v) => viewJob(task, v)),
    '',
    update,
    signal,
    [frames.at(-1)!, frames],
  )
  return { frames, receipts }
}

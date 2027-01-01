import { readFile } from 'node:fs/promises'
import { BufferSource, Input, MP4, WEBM, QTFF } from 'mediabunny'
import { z } from 'zod'
import { parseBatch, MAX_BYTES, MAX_CLIPS, EXAMPLES, InputError } from '../shared/input.js'
import type { Example, Inputs, Media } from '../shared/types.js'

const uploads = z
  .array(
    z.object({
      name: z.string().min(1).max(240),
      mimeType: z.enum(['video/mp4', 'video/webm', 'video/quicktime']),
      data: z
        .string()
        .min(20)
        .max(Math.ceil((MAX_BYTES * 4) / 3))
        .base64(),
    }),
  )
  .max(MAX_CLIPS)
export const webRoot = process.argv.includes('--dev') ? 'public' : 'dist/web'

export async function videoInfo(file: Media & { name: string }) {
  const input = new Input({
    formats: [MP4, WEBM, QTFF],
    source: new BufferSource(Buffer.from(file.data, 'base64')),
  })
  try {
    const track = await input.getPrimaryVideoTrack()
    if (!track) throw Error()
    const duration = await track.computeDuration()
    const width = await track.getDisplayWidth(),
      height = await track.getDisplayHeight()
    if (width * height > 3840 * 2160) throw new InputError('Scale videos to 4K resolution or below.')
    return { name: file.name, duration: Math.round(duration * 1000) / 1000 }
  } catch (e) {
    if (e instanceof InputError) throw e
    throw new InputError('That video is unreadable. Try an H.264 MP4 or a WebM clip.')
  } finally {
    input.dispose()
  }
}
export async function example(id: string, root = webRoot): Promise<Inputs> {
  if (!EXAMPLES.some((k) => k === id)) throw new InputError('Unknown example.')
  const base = `${root}/examples/${id}`
  const batch: Example = JSON.parse(await readFile(base + '/batch.json', 'utf8'))
  const media = await Promise.all(
    batch.episodes.map(async (_, i): Promise<Media> => ({
      mimeType: 'video/mp4',
      data: (await readFile(`${base}/${i + 1}.mp4`)).toString('base64'),
    })),
  )
  return { batch, media }
}

export async function readInputs(body: unknown): Promise<Inputs> {
  if (!body || typeof body !== 'object') throw new InputError('Send a JSON log or a video.')
  if ('example' in body && typeof body.example === 'string') return example(body.example)
  const parsed = uploads.safeParse('files' in body ? body.files : [])
  if (!parsed.success) throw new InputError('Upload up to six MP4, MOV or WebM files (12 MB combined).')
  const files = parsed.data
  if (files.reduce((n, f) => n + Buffer.byteLength(f.data, 'base64'), 0) > MAX_BYTES)
    throw new InputError('Limit all videos together to 12 MB.')
  const details = []
  for (const file of files) details.push(await videoInfo(file))
  const batch = parseBatch('batch' in body ? body.batch : {}, details)
  const media = batch.episodes.map((ep) => {
    const f = files.find((item) => item.name === ep.video)
    return f ? { mimeType: f.mimeType, data: f.data } : null
  })
  return { batch, media }
}

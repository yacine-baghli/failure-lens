/** Measure Gemini Nano on the frozen sample using the same decoding and prompts
 * as user video review. Neither the model nor the test page sees reference grades. */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { createHash } from 'node:crypto'
import { browser, metadata, bundle, serve, start } from '../scripts/chrome.mjs'

const code = await bundle('src/device/observe.ts')
const hash = (b) => createHash('sha256').update(b).digest('hex')
const root = resolve(process.env.DEVICE_DIR || '.work/eval-nano')
mkdirSync(root, { recursive: true })
const sample = JSON.parse(readFileSync('eval/sample.json', 'utf8'))
const files = {
  '/': [
    'text/html',
    `<!doctype html><meta charset="utf-8"><button id="run">Review clip</button><script src="/client.js"></script>`,
  ],
  '/client.js': ['text/javascript', code],
}
const server = await serve(files)
let context
try {
  context = await browser()
  const page = await start(context, server)
  await page.evaluate(() => {
    document.querySelector('#run').onclick = () => {
      window.trial = (async () => {
        const blob = await fetch('/clip.mp4').then((r) => r.blob())
        const { frames, receipts } = await Device.observeClip(
          blob,
          window.task,
          AbortSignal.timeout(600_000),
          () => {},
        )
        const inputs = await Promise.all(
          frames.map(
            (frame) =>
              new Promise((ok, fail) => {
                const reader = new FileReader()
                reader.onload = () => ok(reader.result.split(',')[1])
                reader.onerror = fail
                reader.readAsDataURL(frame)
              }),
          ),
        )
        return { receipts, inputs }
      })()
    }
  })
  for (const { index, task } of sample.slice(0, Number(process.env.LIMIT || sample.length))) {
    const filename = resolve(root, index + '.json')
    const body = readFileSync(`.work/eval/${index}.mp4`)
    if (existsSync(filename)) {
      const prev = JSON.parse(readFileSync(filename, 'utf8'))
      if (prev.video !== hash(body) || prev.task !== task || prev.code !== hash(code))
        throw Error('Use a new DEVICE_DIR for the changed input or app.')
      continue
    }
    files['/clip.mp4'] = ['video/mp4', body]
    await page.evaluate((value) => {
      window.task = value
    }, task)
    await page.click('#run')
    const { inputs, receipts } = await page.evaluate(() => window.trial)
    const frames = inputs.map((b64, i) => {
      const bytes = Buffer.from(b64, 'base64')
      writeFileSync(resolve(root, `${index}-${i}.webp`), bytes)
      return hash(bytes)
    })
    const record = {
      index,
      task,
      ...metadata(context),
      video: hash(body),
      code: hash(code),
      frames,
      receipts,
    }
    writeFileSync(filename, JSON.stringify(record, null, 2) + '\n')
    console.log(
      'Recorded',
      index,
      receipts.map((r) => r.elapsedMs),
    )
  }
} finally {
  await context?.close()
  server.close()
}

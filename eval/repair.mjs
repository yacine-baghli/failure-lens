/** Chrome Prompt API requests for the original five pairs or the new motion. */
import { readFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { bundle, serve, browser, start, metadata } from '../scripts/chrome.mjs'
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex')
const feedback = process.argv.includes('--feedback')
const lower = process.argv.includes('--lower')
const input = feedback ? 'revisions' : 'requests'
const root = resolve(process.env.REPAIR_DIR || '.work/repair/session', feedback ? 'feedback' : '.')
mkdirSync(root, { recursive: true })
const requests = JSON.parse(
  readFileSync('.work/repair/' + (lower ? 'lower-' : '') + input + '.json', 'utf8'),
)
const code = await bundle('src/device/client.ts')
const files = {
  '/': [
    'text/html',
    '<!doctype html><meta charset="utf-8"><button id="go">Inspect images</button><script src="/client.js"></script>',
  ],
  '/client.js': ['text/javascript', code],
}
const server = await serve(files)
let context
try {
  context = await browser()
  const page = await start(context, server)
  await page.evaluate(() => {
    document.querySelector('#go').onclick = () => {
      window.result = Device.requestDevice(
        [{ ...window.promptSpec, image: 'pair.webp' }],
        '',
        () => {},
        AbortSignal.timeout(480000),
        async () => [await (await fetch('/pair.webp')).blob()],
      )
    }
  })
  for (const { tag, version, repetition, job } of requests) {
    const path = resolve(root, [tag, repetition, version].join('.') + '.json')
    const frame = readFileSync('public/' + job.image)
    const spec = { tag, version, repetition, frame: hash(frame), code: hash(code) }
    if (existsSync(path)) {
      const prior = JSON.parse(readFileSync(path, 'utf8'))
      for (const [k, v] of Object.entries(spec)) assert.equal(prior[k], v)
      const { raw, elapsedMs, ...saved } = prior.receipt
      assert.deepEqual(saved, job)
      continue
    }
    files['/pair.webp'] = ['image/webp', frame]
    await page.evaluate(({ text, schema }) => {
      window.promptSpec = { text, schema }
    }, job)
    await page.click('#go')
    const [response] = await page.evaluate(() => window.result)
    const receipt = { ...response, image: job.image }
    const run = { ...metadata(context), ...spec, receipt }
    writeFileSync(path, JSON.stringify(run, null, 2) + '\n')
    console.log(repetition, tag, version, receipt.elapsedMs, receipt.raw.slice(0, 380))
  }
} finally {
  await context?.close()
  server.close()
}

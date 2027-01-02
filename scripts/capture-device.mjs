/** Optional reproduction. Run only with an existing, isolated Chrome test profile.
 * Receipts stay in .work until explicitly reviewed. No uploads or Gemini API key. */
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createHash } from 'node:crypto'
import { browser, metadata, bundle, serve, start, dir } from './chrome.mjs'
const code = await bundle('src/device/client.ts')
const pageHtml = `<!doctype html><meta charset="utf-8"><button id="capture">Run local prompts</button><script src="/client.js"></script>
<script>
document.querySelector('#capture').onclick=()=>{
 window.captured=Device.capture(s=>console.log(s),AbortSignal.timeout(720000))
}
</script>`
const files = { '/': ['text/html', pageHtml], '/client.js': ['text/javascript', code] }
const frames = {}
for (const id of [1725, 1998]) {
  const file = `field/${id}.webp`
  const bytes = readFileSync('public/' + file)
  frames[file] = createHash('sha256').update(bytes).digest('hex')
  files['/' + file] = ['image/webp', bytes]
}
const server = await serve(files)
let context
try {
  context = await browser()
  const page = await start(context, server)
  await page.click('#capture')
  const receipts = await page.evaluate(() => window.captured)
  const record = { ...metadata(context), frames, receipts }
  const dest = resolve(dir, 'record-' + Date.now() + '.json')
  writeFileSync(dest, JSON.stringify(record, null, 2) + '\n')
  console.log(dest)
  for (const r of receipts) console.log(r.elapsedMs, r.raw.slice(0, 325))
} finally {
  await context?.close()
  server.close()
}

// Record the shipping app. The optional --model pass uses installed Google
// Chrome with a real on-device model. No generated answers or mock responses.
import { chromium } from 'playwright'
import { mkdirSync, existsSync, writeFileSync, readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { createApp } from '../dist/server/app.js'
import { browser as installed } from '../scripts/chrome.mjs'

const dir = '.work/demo/screen'
mkdirSync(dir, { recursive: true })
const withModel = process.argv.includes('--model')
const motion = process.argv.includes('--motion')
delete process.env.GEMINI_API_KEY
const app = await createApp()
const server = app.listen(0, '127.0.0.1')
await new Promise((ok) => server.once('listening', ok))
const url = 'http://127.0.0.1:' + server.address().port + '/'
const scale = 2
const opts = {
  viewport: { width: 1280, height: 768 },
  deviceScaleFactor: scale,
  reducedMotion: 'reduce',
  locale: 'en-US',
}
const browser = withModel ? null : await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
const context = withModel ? await installed(opts) : await browser.newContext(opts)
const page = context.pages()[0] ?? (await context.newPage())
const errors = []
page.on('pageerror', (err) => errors.push(err.message.slice(0, 200)))
page.setDefaultTimeout(16000)
const button = (name) => page.getByRole('button', { name, exact: true })
const $ = (css) => page.locator(css).first()
const rects = {}
const selectors = {
  lab: '.lab-instrument',
  stage: '.twin-frame',
  instrument: '.lab-viewport',
  theme: '.model-link',
  open: '.switch-reward button:first-child',
  fixed: '.switch-reward button:nth-child(2)',
  left: '.arm-title:first-child',
  right: '.arm-title:nth-child(2)',
  counts: '.trial-pairs',
  score: '.arm-title:first-child .arm-score',
  next: '.inspect-link',
  cta: '.perturb .do-lab',
  change: '.intervention',
  lag: '.delay-adjust',
  telemetry: '.run-telemetry',
  reason: '.hypothesis',
  opening: '.run-telemetry span:nth-child(2)',
  still: '.run-telemetry span:nth-child(3)',
  play: '.play-toggle',
  inspect: '.inspector',
  layout: '.layout',
  mode: '.mode.active',
  img: '.viewer',
  track: '.timeline',
  audit: '.audit-view',
  test: '.intro .primary',
  prompt: '.rule-input textarea',
  dialog: '.dialog-body',
  checks: '.reward-values',
  recorded: '.check-replay summary',
  train: '.dialog .actions .primary',
  select100: '.device-tabs button:first-child',
  select500: '.device-tabs button:nth-child(2)',
  request: '.device-control button:first-child',
  download: '.rule-sheet>div:nth-child(2) .device-link',
  data: '.check-replay .device-link',
  report: '.frame-observation',
  vote: '.frame-results',
  run1: '.repeat-runs button:nth-of-type(1)',
  run2: '.repeat-runs button:nth-of-type(2)',
  run5: '.repeat-runs button:nth-of-type(5)',
  reveal: '.challenge-actions .secondary',
  board: '.repair-desk',
  choice: '.proposal-test .primary',
  back: '.try-feedback',
  reply: '.pick-result:last-of-type .primary',
  suite: '.repair-downloads button:last-child',
  totals: '.score-readout',
  checker: '.witness-explain',
  map: '.maps',
}
async function snap(name, wait = 120) {
  await page.mouse.move(2, 6)
  await page.waitForTimeout(wait)
  await page.evaluate(() => document.fonts.ready)
  const list = await page.evaluate(
    (selectors) =>
      Object.fromEntries(
        Object.entries(selectors).map(([key, query]) => {
          const r = document.querySelector(query)?.getBoundingClientRect()
          return [key, r ? [r.x, r.y, r.width, r.height] : null]
        }),
      ),
    selectors,
  )
  rects[name] = list
  await page.screenshot({ path: `${dir}/${name}.png`, animations: 'disabled' })
  console.log(name)
}
async function state() {
  await $('.lab-instrument[aria-busy=false] .stage.mode-3d').waitFor()
  await page.evaluate(() => window.scrollTo(0, 0))
}
async function clickAndFit(name) {
  await button(name).click()
  await state()
}
async function movie(name, frames, start = 0, end = 1.6) {
  const folder = dir + '/' + name
  mkdirSync(folder, { recursive: true })
  const seek = page.getByLabel('Experiment time')
  for (let i = 0; i < frames; i++) {
    const path = folder + '/' + String(i).padStart(4, '0') + '.jpg'
    if (existsSync(path) && !process.argv.includes('--refresh')) continue
    const value = +(start + ((end - start) * i) / (frames - 1)).toFixed(3)
    await seek.evaluate((el, t) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, String(t))
      el.dispatchEvent(new Event('input', { bubbles: true }))
    }, value)
    await page.waitForFunction(
      (t) => document.querySelector('.elapsed').textContent.includes(t.toFixed(3)),
      value,
    )
    await page.screenshot({ path, type: 'jpeg', quality: 96, animations: 'disabled' })
    if (i % 12 === 0) console.log(name, i, frames)
  }
}
async function saveDownload(file, locator) {
  const got = page.waitForEvent('download')
  await locator.click()
  await (await got).saveAs(dir + '/' + file)
}
async function repairSession() {
  await page.goto(url + '#repair')
  const score = async (n) => {
    await $('.score-readout strong').waitFor()
    assert.equal(await $('.score-readout strong').textContent(), String(n))
    await page.locator('.witness img').evaluate((im) => im.decode())
  }
  const center = async (q) => $(q).evaluate((el) => el.scrollIntoView({ block: 'center' }))
  await score(191)
  await snap('puzzle')
  await button('Gemini’s pick').click()
  await button('Apply suggestion').waitFor()
  await center('.pick-result')
  await snap('height')
  await button('Apply suggestion').click()
  await score(11)
  await snap('almost')
  await button('Gemini’s pick').click()
  await $('.try-feedback').waitFor()
  await center('.pick-result')
  await snap('refused')
  await $('.try-feedback').click()
  await button('Apply revision').waitFor()
  await button('Apply revision').evaluate((el) =>
    el.closest('.pick-result').scrollIntoView({ block: 'center' }),
  )
  await snap('spike')
  await button('Apply revision').click()
  await score(0)
  assert.equal(new URL(page.url()).hash, '#repair/72')
  await snap('perfect')
  await page.evaluate(() => window.scrollTo({ top: document.body.scrollHeight }))
  await snap('cleared')
  await saveDownload('check_trials.py', button('Python tests'))
  await saveDownload('distance_reward.py', button('Reward.py'))
}
async function reward() {
  await $('.model-link').click()
  await $('.check-replay summary').waitFor()
  await snap('sheet')
  if (withModel) {
    const run = button('Run on this device')
    await run.waitFor()
    await snap('device')
    const started = Date.now()
    await run.click()
    await $('.device-wait').waitFor()
    await snap('working')
    await page.getByText('Chrome · live result', { exact: true }).waitFor({ timeout: 105000 })
    const elapsedMs = Date.now() - started
    await snap('result')
    await page.getByText('Inspect the prompt and raw response').click()
    const raw = await $('.receipt-entry pre').textContent()
    writeFileSync(
      dir + '/live.json',
      JSON.stringify({ raw, elapsedMs, created: new Date().toISOString() }, null, 2),
    )
    console.log(raw, elapsedMs)
    await page.getByText('Inspect the prompt and raw response').click()
  }
  await button('100 ms').click()
  await snap('short')
  assert.match(await $('.check-replay').innerText(), /12 \/ 14/)
  await button('500 ms').click()
  assert.match(await $('.check-replay').innerText(), /14 \/ 14/)
  await snap('fixed')
  await saveDownload('reward.py', button('Download reward.py'))
  await $('.check-replay summary').click()
  await $('.dialog').evaluate((el) => {
    el.scrollTop = el.scrollHeight
  })
  await snap('tests')
  await saveDownload('test_reward.py', button('Python tests'))
  await $('.check-replay summary').click()
  await snap('restored')
  await clickAndFit('Train B')
}
try {
  if (!withModel) await repairSession()
  if (!process.argv.includes('--repair')) {
    await page.goto(url)
    await state()
    if (!withModel) {
      await snap('lab')
      if (motion) await movie('motion', 83)
      await button('Inspect this pair').click()
      await $('.viewer .stage.mode-3d').waitFor()
      await snap('inspect')
      await button('Test reward fix').click()
      await $('.audit-view').waitFor()
      await snap('audit')
      await button('Reward lab').click()
      await state()
    }
    await clickAndFit('Open over tray')
    assert.match(await $('.trial-state:nth-child(2)').innerText(), /in flight/i)
    await snap('naive')
    await reward()
    await state()
    await snap('wins')
    await clickAndFit('Add 180 ms of lag')
    assert.match(await $('.test-pass:nth-child(2)').innerText(), /16/)
    await snap('lag')
    if (motion) await movie('delay', 53, 0.686, 1.6)
    await clickAndFit('Retrain at 220 ms')
    assert.match(await $('.run-telemetry').innerText(), /550/)
    await snap('trained')
    if (motion) await movie('retrained', 71, 0.215, 1.6)
    await button('Field test').click()
    await button('B only').click()
    await $('.repeat-runs').waitFor()
    await $('.frame-observation').evaluate((el) => el.scrollIntoView({ block: 'center' }))
    for (const n of [1, 2, 3, 4, 5]) {
      await button('View run ' + n).click()
      await snap('vote' + n)
    }
  }
  assert.deepEqual(errors, [])
  const file = dir + '/rects.json'
  const prior = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {}
  writeFileSync(file, JSON.stringify({ ...prior, ...rects }, null, 2))
} finally {
  await context.close()
  await browser?.close()
  server.close()
}

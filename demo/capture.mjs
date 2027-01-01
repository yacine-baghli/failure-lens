// Capture a real, key-free workspace at 2× resolution. Each animated frame
// uses the same seek input as a viewer. No model replies or UI are simulated.
import { chromium } from 'playwright'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import assert from 'node:assert/strict'
import { createApp } from '../dist/server/app.js'

const dir = '.work/demo/shots'
await mkdir(dir, { recursive: true })
const cues = JSON.parse(await readFile('.work/demo/timing.json', 'utf8'))
const length = (key) => cues.find((c) => c.key === key).frames
const motion = process.argv.includes('--motion')
const scale = 2
delete process.env.GEMINI_API_KEY
const app = await createApp()
const server = app.listen(0, '127.0.0.1')
await new Promise((resolve) => server.once('listening', resolve))
const browser = await chromium.launch()
const page = await browser.newPage({
  viewport: { width: 1280, height: 1300 },
  deviceScaleFactor: scale,
  locale: 'en-US',
  reducedMotion: 'reduce',
})
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
const button = (name) => page.getByRole('button', { name, exact: true })
const seek = page.getByLabel('Seek rollout', { exact: true })
const controls = page.locator('.viewer video')
const selectors = {
  brand: '.brand',
  intro: '.intro',
  layout: '.layout',
  player: '.playback',
  viewer: '.viewer',
  inspector: '.inspector',
  map: '.map-view',
  modes: '.mode-list',
  selected: '.mode.active',
  early: '.mode-list .mode:nth-child(2) .mode-header',
  evidence: '.evidence-bar',
  compare: '.compare-button',
  clips: '.rollout-strip',
  dialog: '.dialog',
  pair: '.compare-grid',
  compareArea: '.compare-criteria',
  scores: '.score-row',
  audit: '.audit-view',
  rules: '.rules',
  test: '.test-body',
  testButton: '.tests .primary',
  stressButton: '.stress-open',
  stress: '.stress-detail',
  rates: '.stress-head .switcher',
  stressTable: '.stress-table',
  lesson: '.lesson.current',
  tests: '.lesson-tests',
  python: '.code-block',
  download: '.actions .primary',
  method: '.method-list',
  metrics: '.eval-metrics',
  evaluation: '.eval-detail',
  source: '.eval-source',
  evaluationHeading: '.learn h1',
  errorButton: '.eval-detail .filters button:nth-child(2)',
  tryButton: '.run-actions .primary',
  tabs: '.pane-tabs',
  chart: '.timeline',
}
const rects = {}
async function settle() {
  await page.mouse.move(0, 0)
  await page.evaluate(async () => {
    await document.fonts.ready
    await Promise.all(Array.from(document.images).map((i) => i.decode().catch(() => {})))
  })
  await page.waitForTimeout(90)
}
async function workspace(id) {
  await page.goto('http://127.0.0.1:' + server.address().port + '/#' + id)
  await page.locator('.viewer video[src*="/' + id + '/1.mp4"]').waitFor()
  await page.waitForFunction(() => {
    const v = document.querySelector('.viewer video')
    return v?.readyState >= 2 && !v.seeking
  })
  const simulation = page.locator('.evidence-bar button')
  if (!(await simulation.innerText()).includes('Simulation checks')) {
    await simulation.click()
    await button('Compare with simulator checks').click()
    await page.getByText('Simulation checks', { exact: false }).first().waitFor()
  }
  await settle()
}
async function still(name) {
  await settle()
  rects[name] = await page.evaluate(
    (sels) =>
      Object.fromEntries(
        Object.entries(sels).flatMap(([key, selector]) => {
          const el = document.querySelector(selector)
          if (!el) return []
          const { x, y, width, height } = el.getBoundingClientRect()
          return [[key, [x + scrollX, y + scrollY, width, height]]]
        }),
      ),
    selectors,
  )
  await page.screenshot({ path: dir + '/' + name + '.png', fullPage: true, animations: 'disabled' })
  await writeFile(dir + '/rects.json', JSON.stringify(rects, null, 2))
  console.log('Captured', name)
}
async function frame(range, value, videos) {
  await range.evaluate((el, time) => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
    setter.call(el, String(time))
    el.dispatchEvent(new Event('input', { bubbles: true }))
  }, value)
  await videos.evaluateAll(async (els, t) => {
    const ready = () =>
      els.every((v) => v.readyState >= 2 && !v.seeking && Math.abs(v.currentTime - t) < 0.016)
    for (let n = 0; n < 120; n++) {
      await new Promise(requestAnimationFrame)
      if (ready()) return
    }
    throw Error('Could not seek to ' + t + ': ' + els.map((v) => v.currentTime))
  }, value)
}
async function sequence(name, count, first, last, selector = '.layout', together = false) {
  if (!motion) return
  const range = together ? page.getByLabel('Shared time in seconds') : seek
  const vs = together ? page.locator('.compare-grid video') : controls
  await settle()
  const box = await page.locator(selector).boundingBox()
  const clip = {
    x: Math.floor(box.x) - 3,
    y: Math.floor(box.y) - 3,
    width: Math.ceil(box.width) + 7,
    height: Math.ceil(box.height) + 7,
  }
  for (let j = 0; j < count; j++) {
    const path = dir + '/' + name + '-' + String(j).padStart(3, '0') + '.jpg'
    if (existsSync(path) && !process.argv.includes('--refresh')) continue
    const t = Math.round((first + ((last - first) * j) / (count - 1)) * 100) / 100
    await frame(range, t, vs)
    await page.screenshot({ path, type: 'jpeg', quality: 96, clip })
  }
  console.log(name, count, 'frames')
}
try {
  await workspace('place')
  await still('map')
  await button('Compare rollouts').click()
  await page.locator('.compare-grid video').nth(1).waitFor()
  await frame(page.getByLabel('Shared time in seconds'), 6, page.locator('.compare-grid video'))
  await still('control')
  await page.keyboard.press('Escape')
  await page.locator('.mode-header').filter({ hasText: 'Early drop' }).click()
  await frame(seek, 4.85, controls)
  await still('drop')
  for (const id of ['sort', 'drawer']) {
    await workspace(id)
    await still(id)
  }
  await workspace('place')
  await page.locator('.evidence-bar button').click()
  await still('source')
  await page.keyboard.press('Escape')
  await button('Reward audit').click()
  await button('Original reward function').click()
  await still('audit')
  await button('Original reward function').click()
  await button('Test fix on 6 rollouts').click()
  await still('replay')
  await button('Stress-test on 8 new variations').click()
  await page.locator('.pulse-box').waitFor()
  await still('pulse')
  await button('120 Hz').click()
  await still('dense')
  await page.keyboard.press('Escape')
  await button('Curriculum').click()
  await still('lesson')
  await button('Test check').click()
  await still('lesson-test')
  await button('View Python').click()
  await page.locator('.code-block').evaluate((el) => {
    el.scrollTop = el.scrollHeight
  })
  await still('python')
  const downloaded = page.waitForEvent('download')
  await button('Download .py').click()
  await (await downloaded).saveAs('.work/demo/success.py')
  await page.keyboard.press('Escape')
  await button('Method').click()
  await still('method')
  await button('Evaluation').click()
  await page.locator('tbody tr').first().waitFor()
  await still('evaluation')
  await button('Errors').click()
  await still('errors')
  if (motion) {
    await workspace('place')
    await sequence('hover', length('hover'), 0.6, 4.55, '.playback')
    await sequence('perfect', length('perfect'), 4.58, 5.98, '.playback')
    await button('Compare rollouts').click()
    await sequence('control', length('control'), 0.4, 5.98, '.compare-grid', true)
    await page.keyboard.press('Escape')
    await page.locator('.mode-header').filter({ hasText: 'Early drop' }).click()
    await sequence('drop', length('drop'), 2.63, 5.98)
    for (const [name, start] of [
      ['sort', 1.22],
      ['drawer', 2.1],
    ]) {
      await workspace(name)
      await sequence(name, length(name), start, 5.98)
    }
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
  server.close()
}

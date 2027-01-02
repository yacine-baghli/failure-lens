/** Optional end-to-end test with an installed local model, no downloading. */
import { browser, dir } from './chrome.mjs'
import { expect } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
const target = process.env.TARGET || 'http://127.0.0.1:4188/'
const context = await browser()
const captured = []
try {
  const page = context.pages()[0]
  page.setDefaultTimeout(30000)
  await page.setViewportSize({ width: 1440, height: 960 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  page.on('pageerror', (err) => console.error('Error', err.message.slice(0, 140)))
  page.on('request', (r) => {
    if (r.method() !== 'GET') captured.push(r.method())
  })
  const by = (name) => page.getByRole('button', { name, exact: true })
  const waitFor = async (loc) => {
    await Promise.race([
      expect(loc).toBeVisible({ timeout: 105000 }),
      page
        .locator('.device-control [role=alert]')
        .first()
        .waitFor({ timeout: 110000 })
        .then(async () => {
          throw Error(await page.locator('.device-control [role=alert]').first().innerText())
        }),
    ])
  }
  await page.goto(target)
  await page.locator('.model-link').click()
  await expect(by('Run on this device')).toBeVisible()
  const input = page.getByLabel('Task specification', { exact: true })
  await input.fill((await input.inputValue()).replace('500 ms', '600 ms'))
  await by('Run on this device').click()
  await waitFor(page.getByText('Chrome · live result', { exact: true }))
  await page.screenshot({ path: resolve(dir, 'live-reward.png') })
  await page.getByText('Inspect the prompt and raw response').click()
  console.log('Fresh proposal', await page.locator('.receipt-entry pre').first().innerText())
  await by('Train B').click()
  await expect(page.locator('.arm-title').last()).toContainText('Chrome')
  console.log('Live training', await page.locator('.win-count').last().innerText())
  await by('Field test').click()
  await by('B only').click()
  await by('Rerun both frames').click()
  await waitFor(by('See saved run'))
  console.log('Fresh narrow calls', await page.locator('.frame-results h3').allTextContents())
  await page.locator('.frame-observation').screenshot({ path: resolve(dir, 'live-jaws.png') })
  await by('Upload rollouts').click()
  await by('Video review').click()
  await page.locator('input[type=file]').setInputFiles('public/field/1998.mp4')
  await page
    .getByPlaceholder('e.g. Place the cube in the tray and let go.')
    .fill('Place the cup on the yellow dish')
  await by('Open video review').click()
  await by('Complete').click()
  await by('Check both views').click()
  await waitFor(page.locator('.model-votes'))
  await page.screenshot({ path: resolve(dir, 'live-video.png') })
  const download = page.waitForEvent('download')
  await by('Export review').click()
  const data = JSON.parse(readFileSync(await (await download).path(), 'utf8'))
  expect(data.episodes[0].model.receipts.length).toBe(2)
  expect(data.episodes[0].model.origin).toBe('live')
  expect(data.episodes[0].success).toBe(true)
  console.log(
    'Fresh video votes',
    data.episodes[0].model.receipts.map((r) => JSON.parse(r.raw).verdict),
  )
  await by('Close').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  // Compare the late cube and the lowered closed grip. Use a fresh
  // multimodal request on each and verify the simulator gates every answer.
  for (const [route, shot] of [
    ['18', 'live-repair.png'],
    ['72/lower', 'live-lower.png'],
  ]) {
    await page.goto(new URL('#repair/' + route, target).href)
    if (route.endsWith('/lower')) await page.locator('.lower').waitFor()
    await by('Gemini’s pick').click()
    await expect(page.locator('.proposal-text').first()).toContainText('saved')
    await by('Try on this device').click()
    await waitFor(page.getByText('Chrome · live', { exact: true }))
    console.log('Live test', await page.locator('.pick-result h3').allTextContents())
    if (await by('Send rejection back').isVisible()) {
      await by('Send rejection back').click()
      await waitFor(page.getByText('Chrome · live · revision', { exact: true }))
      console.log(
        'Live correction',
        await page.locator('.pick-result').last().locator('h3').allTextContents(),
      )
    }
    await page.locator('.advice').screenshot({ path: resolve(dir, shot) })
    for (const row of await page.locator('.proposal-test').all()) {
      const rejected = (await row.locator('h3').textContent()).includes('Rejected')
      await expect(row.locator('button')).toHaveCount(rejected ? 0 : 1)
    }
  }
  expect(captured).toEqual([])
  console.log('Passed on-device smoke test')
} finally {
  await context.close()
}

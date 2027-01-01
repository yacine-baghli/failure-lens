// Exercise the production server with a real, configured local key. No
// Gemini requests are allowed. Never inherit cloud bucket settings here.
import { once } from 'node:events'
import assert from 'node:assert/strict'
import { chromium, webkit } from 'playwright'
if (!process.env.GEMINI_API_KEY) throw Error('Set a server-only key before this optional test.')
delete process.env.RUN_LIMIT_BUCKET
delete process.env.K_SERVICE
process.env.RUN_LIMIT_TOTAL = '0'
process.env.RUN_LIMIT_PER_DAY = '0'
const { createApp } = await import('../dist/server/app.js')
const app = await createApp()
// The client must not inherit a key, and this run cannot contact Gemini
// even if allowance enforcement changes. Enabled status was read at startup.
delete process.env.GEMINI_API_KEY
const server = app.listen(0, '127.0.0.1')
await once(server, 'listening')
const url = 'http://127.0.0.1:' + server.address().port + '/'
try {
  for (const engine of [chromium, webkit]) {
    const browser = await engine.launch()
    try {
      for (const width of [320, 960, 1440]) {
        const page = await browser.newPage({ viewport: { width, height: 890 } })
        page.setDefaultTimeout(7000)
        const errors = []
        page.on('pageerror', (err) => errors.push(err.message))
        const click = (name) => page.getByRole('button', { name, exact: true }).click()
        const reject = async (action) => {
          const response = page.waitForResponse((r) => r.url() === url + 'api/analyze')
          await click(action)
          assert.equal((await response).status(), 429)
          const alert = page.getByRole('alert')
          await alert.waitFor()
          // The second browser reaches the six-attempt connection limit.
          assert.match(
            await alert.innerText(),
            engine === chromium ? /allowance/ : /limit for this connection/,
          )
        }
        await page.goto(url)
        await page.getByRole('button', { name: 'Run with Gemini' }).waitFor()
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0)
        const source = await page.locator('.viewer video').getAttribute('src')
        await reject('Run with Gemini')
        assert.equal(await page.locator('.viewer video').getAttribute('src'), source)
        await click('Dismiss error')
        await page.locator('.dark-btn').click()
        await click('Load a sample log')
        await reject('Analyze with Gemini')
        await click('Reopen')
        await click('Local checks')
        await click('Run checks')
        await page.locator('.signals').waitFor()
        assert.match(await page.locator('.signals').innerText(), /gap_mm/)
        assert.equal(await page.getByRole('alert').count(), 0)
        assert.deepEqual(errors, [])
        console.log(
          engine.name(),
          width,
          'HTTP 429 retained example, recovered uploaded draft and ran locally',
        )
        await page.close()
      }
    } finally {
      await browser.close()
    }
  }
} finally {
  server.closeAllConnections()
  server.close()
}

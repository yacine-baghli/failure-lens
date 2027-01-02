import { readFileSync, readdirSync, existsSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { createServer } from 'node:http'
import { chromium } from '@playwright/test'
import { build } from 'vite'

export const dir = resolve('.work/on-device')
const profile = resolve(dir, 'stable-test')
mkdirSync(dir, { recursive: true })
const options = process.env.CHROME_PATH
  ? { executablePath: resolve(process.env.CHROME_PATH) }
  : { channel: 'chrome' }
export async function browser(view = {}) {
  return await chromium.launchPersistentContext(profile, {
    ...options,
    ...view,
    headless: true,
    env: { ...process.env, HOME: dir, CFFIXED_USER_HOME: dir },
    // Playwright's pinned Chromium defaults disable OptimizationHints (also disables Nano).
    ignoreDefaultArgs: [
      '--disable-features=AvoidUnnecessaryBeforeUnloadCheckSync,DestroyProfileOnBrowserClose,HttpsUpgrades,HttpsFirstBalancedModeAutoEnable,LensOverlay,MediaRouter,PaintHolding,SuppressFullscreenFromUnfocusedView,ThirdPartyStoragePartitioning,AvoidCorsURLLoaderRestartOnRedirect,TcpPortRandomizationWin,OptimizationHints,NetworkTimeServiceQuerying,AimEnabled,PreconnectToSearch,msForceBrowserSignIn,msEdgeUpdateLaunchServicesPreferredVersion',
      '--disable-background-networking',
      '--disable-component-update',
    ],
  })
}
export function metadata(context) {
  const base = resolve(profile, 'OptGuideOnDeviceModel')
  const models = existsSync(base)
    ? readdirSync(base)
        .map((name) => resolve(base, name, 'manifest.json'))
        .filter(existsSync)
        .map((p) => JSON.parse(readFileSync(p, 'utf8')).BaseModelSpec)
    : []
  return {
    api: 'Chrome Prompt API',
    browser: context.browser().version(),
    models,
    created: new Date().toISOString(),
  }
}
export async function bundle(entry) {
  const result = await build({
    configFile: false,
    publicDir: false,
    logLevel: 'error',
    build: { write: false, lib: { entry, name: 'Device', formats: ['iife'] } },
  })
  const product = Array.isArray(result) ? result[0] : result
  const { code } = product.output.find((it) => it.type === 'chunk')
  return code
}
export async function serve(files) {
  const server = createServer((req, res) => {
    if (!Object.hasOwn(files, req.url)) {
      res.writeHead(404)
      res.end()
      return
    }
    const [type, body] = files[req.url]
    res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store' })
    res.end(body)
  })
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
  return server
}
export async function start(context, server) {
  const page = context.pages()[0]
  page.on('console', (m) => {
    if (m.type() === 'log') console.log(m.text())
  })
  await page.goto('http://127.0.0.1:' + server.address().port)
  const state = await page.evaluate(() => Device.availability())
  console.log('Chrome Prompt API', state)
  if (
    state !== 'available' &&
    !(state === 'downloadable' && process.argv.includes('--allow-model-download'))
  )
    throw Error(
      'Use a desktop Google Chrome build with on-device AI enabled. To let Chrome download its model, pass --allow-model-download.',
    )
  return page
}

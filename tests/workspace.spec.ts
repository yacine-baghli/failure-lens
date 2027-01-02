import { test, expect, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
const film = JSON.parse(readFileSync('src/film.json', 'utf8'))

const simulator = async (page: Page) => {
  const button = page.locator('.evidence-bar button')
  await expect(button).toBeVisible()
  if ((await button.innerText()).includes('Saved')) {
    await button.click()
    await page.getByRole('button', { name: 'Compare with simulator checks' }).click()
  }
  await expect(button).toContainText('Simulation checks')
}
const open = async (page: Page) => {
  await page.goto('./#place')
  await expect(page.getByRole('heading', { name: /Pick & place/ })).toBeVisible()
  await simulator(page)
  await expect(page.locator('.viewer video')).toHaveJSProperty('readyState', 4, { timeout: 12000 })
}
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
test('scrub chart, toggle annotations, play from the beginning and inspect another failure', async ({
  page,
}) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await open(page)
  await expect(page.locator('.target')).toContainText('No release')
  await button(page, 'Hide annotations').click()
  await expect(page.locator('.target')).toHaveCount(0)
  await button(page, 'Show annotations').click()
  await button(page, 'Play').click()
  await expect(button(page, 'Pause')).toBeVisible()
  await expect
    .poll(() => page.locator('.viewer video').evaluate((v) => (v as HTMLVideoElement).currentTime))
    .toBeLessThan(2)
  await button(page, 'Pause').click()
  await page.locator('.plot').click({ position: { x: 310, y: 45 } })
  const current = await page
    .locator('.viewer video')
    .evaluate((v) => (v as HTMLVideoElement).currentTime)
  expect(current).toBeGreaterThan(1)
  expect(current).toBeLessThan(4)
  await page.locator('.mode-header').filter({ hasText: 'Early drop' }).click()
  await expect(page.locator('.roll-jump')).toContainText('03')
  await expect(page.locator('.mode-detail')).toContainText('lands')
  await page.locator('.mode-detail button').first().click()
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible()
  await button(page, 'Next rollout').click()
  await expect(page.locator('.roll-jump')).toContainText('04')
  await button(page, 'Previous rollout').click()
  await button(page, 'Passed').click()
  await expect(page.locator('.rollout-tile')).toHaveCount(2)
  await page.locator('.rollout-tile').last().click()
  await expect(page.locator('.outcome')).toHaveText('Passed')
  expect(errors).toEqual([])
})

test('reward replay preserves the positive controls and exports runnable Python', async ({ page }) => {
  await open(page)
  await button(page, 'Reward audit').click()
  await expect(page.locator('.score-row')).toContainText('0.09')
  await button(page, 'Original reward function').click()
  await expect(page.locator('.audit-view pre')).toContainText('exp(')
  await button(page, 'Test fix on 6 rollouts').click()
  await expect(page.locator('.test-summary')).toContainText('2 → 0')
  await expect(page.locator('.test-table button')).toHaveCount(6)
  await button(page, 'View Python').click()
  await expect(page.locator('.code-block')).toContainText('def reward(rows):')
  const download = page.waitForEvent('download')
  await button(page, 'Download .py').click()
  const file = await download
  expect(file.suggestedFilename()).toBe('reward.py')
  expect(readFileSync(await file.path(), 'utf8')).toContain('def success(rows):')
  await page.keyboard.press('Escape')
  await button(page, 'Curriculum').click()
  await button(page, 'Test check').click()
  await expect(page.locator('.lesson-tests')).toContainText('2 / 6')
  await page.locator('.lesson-header').last().click()
  await expect(page.locator('.lesson-detail')).toContainText('Jitter')
  await button(page, 'View Python').click()
  await expect(page.locator('.code-block')).toContainText('def success')
  await expect(page.locator('.code-block')).not.toContainText('def reward')
})

test('accepts the sample, exports a full report and rejects invalid JSON', async ({ page }) => {
  await open(page)
  await button(page, 'Upload rollouts').click()
  const local = button(page, 'Local checks')
  if (await local.count()) await local.click()
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('[bad') })
  await button(page, 'Continue').click()
  await expect(page.getByRole('alert')).toContainText('parse')
  await button(page, 'Load a sample log').click()
  await button(page, 'Run checks').click()
  await expect(page.locator('.signals')).toContainText('gap_mm')
  await expect(page.locator('.mode-detail')).toContainText('gap_mm')
  await button(page, 'Export').click()
  const download = page.waitForEvent('download')
  await page.locator('.export-options button').first().click()
  const report = JSON.parse(readFileSync(await (await download).path(), 'utf8'))
  expect(report.report.usage.calls).toBe(0)
  expect(report.replay.map((r: { falseWin: boolean }) => r.falseWin)).toEqual([true, false])
  await button(page, 'Close').click()
})

test('evaluation and method have working navigation and review filters', async ({ page }) => {
  await page.goto('./#evaluation')
  await page.getByRole('button', { name: /Stanford HELM|Gemini API & HELM/ }).click()
  await expect(page.locator('tbody tr')).toHaveCount(24)
  await button(page, 'Errors').click()
  await expect(page.locator('tbody tr')).toHaveCount(3)
  await button(page, 'Review').click()
  await expect(page.locator('tbody tr')).toHaveCount(2)
  await button(page, 'Method').click()
  await button(page, 'Open this rollout').click()
  await expect(page.getByRole('heading', { name: /Pick & place/ })).toBeVisible()
})

test('local user-defined rule works without a label or reward', async ({ page }) => {
  await open(page)
  await button(page, 'Upload rollouts').click()
  const local = button(page, 'Local checks')
  if (await local.count()) await local.click()
  const data = [
    { t: 0, lifted: false },
    { t: 1, lifted: true },
  ]
  await page.locator('input[type=file]').setInputFiles({
    name: 'state.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(data)),
  })
  await button(page, 'Continue').click()
  await expect(page.getByLabel('Signal', { exact: true })).toHaveValue('lifted')
  await button(page, 'Run checks').click()
  await expect(page.locator('.outcome')).toHaveText('Passed')
  await expect(page.getByText('No failure events detected')).toBeVisible()
  await button(page, 'Reward audit').click()
  await expect(page.locator('.audit-view')).toContainText('No reward was recorded')
})

for (const width of [320, 390, 768, 945, 1280, 1600]) {
  test(`fits a ${width}px screen with operable controls`, async ({ page }) => {
    await page.setViewportSize({ width, height: 850 })
    await open(page)
    for (const tab of ['Failure map', 'Reward audit', 'Curriculum', 'Evaluation', 'Method']) {
      await button(page, tab).click()
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
        tab,
      ).toBe(0)
    }
  })
}

test('a sampling blind spot can be reproduced and exported as a test', async ({ page }) => {
  await open(page)
  await button(page, 'Test reward fix').click()
  await button(page, 'Stress-test on 8 new variations').click()
  await expect(page.locator('.stress-head')).toContainText('4 → 1')
  await expect(page.locator('.pulse-box')).toContainText('0 measured')
  await button(page, '120 Hz').click()
  await expect(page.locator('.stress-head')).toContainText('4 → 0')
  await expect(page.locator('.pulse-box')).not.toContainText('0 measured')
  const download = page.waitForEvent('download')
  await button(page, 'Download 120 Hz tests').click()
  const testScript = readFileSync(await (await download).path(), 'utf8')
  expect(testScript).toContain('def test_reward():')
  await page.locator('.stress-table button').nth(1).click()
  await expect(page.locator('.stress-detail')).toContainText('slower carry')
})

test('multiple local constraints combine dwell, terminal and ever checks on mobile', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 })
  await open(page)
  await page.locator('.dark-btn').click()
  if (await button(page, 'Local checks').count()) await button(page, 'Local checks').click()
  const data = [
    { t: 0, closed: 0, free: 1 },
    { t: 0.5, closed: 1, free: 0 },
    { t: 1, closed: 1, free: 0 },
  ]
  await page.locator('input[type=file]').setInputFiles({
    name: 'state.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(data)),
  })
  await button(page, 'Continue').click()
  await page.getByLabel('Timing', { exact: true }).selectOption('tail')
  await button(page, 'Add condition').click()
  await expect(page.getByLabel('Signal 2')).toHaveValue('free')
  await button(page, 'Add condition').click()
  await page.getByLabel('Timing 3').selectOption('ever')
  expect(await page.locator('dialog').evaluate((d) => d.scrollWidth - d.clientWidth)).toBe(0)
  await button(page, 'Run checks').click()
  await expect(page.locator('.outcome')).toHaveText('Failed')
  await expect(page.locator('.mode-detail')).toContainText('free measured 0')
  await page.locator('.run-actions .primary').click()
  await expect(page.locator('.inspector .panel-title')).toBeInViewport()
})

for (const [id, title, event, count] of [
  ['sort', 'Color sorting', 'Wrong object', 5],
  ['drawer', 'Drawer closure', 'Drawer rebound', 4],
] as const) {
  test(`${title} opens from a direct link and each clip plays with its annotations`, async ({
    page,
  }) => {
    await page.goto('./#' + id)
    await expect(page.getByRole('heading', { name: new RegExp(title) })).toBeVisible()
    await simulator(page)
    await expect(page.locator('.target')).toContainText(event)
    await expect(page.locator('.rollout-tile')).toHaveCount(count)
    for (let i = 0; i < count; ++i) {
      const video = page.locator('.viewer video')
      await page.locator('.rollout-tile').nth(i).click()
      await expect(video).toHaveAttribute(
        'src',
        new RegExp(`/${id}/${i + 1}\\.mp4(?:[?]v=[a-f0-9]+)?$`),
      )
      await expect(video).toHaveJSProperty('videoWidth', 1280, { timeout: 12000 })
      await expect(video).toHaveJSProperty('duration', 6)
      await button(page, 'Play').click()
      await expect
        .poll(() => video.evaluate((v) => (v as HTMLVideoElement).currentTime))
        .toBeLessThan(2)
      await button(page, 'Pause').click()
    }
    await button(page, 'Reward audit').click()
    await button(page, `Test fix on ${count} rollouts`).click()
    await expect(page.locator('.test-summary')).toContainText('2 → 0')
    await button(page, 'Stress-test on 8 new variations').click()
    await expect(page.locator('.stress-head')).toContainText('5 → 1')
    await button(page, '120 Hz').click()
    await expect(page.locator('.stress-head')).toContainText('5 → 0')
  })
}

test('synchronized comparison separates a false win from a matched placement', async ({ page }) => {
  await open(page)
  await button(page, 'Play').click()
  await button(page, 'Compare rollouts').click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toHaveAccessibleName('Same reward, different outcomes')
  await expect(dialog.getByRole('combobox')).toHaveValue('4')
  await expect(dialog.locator('.compare-scores b')).toHaveText(['1.00', '0.09', '1.00', '1.00'])
  await expect(dialog.locator('video')).toHaveCount(2)
  await expect(page.locator('.viewer video')).toHaveJSProperty('paused', true)
  const times = () =>
    dialog
      .locator('video')
      .evaluateAll((videos) => videos.map((v) => (v as HTMLVideoElement).currentTime))
  await button(page, 'Jump to 4.50s').click()
  await expect.poll(times).toEqual([4.5, 4.5])
  await button(page, 'Play both').click()
  await expect.poll(async () => Math.min(...(await times()))).toBeGreaterThan(4.65)
  await button(page, 'Pause both').click()
  await expect.poll(async () => Math.abs((await times()).reduce((a, b) => a - b))).toBeLessThan(0.02)
  await dialog.getByRole('combobox').selectOption('1')
  await expect(dialog).toHaveAccessibleName('Compare rollouts')
  await expect.poll(times).toEqual([6, 6])
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
})

test('comparison keeps local telemetry readable at phone width', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 })
  await open(page)
  await page.locator('.dark-btn').click()
  if (await button(page, 'Local checks').count()) await button(page, 'Local checks').click()
  await button(page, 'Load a sample log').click()
  await button(page, 'Run checks').click()
  await button(page, 'Compare rollouts').click()
  const modal = page.getByRole('dialog')
  await expect(modal.locator('.compare-log b')).toHaveText(['68', '0'])
  await modal.getByRole('slider').press('Home')
  await expect(modal.locator('.compare-log b')).toHaveText(['200', '200'])
  expect(await modal.evaluate((d) => d.scrollWidth - d.clientWidth)).toBe(0)
})

for (const width of [320, 1440]) {
  test(`captioned demo opens, seeks and opens the lab at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 850 })
    await page.goto('./#demo')
    const video = page.locator('.watch-screen video')
    await expect
      .poll(() => video.evaluate((v) => (v as HTMLVideoElement).duration), { timeout: 15000 })
      .toBeCloseTo(film.frames / film.fps, 1)
    const meta = await video.evaluate((v) => {
      const clip = v as HTMLVideoElement
      return [clip.videoWidth, clip.videoHeight, clip.textTracks[0].language]
    })
    expect(meta).toEqual([1920, 1080, 'en'])
    const cut = '?cut=' + film.revision
    expect((await video.getAttribute('src'))?.endsWith('demo-clean.mp4' + cut)).toBe(true)
    const mp4 = page.getByRole('link', { name: 'Subtitled MP4' })
    expect((await mp4.getAttribute('href'))?.endsWith('demo.mp4' + cut)).toBe(true)
    await expect(mp4).toHaveAttribute('download', 'Failure-Lens.mp4')
    for (const ext of ['srt', 'vtt']) {
      const link = page.getByRole('link', { name: `English subtitles (${ext.toUpperCase()})` })
      await expect(link).toHaveAttribute('download', `Failure-Lens.en.${ext}`)
      expect((await link.getAttribute('href'))?.endsWith(`demo.${ext}` + cut)).toBe(true)
    }
    const current = page.locator('.chapters button[aria-current]')
    await expect(current).toContainText('A drink of water')
    await button(page, 'Play the film').click()
    await expect(video).toHaveJSProperty('paused', false)
    await expect(video).toHaveJSProperty('controls', true)
    const caption = () =>
      video.evaluate((v) => {
        const track = (v as HTMLVideoElement).textTracks[0]
        const active = track.activeCues?.[0] as VTTCue | undefined
        return [track.mode, track.cues?.length, active?.text]
      })
    await expect
      .poll(caption)
      .toEqual(['showing', 47, 'Imagine you rely on a robot to bring you water.'])
    await expect
      .poll(() =>
        video.evaluate((v) => {
          const cues = (v as HTMLVideoElement).textTracks[0].cues!
          return (cues[cues.length - 1] as VTTCue).line
        }),
      )
      .toBe(width === 320 ? 39 : 'auto')
    await video.evaluate((v) => {
      const clip = v as HTMLVideoElement
      clip.currentTime = 7.5
    })
    await expect.poll(caption).toEqual(['showing', 47, 'it may never learn to let go.'])
    await page.locator('.chapters button').filter({ hasText: 'A perfect failure' }).click()
    await expect(current).toContainText('0:10')
    await expect.poll(caption).toEqual(['showing', 47, 'This robot got a perfect score 48 times.'])
    await page.locator('.chapters button').filter({ hasText: 'How Failure Lens works' }).click()
    await expect(current).toContainText('0:17')
    const definition = ['Failure Lens lets you test and fix', 'a robot’s scoring rules with Gemini.']
    await expect.poll(caption).toEqual(['showing', 47, definition[0]])
    await video.evaluate((v) => {
      const clip = v as HTMLVideoElement
      clip.currentTime = 20
    })
    await expect.poll(caption).toEqual(['showing', 47, definition[1]])
    await video.evaluate((v) => {
      const clip = v as HTMLVideoElement
      clip.pause()
      clip.textTracks[0].mode = 'disabled'
    })
    await page.locator('.chapters button').filter({ hasText: 'A slower gripper' }).click()
    await expect
      .poll(() => video.evaluate((v) => (v as HTMLVideoElement).currentTime))
      .toBeGreaterThan(60)
    await expect(video).toHaveJSProperty('paused', false)
    await expect(current).toContainText('A slower gripper')
    expect((await caption())[0]).toBe('disabled')
    await page.getByText('Read the transcript').click()
    await expect(page.locator('.watch-note details')).toContainText('bring you water')
    await expect(page.locator('.watch-note details')).toContainText(definition.join(' '))
    await expect(page.locator('.watch-note details')).toContainText('real robot')
    await expect(page.locator('.film-challenge')).toHaveAttribute('href', '#repair')
    await expect(page.getByRole('link', { name: 'Let the gripper move down' })).toHaveAttribute(
      'href',
      '#repair/72/lower',
    )
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0)
    await button(page, 'Try the experiment').click()
    await expect(page.locator('.win-count').last()).toContainText('48', { timeout: 20_000 })
  })
}

test('an edited reward changes the replay and exports but leaves the labels and original proposal fixed', async ({
  page,
}) => {
  await open(page)
  await button(page, 'Reward audit').click()
  await button(page, 'Edit fix').click()
  await button(page, 'Only check horizontal alignment').click()
  const modal = page.getByRole('dialog')
  await expect(modal.getByRole('status')).toContainText('0 → 2 mismatches')
  await expect(modal.locator('.edit-warning')).toContainText('01, 02')
  const goal = page.getByLabel('Goal value', { exact: true })
  await goal.fill('')
  await expect(modal.getByRole('alert')).toContainText('numeric target')
  await expect(button(page, 'Apply & test')).toBeDisabled()
  await goal.fill('.062')
  await button(page, 'Apply & test').click()
  await expect(page.locator('.test-summary')).toContainText('2 → 2')
  await expect(page.locator('.outcome')).toHaveText('Failed')
  await button(page, 'Compare rollouts').click()
  await expect(modal.locator('.compare-scores b')).toHaveText(['1.00', '1.00', '1.00', '1.00'])
  await page.keyboard.press('Escape')
  await button(page, 'Export').click()
  async function download(text: string) {
    const pending = page.waitForEvent('download')
    await modal.getByRole('button').filter({ hasText: text }).click()
    return readFileSync(await (await pending).path(), 'utf8')
  }
  const report = JSON.parse(await download('Full report'))
  expect(report.checkSource).toBe('manual')
  expect(report.report.audit.check).toHaveLength(5)
  expect(report.rewardCheck).toHaveLength(1)
  const revised = await download('Revised reward')
  const sample = report.batch.episodes[0].samples
  const result = spawnSync('python3', ['-'], {
    encoding: 'utf8',
    input: revised + '\nprint(reward(' + JSON.stringify(sample) + '))\n',
  })
  expect(result.status).toBe(0)
  expect(result.stdout.trim()).toBe('1.0')
  const regress = spawnSync('python3', ['-'], {
    encoding: 'utf8',
    input: await download('Reward regression tests'),
  })
  expect(regress.status).toBe(1)
  expect(regress.stdout).toContain('4/6 matched')
  await button(page, 'Close').click()
  await button(page, 'Edit fix').click()
  await button(page, 'Restore proposal').click()
  await button(page, 'Apply & test').click()
  await expect(page.locator('.test-summary')).toContainText('2 → 0')
  await expect(page.locator('.score-row')).toContainText('0.09')
})

test('a drawer shortcut can be rejected on mobile before applying changes', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 })
  await page.goto('./#drawer')
  await simulator(page)
  await button(page, 'Reward audit').click()
  await button(page, 'Edit fix').click()
  await button(page, 'Accept a single closed frame').click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('status')).toContainText('2 false successes')
  const number = dialog.getByLabel('Goal value', { exact: true })
  await expect(number).toHaveValue('0.005')
  expect(await number.evaluate((n) => n.clientWidth)).toBeGreaterThan(75)
  expect(await dialog.evaluate((d) => d.scrollWidth - d.clientWidth)).toBe(0)
  await button(page, 'Cancel').click()
  await expect(page.locator('.rule-head')).toContainText('Proposed fix')
  await button(page, 'Test fix on 4 rollouts').click()
  await expect(page.locator('.test-summary')).toContainText('2 → 0')
})

test('repeated breaches stay individually navigable and count once per rollout on mobile', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await open(page)
  await button(page, 'Upload rollouts').click()
  const local = button(page, 'Local checks')
  if (await local.count()) await local.click()
  const data = {
    check: [{ signal: 'blocked', op: '==', value: 0, scope: 'always' }],
    episodes: [
      { samples: Array.from({ length: 17 }, (_, t) => ({ t, blocked: t % 2, reward: 1 })) },
      {
        samples: [
          { t: 0, blocked: 0, reward: 1 },
          { t: 5, blocked: 0, reward: 1 },
        ],
      },
    ],
  }
  await page.locator('input[type=file]').setInputFiles({
    name: 'repeat.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(data)),
  })
  await button(page, 'Continue').click()
  await expect(page.getByRole('heading', { name: /Uploaded rollouts/ })).toBeVisible()
  await expect(page.locator('.mode-header .freq')).toContainText('1 / 2')
  await expect(page.locator('.mode-detail')).toContainText('Event 1 of 8')
  await expect(page.locator('.outcome')).toHaveText('Failed')
  await expect(page.locator('.recovered-label')).toHaveText('Recovered')
  await button(page, 'Rollout 01 · 5s').click()
  await expect(page.locator('.mode-detail')).toContainText('Event 3 of 8')
  await expect(page.locator('.mode-detail')).toContainText('again at 6 s')
  await expect(button(page, 'Rollout 01 · 5s')).toHaveAttribute('aria-pressed', 'true')
  await button(page, 'Later events').click()
  await expect(page.locator('.mode-detail')).toContainText('Event 7 of 8')
  await expect(page.locator('.mode-detail')).toContainText('again at 14 s')
  await button(page, 'Rollout 01 · 15s').click()
  await expect(page.locator('.mode-detail')).toContainText('Event 8 of 8')
  await expect
    .poll(() =>
      page.getByLabel('Seek rollout').evaluate((el) => Number((el as HTMLInputElement).value)),
    )
    .toBeGreaterThan(14)
  await button(page, 'Earlier events').click()
  await expect(page.locator('.mode-detail')).toContainText('Event 6 of 8')
  await expect(page.locator('.metrics')).toContainText('1 / 2')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375)
})

test('larger benchmark exposes the cost of deferrals and the always-failure baseline', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 760 })
  await page.goto('./#evaluation')
  await page.getByRole('button', { name: /Stanford HELM|Gemini API & HELM/ }).click()
  const stats = page.locator('.bench-reading')
  await expect(stats).toContainText('399 of 798')
  await expect(stats).toContainText('79.7%')
  await expect(stats).toContainText('76.8%')
  await expect(page.locator('.bench-chart li')).toHaveCount(5)
  await expect(page.locator('.bench-chart li').nth(3)).toHaveAttribute(
    'aria-label',
    /128 correct, 146 wrong, 138 sent to review/,
  )
  await button(page, 'Always fail').click()
  await expect(stats).toContainText('misses all 515')
  await expect(stats).toContainText('50.0%')
  await button(page, 'Flash only').click()
  await expect(stats).toContainText('72.5%')
  await button(page, 'Pro only').click()
  await expect(stats).toContainText('73.4%')
  await button(page, 'Both agree').click()
  await expect(page.locator('.bench-caption')).toContainText('1,719 of 2,157')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
})

test('reviewed labels override the payout comparison, protect supplied labels and export reproducible decisions', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 760 })
  await open(page)
  await button(page, 'Upload rollouts').click()
  if (await button(page, 'Local checks').count()) await button(page, 'Local checks').click()
  const data = {
    task: 'Close the drawer and release it.',
    check: [{ signal: 'gap_mm', op: '<=', value: 5, scope: 'last' }],
    episodes: Array.from({ length: 4 }, (_, i) => ({
      ...(i === 2 && { success: true }),
      samples: [
        { t: 0, gap_mm: 25, gripper_open: 0, reward: 0 },
        { t: 1, gap_mm: 1, gripper_open: i === 0 ? 0 : 1, reward: 1 },
      ],
    })),
  }
  await page.locator('input[type=file]').setInputFiles({
    name: 'review.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(data)),
  })
  await button(page, 'Continue').click()
  await button(page, 'Review outcomes').click()
  const modal = page.getByRole('dialog')
  const choice = (name: string) => modal.getByRole('button', { name, exact: true })
  await expect(modal.locator('.review-signals')).not.toContainText('reward')
  await expect(modal.locator('.review-verdict')).toHaveCount(0)
  await choice('Previous measurement').click()
  await expect(modal.locator('.review-signals')).toContainText('25')
  await choice('Next measurement').click()
  await choice('Fail').click()
  await expect(modal.locator('.review-verdict')).toContainText('Original check · Pass')
  await choice('Review rollout 02').click()
  await choice('Unsure').click()
  await choice('Review rollout 03').click()
  await expect(modal).toContainText('Provided label · Pass')
  await expect(choice('Fail')).toHaveCount(0)
  await expect(modal.locator('.review-summary')).toContainText('1 of 3 labeled · 1 unsure')
  expect(await modal.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
  await choice('Apply review').click()
  await expect(page.locator('.outcome')).toHaveText('Failed')
  await expect(page.locator('.uncertain')).toContainText('1 rollout awaiting review')
  await expect(page.locator('.callout')).toContainText('1 failed rollout')
  await button(page, 'Test reward fix').click()
  await expect(page.locator('.score-row')).toContainText('Your review')
  await expect(page.locator('.test-summary')).toContainText('1 → 1')
  await button(page, 'Export').click()
  const labels = modal.getByRole('checkbox')
  await expect(labels).toBeChecked()
  const getFile = async (title: string) => {
    const download = page.waitForEvent('download')
    await modal.locator('.export-options button').filter({ hasText: title }).click()
    return readFileSync(await (await download).path(), 'utf8')
  }
  const testCode = await getFile('Reward regression tests')
  const run = spawnSync('python3', ['-'], { input: testCode, encoding: 'utf8' })
  expect(run.status).toBe(1)
  expect(run.stdout).toContain('1/2 matched')
  await labels.uncheck()
  const more = spawnSync('python3', ['-'], {
    input: await getFile('Reward regression tests'),
    encoding: 'utf8',
  })
  expect(more.stdout).toContain('2/3 matched')
  const report = JSON.parse(await getFile('Full report'))
  expect(report.reviewLabels).toEqual({ 0: false, 1: null })
  expect(report.batch.episodes[0].success).toBeUndefined()
  expect(report.replay[0]).toMatchObject({ success: false, automatic: true, source: 'human' })
  const log = JSON.parse(await getFile('Trajectory logs'))
  expect(log.episodes.map((e: { success?: boolean }) => e.success)).toEqual([
    false,
    undefined,
    true,
    undefined,
  ])
  await choice('Close').click()
  await button(page, 'Review outcomes').click()
  await choice('Reset').click()
  await choice('Cancel').click()
  await expect(page.locator('.outcome')).toHaveText('Failed')
  await button(page, 'Review outcomes').click()
  await choice('Reset').click()
  await choice('Apply review').click()
  await expect(page.locator('.outcome')).toHaveText('Passed')
  await expect(page.locator('.score-row')).toContainText('Logged check')
})

test('manual review plays the unannotated sidecar and can defer the only outcome', async ({ page }) => {
  await open(page)
  await button(page, 'Upload rollouts').click()
  if (await button(page, 'Local checks').count()) await button(page, 'Local checks').click()
  const data = {
    samples: [
      { t: 0, aligned: 0 },
      { t: 6, aligned: 1 },
    ],
    check: [{ signal: 'aligned', op: '==', value: 1, scope: 'last' }],
  }
  await page.locator('input[type=file]').setInputFiles([
    { name: 'sidecar.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(data)) },
    { name: 'video.mp4', mimeType: 'video/mp4', buffer: readFileSync('public/examples/place/1.mp4') },
  ])
  await button(page, 'Continue').click()
  await button(page, 'Review outcomes').click()
  const video = page.getByRole('dialog').locator('video')
  await expect(video).toHaveJSProperty('videoWidth', 1280)
  await expect(video).toHaveJSProperty('controls', true)
  await video.evaluate((el) => (el as HTMLVideoElement).play())
  await expect
    .poll(() => video.evaluate((el) => (el as HTMLVideoElement).currentTime))
    .toBeGreaterThan(0.02)
  await button(page, 'Unsure').click()
  await button(page, 'Apply review').click()
  await expect(page.locator('.outcome')).toHaveText('Review')
  await button(page, 'Test reward fix').click()
  await expect(page.locator('.test-summary')).toContainText('No decided outcomes')
  await expect(page.locator('.test-summary')).not.toHaveClass(/clean/)
  await button(page, 'Export').click()
  await expect(page.getByText('Reward regression tests')).toHaveCount(0)
})

// Offscreen link preview and video cover using our first rendered rollout.
// Run from the repository root after npm ci and npx playwright install chromium.
import { readFileSync } from 'node:fs'
import { chromium } from 'playwright'
const picture = readFileSync('public/examples/place/1.webp').toString('base64')
const font = readFileSync(
  'node_modules/@fontsource-variable/geist/files/geist-latin-wght-normal.woff2',
).toString('base64')
const logo = readFileSync('public/lens.svg', 'utf8').replaceAll('#594bed', '#afa6ff')
const browser = await chromium.launch({ headless: true })
try {
  for (const [path, height, scale] of [
    ['public/preview.jpg', 630, 1],
    ['docs/cover.jpg', 675, 1.6],
  ]) {
    const page = await browser.newPage({ viewport: { width: 1200, height }, deviceScaleFactor: scale })
    await page.setContent(`
      <style>
        @font-face{font-family:Geist;font-weight:100 900;src:url(data:font/woff2;base64,${font})}
        body{margin:0;font-family:Geist;color:#fafbff;background:#101326}
        .stage{position:absolute;width:1120px;height:630px;top:50%;left:269px;
          transform:translateY(-50%) scale(${height / 630});transform-origin:62% center}
        .shot{width:100%}
        .shade{position:absolute;inset:0;background:linear-gradient(90deg,#0e1020 3%,#13162bf8 28%,#14172dec 37%,#11142ac0 44%,#11142a20 58%,transparent 69%),
          linear-gradient(0deg,#0d112939 0%,transparent 50%)}
        .copy{position:absolute;top:50%;transform:translateY(-50%);left:58px}
        .brand{font-weight:660;font-size:35px;letter-spacing:-1.2px;display:flex;align-items:center;gap:13px}
        .brand svg{width:48px;height:48px}
        h1{font-size:63px;letter-spacing:-3px;line-height:1.1;font-weight:640;margin:78px 0 0}
        h1 span{display:block;color:#b5aaff;font-size:130px;line-height:1.06;letter-spacing:-6px;margin:5px 0 14px;font-weight:685}
        .target{position:absolute;left:637px;top:337px;width:130px;height:124px;
          filter:drop-shadow(0 1px 3px #88201140)}
        .target b{position:absolute;top:50%;transform:translateY(-50%);right:calc(100% + 13px);
          background:#d83b31;color:#fff;border-radius:9px;white-space:nowrap;padding:9px 16px;
          font-size:24px;letter-spacing:-.6px;font-weight:590}
        .target svg{display:block;width:100%;height:100%}
      </style>
      <div class="stage"><img class="shot" src="data:image/webp;base64,${picture}"></div>
      <div class="shade"></div>
      <div class="stage"><div class="target"><b>No release</b>
        <svg viewBox="0 0 130 124" fill="none" stroke="#f44836" stroke-width="5" stroke-linecap="round">
          <path d="M3 30V10Q3 3 10 3H30 M100 3H120Q127 3 127 10V30 M127 94V114Q127 121 120 121H100 M30 121H10Q3 121 3 114V94"/>
        </svg>
      </div></div>
      <div class="copy">
        <div class="brand">${logo} Failure Lens</div>
        <h1>The robot scored<span>100%.</span>It never let go.</h1>
      </div>`)
    await page.evaluate(async () => {
      await Promise.all([document.fonts.ready, document.querySelector('img').decode()])
    })
    await page.screenshot({ path, type: 'jpeg', quality: 94 })
    await page.close()
  }
} finally {
  await browser.close()
}

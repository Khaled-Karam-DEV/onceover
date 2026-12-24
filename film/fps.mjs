// Measures the moments that move the most, on a production build, in a real window.  node film/fps.mjs [url]
import { chromium } from 'playwright-core'
const url = process.argv[2] ?? 'http://localhost:4173/'
const browser = await chromium.launch({ headless: false, executablePath: process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe', args: ['--window-size=1460,1000'] })
for (const [name, viewport, slow] of [['desktop', { width: 1440, height: 900 }, 1], ['phone', { width: 390, height: 844 }, 1], ['phone, processor 4x slower', { width: 390, height: 844 }, 4]]) {
  const c = await browser.newContext({ viewport }), p = await c.newPage()
  if (slow > 1) await (await c.newCDPSession(p)).send('Emulation.setCPUThrottlingRate', { rate: slow })
  await p.goto(url); const title = (t) => p.locator('.head h1', { hasText: t }).last().waitFor(); await title('Two prices')
  await p.evaluate(() => { window.gaps = []; let last; const f = (t) => { if (last) gaps.push(t - last); last = t; requestAnimationFrame(f) }; requestAnimationFrame(f) })
  const say = async (what) => { const g = (await p.evaluate(() => gaps.splice(0))).sort((a, b) => a - b); console.log(`${name}, ${what}: ${(1000 * g.length / g.reduce((a, b) => a + b)).toFixed(0)} fps, 95% of frames under ${g[(g.length * 0.95) | 0].toFixed(1)} ms, longest ${g.at(-1).toFixed(1)} ms`) }
  await p.waitForTimeout(400); await p.evaluate(() => { gaps.length = 0 })
  await p.getByText('Add to pay list').click(); await title('Haven'); await say('approving, the next one landing and being read'); await title('You paid'); await p.waitForTimeout(500); await say('one bill laid over the other')
  await p.evaluate(() => { location.hash = '#/pay' }); await title('to pay'); await p.waitForTimeout(300); await p.evaluate(() => { gaps.length = 0 }); await p.locator('.slip .main').first().click(); await p.waitForTimeout(1300); await say('paying')
  await c.close()
}
await browser.close()

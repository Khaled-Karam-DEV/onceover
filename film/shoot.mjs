// Films the app one frame at a time on a clock that only moves when told to,
// so the footage is a true 60 frames a second however long a frame takes.
//   npm run build && npm run preview &   node film/shoot.mjs http://localhost:4173/ [set,set]
import { spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright-core'

const url = process.argv[2] ?? 'http://localhost:4173/'
const only = process.argv[3]?.split(',')
const out = process.env.FOOTAGE ?? 'footage'
mkdirSync(out, { recursive: true })
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe', args: ['--use-angle=d3d11', '--font-render-hinting=none'] })
const FRAME = 1000 / 60
const START = new Date('2027-03-12T09:00:00Z')

async function set(name, { width, height, dpr, touch }, play) {
  if (only && !only.includes(name)) return
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: dpr, hasTouch: !!touch })
  await context.clock.install({ time: START })
  // Motion hands its animations to the browser when it can, and the browser keeps its own time, which runs far
  // ahead of ours while a frame is being saved. Without this it draws every frame itself, on our clock.
  await context.addInitScript(() => { delete Element.prototype.animate })
  const page = await context.newPage()
  page.setDefaultTimeout(8000)
  page.on('pageerror', (e) => console.log(name, 'error', e.message))
  const load = async (hash = '') => {
    await page.goto(url + hash)
    await page.evaluate((touch) => {
      const c = document.createElement('div')
      c.style.cssText = 'position:fixed;left:0;top:0;z-index:99;pointer-events:none;will-change:transform'
      c.innerHTML = touch
        ? '<div style="width:48px;height:48px;margin:-24px;border-radius:50%;background:#2a1f3a38;border:1.5px solid #2a1f3a80"></div>'
        : '<svg width="30" height="36" viewBox="0 0 30 36"><path d="M3 2v26l7-6 5 11 5-2.4-5-10.6h9z" fill="#2a1f3a" stroke="#fff" stroke-width="2.2" stroke-linejoin="round"/></svg>'
      document.body.append(c)
      const seen = new Map()
      const over = new WeakSet() // one that fills forwards is still listed once it has ended
      // CSS animations and transitions run on the compositor's own clock. Hold each by hand.
      window.__step = (ms, x, y, on) => {
        for (const a of document.getAnimations()) {
          if (over.has(a)) continue
          if (!seen.has(a)) { a.pause(); seen.set(a, 0) }
          const t = seen.get(a) + ms
          seen.set(a, t)
          const end = a.effect.getComputedTiming().endTime
          if (t >= end) { a.finish(); seen.delete(a); over.add(a) } else a.currentTime = t
        }
        c.style.transform = `translate(${x}px,${y}px)`
        c.style.opacity = on ? 1 : 0
      }
    }, touch)
  }
  let ff = null, mouse = [width * 0.6, height * 0.62], on = !touch, speed = 1, clip
  const frame = async () => {
    await page.clock.runFor(FRAME * speed)
    await page.evaluate(([ms, x, y, on]) => window.__step(ms, x, y, on), [FRAME * speed, ...mouse, on])
    if (!ff) return
    const jpg = await page.screenshot({ type: 'jpeg', quality: 96, clip })
    if (!ff.stdin.write(jpg)) await new Promise((r) => ff.stdin.once('drain', r))
  }
  const hold = async (s) => { for (let i = 0; i < Math.round(s * 60); i++) await frame() }
  /** Runs on until the headline says this. The PDFs are read in a worker, on real time. */
  const until = async (text, most = 12) => {
    for (let i = 0; i < most * 60; i++) { await frame(); if (await page.evaluate((t) => [...document.querySelectorAll('.head h1')].at(-1)?.textContent.includes(t), text)) return; if (!ff) await new Promise((r) => setTimeout(r, 4)) }
    throw new Error(`never said ${text}`)
  }
  const roll = async (shot, f) => {
    ff = spawn(process.env.FFMPEG ?? 'ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-c:v', 'mjpeg', '-r', '60', '-i', '-', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '13', '-g', '15', '-pix_fmt', 'yuv420p', '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2', `${out}/${name}_${shot}.mp4`], { stdio: ['pipe', 'inherit', 'inherit'] })
    const done = new Promise((r) => ff.once('close', r)), marks = [], from = Date.now()
    let n = 0
    const write = ff.stdin.write.bind(ff.stdin)
    ff.stdin.write = (...a) => { n++; return write(...a) }
    await f((what) => marks.push(`${what} ${n}`))
    ff.stdin.end(); ff = null
    await done
    console.log(`${name}_${shot}: ${n} frames, ${marks.join(', ')} (${((Date.now() - from) / 1000) | 0} s to film)`)
  }
  const ease = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2)
  const glide = async (x, y, s) => {
    const [a, b] = mouse, n = Math.round(s * 60)
    for (let i = 1; i <= n; i++) {
      const k = ease(i / n)
      mouse = [a + (x - a) * k, b + (y - b) * k + Math.sin(k * Math.PI) * -18]
      await page.mouse.move(...mouse)
      await frame()
    }
  }
  const click = async (l, s = 0.5) => {
    const b = await l.boundingBox(), p = [b.x + b.width * 0.55, b.y + b.height * 0.6]
    if (touch) { mouse = p; on = true; await page.mouse.move(...p); await hold(0.1) } else await glide(...p, s)
    await page.mouse.down(); await hold(0.08); await page.mouse.up()
    if (touch) on = false
    await new Promise((r) => setTimeout(r, 30))
  }
  try {
    await page.clock.pauseAt(new Date(START.getTime() + 1000))
    await play({ page, load, roll, hold, until, glide, click, slow: (s) => { speed = s }, crop: (c) => { clip = c }, away: () => { on = false }, at: (x, y) => { mouse = [x, y]; on = true } })
  } catch (e) { console.log(name, 'FAILED', e.message.slice(0, 400)); await page.screenshot({ path: `${out}/${name}_FAILED.png` }) }
  await context.close()
}

const wide = { width: 1440, height: 900, dpr: 1.5 }
const phone = { width: 390, height: 844, dpr: 2.5, touch: true }
const thumb = (page, name) => page.locator('.thumb', { hasText: name }).first()
const button = (page, name) => page.getByRole('button', { name })

await Promise.all([
  set('read', wide, async ({ page, load, roll, hold, until, click, at }) => {
    await load(); await until('Two prices'); await hold(0.8); await thumb(page, 'Harbor').click(); await until('too much'); await hold(0.6); at(900, 700)
    // Coming back to a bill doesn't read it out again, so the one that gets filmed is a fresh one.
    await roll('coffee', async (mark) => { await hold(0.2); await click(thumb(page, 'Corvid'), 0.5); mark('click'); await until('Haven'); mark('read'); await hold(0.4) })
  }),
  set('first', { ...wide, dpr: 2 }, async ({ page, load, roll, hold, until, away, at, click }) => {
    await load(); away()
    await until('Reading')
    await roll('read', async (mark) => { await until('Two prices'); mark('prices'); await hold(2.4) })
    at(1000, 620)
    await roll('approve', async (mark) => { await hold(0.2); await click(button(page, 'Add to pay list'), 0.5); mark('click'); await hold(2.2) })
  }),
  set('gap', { ...wide, dpr: 2 }, async ({ page, load, roll, hold, until, click, at }) => {
    await load(); await until('Two prices'); await hold(0.6); at(620, 560)
    await roll('fish', async (mark) => { await click(thumb(page, 'Harbor'), 0.4); mark('click'); await until('too much'); mark('over'); await hold(2.6) })
  }),
  set('close', { ...wide, dpr: 2 }, async ({ page, load, roll, hold, until, slow, crop, away }) => {
    await load(); await until('Two prices'); await hold(0.6); away()
    // Only the sheets: the camera is close, and the words next to them belong to the film here.
    await page.addStyleTag({ content: '.bar,.pile,.head,.body,footer,.apart{visibility:hidden!important}' })
    await thumb(page, 'Ostrander').dispatchEvent('click'); await until('Haven')
    crop({ x: 0, y: 0, width: 1440, height: 810 }); slow(2.1 / 3.6)
    await roll('over', async (mark) => { await until('You paid'); mark('one'); slow(1); await hold(4.6) })
  }),
  set('pay', wide, async ({ page, load, roll, hold, click, at }) => {
    await load('#/pay'); await hold(1); at(900, 620)
    await roll('one', async (mark) => { await hold(0.2); await click(page.locator('.slip .main').first(), 0.5); mark('click'); await hold(2.4) })
  }),
  set('prices', { ...wide, dpr: 2 }, async ({ load, roll, hold, away, page }) => {
    await load(); away(); await hold(1); await page.evaluate(() => { location.hash = '#/prices' })
    await roll('all', async () => { await hold(3) })
  }),
  set('phone', phone, async ({ page, load, roll, hold, until, click }) => {
    await load(); await until('Two prices'); await hold(0.6)
    await thumb(page, 'Ostrander').click()
    await roll('dup', async (mark) => { await until('Haven'); mark('slides'); await until('You paid'); mark('one'); await hold(1.6) })
    await page.evaluate(() => { location.hash = '#/pay' }); await hold(1)
    await roll('pay', async (mark) => { await hold(0.4); await click(page.locator('.slip .main').first()); mark('click'); await hold(2.4) })
  }),
])
await browser.close()

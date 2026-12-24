// The interface, tried the way people really use it: too fast, backwards, without a mouse, on every width.
// `npm run build`, then `npm run test:ui`. Uses the Chrome already on the machine, or CHROME=/path/to/chrome.
import { spawn } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { availableParallelism, tmpdir } from 'node:os'
import { join } from 'node:path'
import { PDFDocument, StandardFonts } from 'pdf-lib'
import { chromium } from 'playwright-core'

const axe = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8')
const WAIT = 20000, PORT = 4179, URL_ = `http://localhost:${PORT}/`
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', String(PORT), '--strictPort', '--bypass-lock'], { stdio: 'ignore' })
for (let i = 0; i < 100; i++) { try { await fetch(URL_); break } catch { await new Promise((r) => setTimeout(r, 100)) } }
const chrome = process.env.CHROME ?? ['C:/Program Files/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(existsSync)
const browser = await chromium.launch({ executablePath: chrome })

const tests = []
const test = (name, opts, f) => tests.push({ name, opts, f })
const ok = (yes, what) => { if (!yes) throw new Error(what) }
const same = (a, b, what) => ok(JSON.stringify(a) === JSON.stringify(b), `${what}: got ${JSON.stringify(a)}, wanted ${JSON.stringify(b)}`)

/** What a person would see and do. */
const on = (p) => ({
  title: (text) => p.locator('.head h1', { hasText: text }).last().waitFor({ timeout: WAIT }),
  press: (text) => p.getByRole('button', { name: text, exact: true }).click(),
  thumb: (name) => p.locator('.thumb', { hasText: name }).first().click(),
  counts: () => p.evaluate(() => [...document.querySelectorAll('nav a')].slice(0, 2).map((a) => Number(a.querySelector('span')?.textContent ?? 0))),
  go: (hash) => p.evaluate((h) => { location.hash = h }, hash),
  focus: () => p.evaluate(() => { const e = document.activeElement; return e?.textContent?.trim() || e?.getAttribute('aria-label') || e?.tagName }),
})

test('the whole morning: approve, stop a duplicate, tell twins apart, catch a wrong total, pay', {}, async (p, u) => {
  await u.title('Two prices went up'); await u.press('Add to pay list')
  await u.title('You paid this on Mar 9'); await u.press('Put it aside')
  await u.title('Same amount, new bill?'); await u.press('It’s a different bill')
  await u.title('$20.00 too much'); await u.press('Pay $549.20 anyway')
  await u.title('All caught up'); same(await u.counts(), [0, 6], 'counts')
  await u.go('#/pay'); await u.title('$2,161.20 to pay')
  await p.getByRole('button', { name: 'Mark as paid, Fennimore Linen F 2207' }).click()
  await u.title('$1,975.20 to pay'); same(await p.locator('.slip.paid').count(), 5, 'paid slips')
  const [file] = await Promise.all([p.waitForEvent('download'), u.press('Save it all to Excel')])
  same(file.suggestedFilename(), 'bills-2027-03-12.xlsx', 'file name'); ok(readFileSync(await file.path()).subarray(0, 2).toString() === 'PK', 'a real workbook')
  await u.press('Bring it back'); same(await u.counts(), [1, 5], 'counts after bringing one back')
  await u.go('#/prices'); await u.title('$76.30 more'); same(await p.locator('.prices li').count(), 3, 'moves')
})
test('undo puts a bill back, with nothing read out twice', {}, async (p, u) => {
  await u.title('Two prices went up'); await u.press('Add to pay list'); await p.getByRole('button', { name: 'Undo' }).click()
  await p.waitForFunction(() => document.querySelector('nav a span')?.textContent === '4')
  await u.go('#/bills'); await u.thumb('Pell').catch(() => {}); await u.title('Two prices went up')
})
test('five very fast clicks approve one bill, not two', {}, async (p, u) => {
  await u.title('Two prices went up')
  const b = await p.getByRole('button', { name: 'Add to pay list' }).boundingBox()
  await p.mouse.move(b.x + 20, b.y + 20); for (let i = 0; i < 5; i++) await p.mouse.click(b.x + 20, b.y + 20, { delay: 0 })
  await u.title('You paid this on Mar 9'); same(await u.counts(), [3, 4], 'counts')
})
test('a double click pays once', {}, async (p, u) => {
  await u.title('Two prices'); await u.go('#/pay'); await u.title('to pay'); await p.locator('.slip .main').first().dblclick()
  await u.title('$576.50 to pay'); await p.waitForTimeout(700); same(await p.locator('.slip.paid').count(), 5, 'paid slips')
})
test('Back in the middle of it all', {}, async (p, u) => {
  await u.title('Two prices went up'); await u.thumb('Ostrander'); await p.waitForTimeout(900); await p.goBack()
  await u.title('Two prices went up'); await p.goForward(); await u.title('You paid this on Mar 9')
  await u.press('Put it aside'); await p.goBack(); await p.waitForTimeout(900)
  await u.go('#/pay'); await p.goBack(); await p.goForward(); await u.title('$762.50 to pay')
})
test('flicking through the pile faster than it can land', {}, async (p, u) => {
  await u.title('Reading it')
  for (let i = 0; i < 9; i++) { await p.evaluate((i) => { const t = document.querySelectorAll('.thumb'); t[i % t.length]?.click() }, i); await p.waitForTimeout(70) }
  await p.waitForTimeout(1200); same(await p.locator('.on').count(), 1, 'sheets on the table')
  same(await p.locator('.thumb').count(), 3, 'sheets in the pile')
})
test('the sheet comes off, and slides back by itself', {}, async (p, u) => {
  await u.title('Two prices'); await u.thumb('Ostrander'); await u.title('You paid this on Mar 9')
  const at = () => p.locator('.top').evaluate((e) => Math.round(e.getBoundingClientRect().x))
  await p.waitForTimeout(300); const x = await at(), b = await p.locator('.top').boundingBox()
  await p.mouse.move(b.x + 200, b.y + 300); await p.mouse.down(); await p.mouse.move(b.x + 320, b.y + 340, { steps: 6 }); ok(await at() > x + 60, 'it follows the hand')
  await p.mouse.up(); await p.waitForTimeout(1400); same(await at(), x, 'it goes back')
  await u.press('Pull them apart'); await p.waitForTimeout(800); ok(await at() > x + 40, 'the button does the same')
  ok(await p.evaluate(() => { const l = document.querySelector('.body').getBoundingClientRect().left; return [...document.querySelectorAll('.on .sheet')].every((e) => e.getBoundingClientRect().right <= l) }), 'and leaves the figures and buttons clear'); await u.press('Lay it back')
})
test('on a slow machine, a bill we have never offers to be paid first', {}, async (p, u) => {
  await u.title('Two prices'); await (await p.context().newCDPSession(p)).send('Emulation.setCPUThrottlingRate', { rate: 6 })
  await p.evaluate(() => {
    window.seen = []
    const look = () => { const h = [...document.querySelectorAll('.head h1')].at(-1)?.textContent, a = document.querySelector('.acts'); seen.push([h, a && !a.inert ? a.textContent : '']) }
    new MutationObserver(look).observe(document.querySelector('main'), { subtree: true, childList: true, attributes: true, characterData: true })
  })
  await u.press('Add to pay list'); await p.locator('.pair').waitFor(); await p.waitForTimeout(500)
  const seen = await p.evaluate(() => seen), asked = seen.findIndex(([h]) => h.startsWith('Haven')), told = seen.findIndex(([h]) => h.startsWith('You paid'))
  ok(asked >= 0 && told > asked, `the answer came before the question: ${told}, ${asked}`)
  same(seen.filter(([h, a]) => /^(Haven|You paid)/.test(h) && a.includes('Add to pay list')).length, 0, 'offered to pay it')
})
test('correcting the number of a bill we have clears it', {}, async (p, u) => {
  await u.title('Two prices'); await u.thumb('Ostrander'); await u.title('You paid this'); await u.press('The number is wrong')
  await p.getByLabel('Number').fill('4498'); await u.press('Save the figures'); await u.title('Same amount, new bill?')
})
test('words in the total are refused, in words', {}, async (p, u) => {
  await u.title('Two prices'); await u.press('Fix a figure'); await p.getByLabel('Total').fill('lots'); await u.press('Save the figures')
  await p.getByRole('alert').getByText('Write the total like').waitFor(); await p.keyboard.press('Escape'); await u.press('Add to pay list')
})
test('files that are not bills', {}, async (p, u) => {
  await u.title('Two prices')
  const input = p.locator('.pile input'), junk = join(tmpdir(), 'onceover-junk.pdf')
  writeFileSync(junk, 'not a pdf at all'); await input.setInputFiles(junk); await p.locator('.toast').waitFor(); ok(/PDF/i.test(await p.locator('.toast').innerText()), 'says what is wrong')
  same(await u.counts(), [4, 3], 'nothing was added')
})
test('the sample is a bill that is already on the list', {}, async (p, u) => {
  await u.title('Two prices'); await u.press('Try a sample bill'); await u.title('You already have this one'); same(await u.counts(), [5, 3], 'counts')
})
/** A bill of our own making, chosen like any other file. */
const bring = async (p, { from, no, line, total, pages = 1 }) => {
  const d = await PDFDocument.create(), font = await d.embedFont(StandardFonts.Helvetica), s = d.addPage([612, 792])
  const put = (t, x, y, size = 11) => s.drawText(t, { x, y, size, font })
  put(from, 50, 720, 26); put('Invoice no.', 50, 660); put(no, 150, 660); put('Date', 50, 640); put('Mar 12, 2027', 150, 640)
  for (const [i, t] of ['Item', 'Qty', 'Price', 'Amount'].entries()) put(t, [50, 300, 400, 500][i], 580)
  for (const [i, t] of ['House espresso', '1', line, line].entries()) put(t, [50, 300, 400, 500][i], 555)
  put('Total', 400, 500, 13); put(total, 500, 500, 13)
  for (let i = 1; i < pages; i++) d.addPage([612, 792])
  await p.locator('.pile input').setInputFiles({ name: `${no}.pdf`, mimeType: 'application/pdf', buffer: Buffer.from(await d.save()) })
}
test('another bill with a wrong total: two questions, two answers', {}, async (p, u) => {
  await u.title('Two prices'); await bring(p, { from: 'Corvid Coffee', no: '131', line: '300.00', total: '312.00' })
  await u.title('Same amount, new bill?'); await u.press('It’s a different bill'); await u.title('$12.00 too much')
  same(await u.counts(), [5, 3], 'it is not on the list yet'); await u.press('Pay $312.00 anyway'); await p.locator('.toast').getByText('is on your pay list').waitFor(); same(await u.counts(), [4, 4], 'counts')
})
test('the same number and total under another name is asked about', {}, async (p, u) => {
  await u.title('Two prices'); await bring(p, { from: 'Corvid Roasters', no: '118', line: '312.00', total: '312.00' }); await u.title('Same bill, another name?'); await p.getByText('Corvid Coffee charged $312.00 too').waitFor()
})
test('a longer PDF says that only its first page was read', {}, async (p, u) => {
  await u.title('Two prices'); same(await p.locator('.pages').count(), 0, 'nothing said about one page')
  await bring(p, { from: 'Tall Pines', no: '9', line: '40.00', total: '40.00', pages: 3 }); await u.title('Nothing odd here'); await p.getByText('This PDF has 3 pages. Only the first was read').waitFor()
})
test('three bills dropped at once all arrive', {}, async (p, u) => {
  await u.title('Two prices'); await p.locator('.pile input').setInputFiles(['quill-912-email', 'corvid-119', 'harbor-7655'].map((f) => `public/bills/${f}.pdf`))
  await p.waitForFunction(() => document.querySelector('nav a span')?.textContent === '7')
})
test('dropping a PDF anywhere', {}, async (p, u) => {
  await u.title('Two prices')
  const dt = await p.evaluateHandle(async () => { const d = new DataTransfer(); d.items.add(new File([await (await fetch('/bills/quill-912-email.pdf')).arrayBuffer()], 'q.pdf', { type: 'application/pdf' })); return d })
  await p.dispatchEvent('main', 'dragenter', { dataTransfer: dt }); await p.getByText('Let go to read it').waitFor()
  await p.dispatchEvent('main', 'drop', { dataTransfer: dt }); await u.title('You already have this one')
})
test('only a keyboard', {}, async (p, u) => {
  await u.title('Two prices')
  const tabTo = async (text) => { const been = []; for (let i = 0; i < 40; i++) { await p.keyboard.press('Tab'); been.push(await u.focus()); if (been.at(-1)?.startsWith(text)) return } throw new Error(`Tab never reached ${text}, only ${[...new Set(been)].join(' | ')}`) }
  await tabTo('Fix a figure'); const ring = await p.evaluate(() => getComputedStyle(document.activeElement).outlineWidth); same(ring, '3px', 'focus ring')
  await p.keyboard.press('Enter'); same(await p.evaluate(() => document.activeElement.value), '20931', 'the form takes focus')
  await p.keyboard.press('Escape'); same(await u.focus(), 'Fix a figure', 'and gives it back')
  await p.keyboard.press('Shift+Tab'); await p.keyboard.press('Enter'); await u.title('You paid this on Mar 9')
  same(await p.evaluate(() => document.activeElement.className), 'head', 'focus after a decision')
  await tabTo('Put it aside'); await p.keyboard.press('Enter'); await u.title('Same amount')
})
test('with less motion nothing flies, and everything still works', { reducedMotion: 'reduce' }, async (p, u) => {
  await u.title('Two prices went up'); same(await p.locator('.flight').count(), 0, 'flying figures')
  await u.thumb('Ostrander'); await u.title('You paid this on Mar 9'); await p.waitForTimeout(1000)
  same(await p.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').map((a) => a.effect.target.className + ' ' + a.effect.getTiming().duration)), [], 'running animations')
  await u.press('Put it aside'); await u.title('Two prices'); await u.press('Add to pay list'); await u.title('Same amount')
  await u.go('#/pay'); await p.locator('.slip .main').first().click(); await p.locator('.slip.paid').nth(4).waitFor()
})
for (const [w, h] of [[320, 568], [375, 812], [600, 900], [768, 1024], [820, 1180], [1024, 768], [1280, 800], [1440, 900]]) {
  test(`${w} wide`, { viewport: { width: w, height: h }, reducedMotion: 'reduce', hasTouch: w < 1000 }, async (p, u) => {
    const look = async (where) => {
      const bad = await p.evaluate(() => {
        const out = [], wide = document.documentElement.scrollWidth - innerWidth
        if (wide > 0) out.push(`scrolls sideways by ${wide}`)
        for (const e of document.querySelectorAll('h1,h2,p,b,span,small,td,dd,a,button,label')) {
          if (e.closest('.sr,.thumb,.sheet') || !e.textContent.trim() || !e.checkVisibility({ opacityProperty: true })) continue
          const r = e.getBoundingClientRect()
          if (r.right > innerWidth + 1 || r.left < -1) out.push(`off the side: ${e.textContent.trim().slice(0, 30)}`)
          if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX !== 'visible') out.push(`cut: ${e.textContent.trim().slice(0, 30)}`)
        }
        for (const e of document.querySelectorAll('.main,.bar nav a,.acts .link,.apart')) if (e.getBoundingClientRect().height < 43.5) out.push(`too small to tap: ${e.textContent}`)
        return out
      })
      same(bad, [], where)
    }
    await u.title('Two prices'); await look('prices up'); await u.press('Fix a figure'); await look('the form'); await p.keyboard.press('Escape')
    for (const [name, title] of [['Ostrander', 'You paid'], ['Corvid', 'Same amount'], ['Harbor', 'too much']]) { await u.thumb(name); await u.title(title); await look(title) }
    await u.go('#/pay'); await u.title('to pay'); await look('to pay'); await u.go('#/prices'); await u.title('more'); await look('prices')
  })
}
test('nothing for an accessibility checker to say', { reducedMotion: 'reduce' }, async (p, u) => {
  const scan = async (where) => { await p.waitForTimeout(500); same(await p.evaluate(async () => (await window.axe.run()).violations.map((v) => `${v.id}: ${v.nodes[0].target}`)), [], where) }
  await u.title('Two prices'); await p.evaluate(axe); await scan('bills'); await u.press('Fix a figure'); await scan('form'); await p.keyboard.press('Escape')
  await u.thumb('Ostrander'); await u.title('You paid'); await scan('duplicate'); await u.go('#/pay'); await u.title('to pay'); await scan('pay'); await u.go('#/prices'); await u.title('more'); await scan('prices')
})

const only = process.argv[2], list = tests.filter((t) => !only || t.name.includes(only))
let failed = 0
const queue = Array.from({ length: Number(process.env.TIMES ?? 1) }, () => list).flat()
await Promise.all(Array.from({ length: Math.min(6, Math.max(2, availableParallelism() - 1)) }, async () => {
  for (let t; (t = queue.shift());) {
    const c = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...t.opts }), p = await c.newPage(), errors = []
    p.setDefaultTimeout(WAIT)
    p.on('pageerror', (e) => errors.push(e.message)); p.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
    try { await p.goto(URL_); await t.f(p, on(p)); same(errors, [], 'page errors'); console.log('ok   ', t.name) } catch (e) { failed++; console.log('FAIL ', t.name, '\n      ', e.message.split('\n').slice(0, 4).join('\n       ')) }
    await c.close()
  }
}))
await browser.close(); server.kill()
console.log(failed ? `${failed} of ${list.length} failed` : `all ${list.length} passed`)
process.exit(failed ? 1 : 0)

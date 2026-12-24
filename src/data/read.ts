import type { Day, Facts, Line } from './types'

/** A piece of text and where it sits on the page, in points from the top left. */
export interface Box { x: number; y: number; w: number; h: number }
export interface Word extends Box { text: string }
/** What was read, and for every figure the place on the paper it came from. Lines are 'line.0.price' and so on. */
export interface Reading { facts: Facts; at: Record<string, Box> }

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
export function toDay(text: string): Day | null {
  const t = text.trim().toLowerCase()
  let y = 0, m = 0, d = 0, f
  if ((f = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/))) [y, m, d] = [+f[1], +f[2], +f[3]]
  // Slashes are read the American way, unless that can't be a month.
  else if ((f = t.match(/^(\d{1,2})[/.](\d{1,2})[/.](\d{4})$/))) [y, m, d] = +f[1] > 12 ? [+f[3], +f[2], +f[1]] : [+f[3], +f[1], +f[2]]
  else if ((f = t.match(/^([a-z]{3})[a-z]*\.? (\d{1,2})(?:st|nd|rd|th)?,? (\d{4})$/))) [y, m, d] = [+f[3], MONTHS.indexOf(f[1]) + 1, +f[2]]
  else if ((f = t.match(/^(\d{1,2})(?:st|nd|rd|th)? ([a-z]{3})[a-z]*\.?,? (\d{4})$/))) [y, m, d] = [+f[3], MONTHS.indexOf(f[2]) + 1, +f[1]]
  const day = new Date(Date.UTC(y, m - 1, d))
  return m && day.getUTCMonth() === m - 1 && day.getUTCDate() === d ? day.toISOString().slice(0, 10) : null
}
export function toCents(text: string): number | null {
  const t = text.replace(/[$£€\s]|USD/g, '')
  if (!/^\(?-?(\d{1,3}(,\d{3})+|\d+)(\.\d{2})?\)?$/.test(t)) return null
  return Math.round(Number(t.replace(/[(),-]/g, '')) * 100) * (/[(-]/.test(t) ? -1 : 1)
}
export function toQty(text: string): number | null {
  const f = text.trim().match(/^(\d+(?:,\d{3})*(?:\.\d+)?)\s*([a-z]{0,5}\.?)$/i)
  return f ? Number(f[1].replace(/,/g, '')) : null
}

const base = (w: Box) => w.y + w.h
const right = (w: Box) => w.x + w.w
const around = (ws: Box[]): Box => {
  const x = Math.min(...ws.map((w) => w.x)), y = Math.min(...ws.map((w) => w.y))
  return { x, y, w: Math.max(...ws.map(right)) - x, h: Math.max(...ws.map(base)) - y }
}

/** Words that share a baseline, left to right, with the pieces of one phrase put back together. */
function rowsOf(words: Word[]): Word[][] {
  const rows: Word[][] = []
  for (const w of [...words].filter((w) => w.text.trim()).sort((a, b) => base(a) - base(b))) {
    const row = rows.at(-1)
    if (row && Math.abs(base(row[0]) - base(w)) < Math.min(row[0].h, w.h) * 0.35) row.push(w)
    else rows.push([w])
  }
  return rows.map((row) => {
    const out: Word[] = []
    for (const w of row.sort((a, b) => a.x - b.x)) {
      const last = out.at(-1), space = last ? w.x - right(last) : Infinity
      if (last && space < w.h * 0.45) out[out.length - 1] = { ...around([last, w]), text: last.text + (space > w.h * 0.12 && !last.text.endsWith(' ') ? ' ' : '') + w.text }
      else out.push({ ...w, text: w.text.trim() })
    }
    return out
  })
}

const HEADS = {
  item: /^(items?|descriptions?|products?|catch|goods|services?|details|particulars)$/i,
  qty: /^(qty\.?|quantity|count|pounds|lbs?|units?|hours|hrs|weight|cases|pcs)$/i,
  price: /^((unit )?(price|cost)|rate|each|per (lb|unit|hour|case|kg)|price each)$/i,
  amount: /^((line )?(amount|total)|sum|value|net)( \(?(usd|\$)\)?)?$/i,
}
type Column = keyof typeof HEADS
const TOTAL = /^((grand |invoice )?total( due| to pay| payable)?|amount due|balance due|to pay)( \(?(usd|\$)\)?)?:?$/i
const SUBTOTAL = /^(sub-? ?total|net( total| amount)?|goods total):?$/i
const NUMBER = [/^(invoice|inv|bill|reference|ref)\.? ?(no|number|num|nr|id|#)\.?:?$/i, /^(no|number|#)\.?:?$/i, /^(tax )?(invoice|bill):?$/i]
const DATE = [/^(invoice|bill|issue|issued)? ?(date|on|issued)( of issue| issued)?:?$/i]
const DUE = [/^(payment )?due( date| by| on)?:?$/i, /^pay(able)? by:?$/i]

/** Reads a bill from its words alone. No layout is known in advance: labels and columns are found by what they say. */
export function read(words: Word[]): Reading {
  const rows = rowsOf(words)
  const flat = rows.flat()
  const at: Reading['at'] = {}
  const facts: Facts = { supplier: null, number: null, date: null, due: null, lines: [], extras: [], total: null }

  /** The value a label points at: in the same breath, to its right, or just under it. */
  function near<T>(labels: RegExp[], parse: (t: string) => T | null): { value: T; box: Box } | null {
    for (const label of labels) {
      for (const w of flat) {
        const cut = w.text.search(/(?<=[a-z#.:]):? (?=\S*\d|[A-Z][a-z]{2,8}\.? \d)/i)
        if (cut > 0 && label.test(w.text.slice(0, cut).trim())) {
          const value = parse(w.text.slice(cut).replace(/^[: ]+/, ''))
          if (value !== null) return { value, box: { ...w, x: w.x + (w.w * cut) / w.text.length, w: w.w * (1 - cut / w.text.length) } }
        }
        if (!label.test(w.text)) continue
        const beside = flat.filter((o) => o !== w && Math.abs(base(o) - base(w)) < w.h * 0.6 && o.x >= right(w) && o.x - right(w) < 220).sort((a, b) => a.x - b.x)[0]
        const under = flat.filter((o) => o !== w && base(o) > base(w) && base(o) - base(w) < Math.max(o.h, w.h) * 2.6 && o.x < right(w) + 4 && right(o) > w.x - 4).sort((a, b) => base(a) - base(b))[0]
        for (const o of [beside, under]) {
          const value = o ? parse(o.text) : null
          if (value !== null) return { value, box: o }
        }
      }
    }
    return null
  }

  const no = near(NUMBER, (t) => (/\d/.test(t) && t.length <= 24 && toDay(t) === null && !/^[$£€]/.test(t) ? t : null))
  if (no) { facts.number = no.value; at.number = no.box }
  const date = near(DATE, toDay) ?? flat.flatMap((w) => { const d = toDay(w.text); return d ? [{ value: d, box: w }] : [] })[0]
  if (date) { facts.date = date.value; at.date = date.box }
  const due = near(DUE, toDay)
  if (due) { facts.due = due.value; at.due = due.box }
  else if (facts.date) {
    const terms = flat.map((w) => w.text.match(/\b(?:net|within|in)\s*(\d{1,3})(?:\s*days)?\b/i)).find(Boolean)
    if (terms) facts.due = new Date(Date.parse(facts.date) + Number(terms[1]) * 86_400_000).toISOString().slice(0, 10)
  }

  // The letterhead: the biggest words in the top third that aren't the word "invoice".
  const top = Math.max(...words.map(base), 0) * 0.35
  const name = flat.filter((w) => w.y < top && /[a-z]{3}/i.test(w.text) && !NUMBER.some((n) => n.test(w.text)) && w.text !== facts.number).sort((a, b) => b.h - a.h || a.y - b.y)[0]
  if (name) { facts.supplier = name.text; at.supplier = name }

  const headAt = rows.findIndex((r) => {
    const found = (Object.keys(HEADS) as Column[]).filter((c) => r.some((w) => HEADS[c].test(w.text)))
    return found.includes('amount') && found.length >= 3
  })
  let after = rows
  if (headAt >= 0) {
    const cols = (Object.keys(HEADS) as Column[]).flatMap((c) => { const w = rows[headAt].filter((w) => HEADS[c].test(w.text)).at(-1); return w ? [{ c, w }] : [] })
    const columnOf = (w: Word) => cols.map(({ c, w: h }) => ({ c, d: Math.min(Math.abs(w.x - h.x), Math.abs(right(w) - right(h)), Math.abs(w.x + w.w / 2 - h.x - h.w / 2)) })).sort((a, b) => a.d - b.d)[0].c
    let i = headAt + 1
    for (; i < rows.length; i++) {
      const row = rows[i]
      if (row.some((w) => TOTAL.test(w.text) || SUBTOTAL.test(w.text))) break
      const cell: Partial<Record<Column, Word>> = {}
      for (const w of row) { const c = columnOf(w); cell[c] = cell[c] ? { ...around([cell[c], w]), text: `${cell[c].text} ${w.text}` } : w }
      const amount = cell.amount ? toCents(cell.amount.text) : null
      if (amount === null || !cell.item) {
        // A name that ran on to a second row.
        const last = facts.lines.at(-1)
        if (last && cell.item && row.length === 1 && row[0].y - base(rows[i - 1][0]) < row[0].h * 0.8) last.name += ` ${cell.item.text}`
        else if (facts.lines.length && row[0].y - base(rows[i - 1][0]) > row[0].h * 4) break
        continue
      }
      const qty = (cell.qty && toQty(cell.qty.text)) ?? 1
      const price = (cell.price && toCents(cell.price.text)) ?? Math.round(amount / (qty || 1))
      const n = facts.lines.push({ name: cell.item.text, qty, price, amount } satisfies Line) - 1
      for (const c of ['qty', 'price', 'amount'] as const) if (cell[c]) at[`line.${n}.${c}`] = cell[c]
      at[`line.${n}.name`] = cell.item
    }
    after = rows.slice(i)
  }

  // Under the lines: what was added on, and the total. The biggest type wins if two rows claim to be it.
  let best = 0, subtotal = false
  for (const row of after) {
    const value = row.at(-1)!, cents = toCents(value.text), label = row.length > 1 ? row.at(-2)!.text : ''
    const inline = value.text.match(/^(.+?):? ([$£€]?[\d,]+\.\d{2})$/)
    const [says, sum] = inline ? [inline[1], toCents(inline[2])] : [label, cents]
    if (sum === null) continue
    if (TOTAL.test(says)) { if (value.h > best) { best = value.h; facts.total = sum; at.total = value } }
    else if (SUBTOTAL.test(says)) subtotal = true
    else if (subtotal && best === 0 && /[a-z]/i.test(says)) { at[`extra.${facts.extras.length}`] = value; facts.extras.push({ name: says.replace(/:$/, ''), amount: sum }) }
  }
  return { facts, at }
}

export interface Fit { k: number; x: number; y: number; same: number; of: number; odd: Box[] }
/**
 * How to lay the old sheet so that it falls on the new one: scale, then move.
 * `same` counts the words that land on their twin, `odd` is where they don't.
 */
export function fit(old: Word[], now: Word[]): Fit {
  const left = [...now]
  let pairs = old.flatMap((o) => {
    // Same text, and roughly the same place, so a price that appears twice finds its own twin.
    const near = left.filter((n) => n.text === o.text).sort((a, b) => Math.hypot(a.x - o.x, a.y - o.y) - Math.hypot(b.x - o.x, b.y - o.y))[0]
    if (!near) return []
    left.splice(left.indexOf(near), 1)
    return [[o, near] as const]
  })
  let k = 1, x = 0, y = 0
  for (let pass = 0; pass < 3 && pairs.length > 2; pass++) {
    const mean = (f: (p: readonly [Word, Word]) => number) => pairs.reduce((s, p) => s + f(p), 0) / pairs.length
    const [ox, oy, nx, ny] = [mean((p) => p[0].x), mean((p) => base(p[0])), mean((p) => p[1].x), mean((p) => base(p[1]))]
    const spread = mean((p) => (p[0].x - ox) ** 2 + (base(p[0]) - oy) ** 2)
    k = spread ? mean((p) => (p[0].x - ox) * (p[1].x - nx) + (base(p[0]) - oy) * (base(p[1]) - ny)) / spread : 1
    x = nx - k * ox; y = ny - k * oy
    pairs = pairs.filter(([o, n]) => Math.hypot(k * o.x + x - n.x, k * base(o) + y - base(n)) < 6)
  }
  if (!(k > 0.5 && k < 2)) { k = 1; x = 0; y = 0 }
  const paired = new Set(pairs.map((p) => p[1]))
  return { k, x, y, same: pairs.length, of: now.length, odd: now.filter((n) => !paired.has(n)) }
}

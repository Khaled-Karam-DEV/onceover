import { readFileSync, readdirSync } from 'node:fs'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { describe, expect, it } from 'vitest'
import { wordsOf } from '../lib/pdf'
import { fit, read, toCents, toDay, toQty, type Word } from './read'
import { gapOf, sumOf } from './rules'

const words = async (name: string) => (await wordsOf(await getDocument({ data: new Uint8Array(readFileSync(`public/bills/${name}.pdf`)), verbosity: 0 }).promise)).words
const facts = async (name: string) => read(await words(name)).facts

describe('reading the real PDFs', () => {
  it('reads the dairy bill, whole', async () => {
    expect(await facts('ostrander-4471')).toEqual({
      supplier: 'Ostrander Dairy', number: 'INV-4471', date: '2027-03-04', due: '2027-03-18',
      lines: [
        { name: 'Unsalted butter, 5 lb block', qty: 12, price: 2460, amount: 29520 },
        { name: 'Whole milk, 1 gal', qty: 40, price: 485, amount: 19400 },
        { name: 'Heavy cream, 1 qt', qty: 24, price: 640, amount: 15360 },
        { name: 'Mascarpone, 5 lb tub', qty: 6, price: 3150, amount: 18900 },
        { name: 'Eggs, case of 15 dozen', qty: 4, price: 5800, amount: 23200 },
      ],
      extras: [{ name: 'Delivery', amount: 1800 }], total: 108180,
    })
  })
  it('reads a bill with the quantity first and labels on the left', async () => {
    const f = await facts('pell-20931')
    expect(f).toMatchObject({ supplier: 'Pell & Sons Produce', number: '20931', date: '2027-03-11', due: '2027-03-25', extras: [], total: 53750 })
    expect(f.lines[0]).toEqual({ name: 'Hass avocados, case of 48', qty: 5, price: 5200, amount: 26000 })
    expect(f.lines).toHaveLength(5)
  })
  it.each(readdirSync('public/bills').map((f) => f.replace('.pdf', '')))('%s: finds everything, and it adds up', async (name) => {
    const f = await facts(name)
    for (const k of ['supplier', 'number', 'date', 'due', 'total'] as const) expect(f[k], k).toBeTruthy()
    for (const l of f.lines) expect(Math.round(l.qty * l.price), l.name).toBe(l.amount)
    expect(gapOf(f)).toBe(name === 'harbor-7720' ? 2000 : 0)
    expect(sumOf(f)).toBeGreaterThan(0)
  })
  it('knows where on the paper each figure is', async () => {
    const w = await words('ostrander-4471'), { at } = read(w)
    expect(w.find((x) => x.text === '$1,081.80')).toMatchObject(at.total)
    expect(w.find((x) => x.text === '24.60')).toMatchObject(at['line.0.price'])
  })
})

const at = (text: string, x: number, y: number, h = 10): Word => ({ text, x, y, w: text.length * h * 0.5, h })
describe('bills it has never seen', () => {
  it('reads values in the same breath as their labels, and terms instead of a due date', () => {
    const { facts } = read([at('Bluett Hardware', 40, 30, 22), at('Invoice No: BH/2027-31', 40, 70), at('Date: 02/27/2027', 40, 90), at('Terms: net 30 days', 40, 110),
      at('Description', 40, 160), at('Amount', 400, 160), at('Qty', 300, 160), at('Hinges', 40, 180), at('4', 310, 180), at('12.00', 405, 180), at('Amount due: $12.00', 340, 260)])
    expect(facts).toMatchObject({ supplier: 'Bluett Hardware', number: 'BH/2027-31', date: '2027-02-27', due: '2027-03-29', total: 1200, lines: [{ name: 'Hinges', qty: 4, price: 300, amount: 1200 }] })
  })
  it('joins text a PDF has cut into pieces', () => {
    const { facts } = read([at('INV', 40, 40), { ...at('OICE', 55.4, 40) }, at('INV-9', 40, 56), at('To', 300, 300), { ...at('tal', 310.3, 300) }, at('$1,250.00', 400, 300)])
    expect(facts.total).toBe(125000)
    expect(facts.number).toBe('INV-9')
  })
  it('says null instead of guessing', () => {
    expect(read([at('Dear Ines, thank you for lunch.', 40, 40)]).facts).toMatchObject({ number: null, date: null, due: null, total: null, lines: [] })
    expect(read([]).facts.supplier).toBeNull()
  })
})

it('parses dates, money and quantities', () => {
  for (const d of ['Mar 4, 2027', 'March 4 2027', '4 March 2027', '4th Mar 2027', '2027-03-04', '03/04/2027']) expect(toDay(d), d).toBe('2027-03-04')
  expect(toDay('27/02/2027')).toBe('2027-02-27')
  for (const d of ['Feb 30, 2027', '4471', 'soon', '13/13/2027']) expect(toDay(d), d).toBeNull()
  expect(['$1,081.80', '18.00', '(5.00)', '-5.00', '40', '1,08.00', 'abc', '4.8'].map(toCents)).toEqual([108180, 1800, -500, -500, 4000, null, null, null])
  expect(['12', '18.5', '3 lb', '1,200', 'x'].map(toQty)).toEqual([12, 18.5, 3, 1200, null])
})

describe('laying one sheet over the other', () => {
  it('lands every word but the number', async () => {
    const f = fit(await words('ostrander-4471'), await words('ostrander-4471-email'))
    expect(f.k).toBeCloseTo(0.985, 3)
    expect([f.of - f.same, f.odd.length]).toEqual([1, 1])
  })
  it('shows what differs between two bills for the same amount', async () => {
    const f = fit(await words('corvid-118'), await words('corvid-119'))
    expect(f.odd).toHaveLength(3) // number, date, due
  })
})

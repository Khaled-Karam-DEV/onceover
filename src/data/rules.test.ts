import { describe, expect, it } from 'vitest'
import numbers from './numbers.json'
import suppliers from './suppliers.json'
import { allMoves, gapOf, movesIn, numberKey, supplierKey, twinOf } from './rules'
import type { Bill } from './types'

let n = 0
const bill = (b: Partial<Bill>): Bill => ({ id: `b${n++}`, status: 'to_pay', supplier: 'Pell & Sons', number: `${n}`, date: '2027-03-01', due: null, lines: [], extras: [], total: 5000, file: '', addedAt: 0, paidOn: null, differentFrom: null, gapAccepted: false, ...b })

it.each(numbers)('%s is %s', (written, key) => expect(numberKey(written)).toBe(key))

it.each(suppliers)('%s is %s', (written, key) => expect(supplierKey(written!)).toBe(key))

describe('the same bill', () => {
  const paid = bill({ number: 'INV-4471', status: 'paid' })
  it('is found however its number is written', () => expect(twinOf(bill({ number: '4471', total: 1, status: 'new' }), [paid])).toEqual({ kind: 'same', bill: paid }))
  it('is found when the supplier is written another way', () => expect(twinOf(bill({ number: '4471', supplier: 'PELL AND SONS' }), [paid])?.kind).toBe('same'))
  it("isn't another supplier's bill with that number", () => expect(twinOf(bill({ number: '4471', supplier: 'Corvid', total: 1 }), [paid])).toBeNull())
  it('is asked about when the number and total match under another name', () => {
    const b = bill({ number: '4471', supplier: 'Pell Produce Ltd', date: '2027-09-01' })
    expect(twinOf(b, [paid])).toEqual({ kind: 'alike', bill: paid })
    expect(twinOf({ ...b, differentFrom: paid.id }, [paid])).toBeNull()
  })
  it("isn't a bill that was put aside or never added", () => {
    for (const status of ['new', 'aside'] as const) expect(twinOf(bill({ number: '4471' }), [{ ...paid, status }])).toBeNull()
  })
  it("can't be waved through as different", () => expect(twinOf(bill({ number: '4471', differentFrom: paid.id }), [paid])?.kind).toBe('same'))
})
describe('a bill that looks alike', () => {
  const last = bill({ number: '118', date: '2027-03-05' })
  it('has the same total within 45 days', () => {
    expect(twinOf(bill({ number: '119', date: '2027-03-12' }), [last])).toEqual({ kind: 'alike', bill: last })
    expect(twinOf(bill({ number: '119', date: '2027-04-19' }), [last])?.kind).toBe('alike')
    expect(twinOf(bill({ number: '119', date: '2027-04-20' }), [last])).toBeNull()
  })
  it('is settled once a person has said so', () => expect(twinOf(bill({ number: '119', date: '2027-03-12', differentFrom: last.id }), [last])).toBeNull())
})
it('finds the gap between a total and its lines', () => {
  const lines = [{ name: 'a', qty: 1, price: 4000, amount: 4000 }]
  expect(gapOf(bill({ lines, extras: [{ name: 'Delivery', amount: 500 }] }))).toBe(500)
  expect(gapOf(bill({ lines, total: 3900 }))).toBe(-100)
  expect(gapOf(bill({ lines: [] }))).toBe(0)
})
describe('prices', () => {
  const at = (price: number, b: Partial<Bill>) => bill({ lines: [{ name: 'Lemons, case', qty: 2, price, amount: price * 2 }], total: price * 2, ...b })
  const jan = at(2000, { date: '2027-01-10', status: 'paid' }), feb = at(2800, { date: '2027-02-10', status: 'paid' })
  it('are compared with the bill just before', () => expect(movesIn(at(3150, {}), [jan, feb])).toMatchObject([{ before: 2800, now: 3150, since: '2027-02-10' }]))
  it('that stayed the same are left out', () => expect(movesIn(at(2800, {}), [jan, feb])).toEqual([]))
  it('count the latest move once, and not from a repeat', () => {
    const mar = at(3150, { status: 'new' }), repeat = at(9900, { status: 'new', number: feb.number })
    expect(allMoves([jan, feb, mar, repeat]).map((m) => m.now)).toEqual([3150])
  })
})

import type { Bill, Day, Facts } from './types'

/**
 * A bill's number the way everyone writes it. INV-4471, inv 4471 and 04471 are one number.
 * supabase/migrations holds the same rule in SQL, and both run the list in numbers.json.
 */
export function numberKey(number: string): string {
  const plain = number.toUpperCase().replace(/[^A-Z0-9]/g, '')
  const bare = plain.replace(/^(INVOICE|INV|BILL)*(NO)?(?=[0-9])/, '')
  return bare.replace(/(^|[A-Z])0+(?=[0-9])/g, '$1')
}
export const supplierKey = (name: string) => name.toUpperCase().replace(/&/g, 'AND').replace(/[^A-Z0-9]/g, '')

export const daysBetween = (a: Day, b: Day) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000)

export const sumOf = (f: Facts) => [...f.lines, ...f.extras].reduce((n, l) => n + l.amount, 0)
/** How much more the bill asks for than its own lines come to. */
export const gapOf = (f: Facts) => (f.total === null || f.lines.length === 0 ? 0 : f.total - sumOf(f))

export const missing = (f: Facts) => (['supplier', 'number', 'date', 'total'] as const).filter((k) => f[k] === null || f[k] === '')

const counts = (b: Bill) => b.status === 'to_pay' || b.status === 'paid'
const LOOKS_BACK = 45

export interface Twin { kind: 'same' | 'alike'; bill: Bill }
/** A bill we already owe or have paid that this one repeats, or could be mistaken for. */
export function twinOf(b: Bill, all: Bill[]): Twin | null {
  if (!b.supplier || !b.number) return null
  const theirs = all.filter((o) => o.id !== b.id && counts(o) && supplierKey(o.supplier!) === supplierKey(b.supplier!))
  const same = theirs.find((o) => numberKey(o.number!) === numberKey(b.number!))
  if (same) return { kind: 'same', bill: same }
  const alike = theirs
    .filter((o) => o.total === b.total && b.date && Math.abs(daysBetween(o.date!, b.date)) <= LOOKS_BACK)
    .sort((x, y) => Math.abs(daysBetween(x.date!, b.date!)) - Math.abs(daysBetween(y.date!, b.date!)))
  // One answer is enough. A standing order has a look-alike every week.
  if (!alike.length || alike.some((o) => o.id === b.differentFrom)) return null
  return { kind: 'alike', bill: alike[0] }
}

const itemKey = (name: string) => name.toUpperCase().replace(/[^A-Z0-9]/g, '')
export interface Move { name: string; supplier: string; before: number; now: number; qty: number; date: Day; since: Day; billId: string }

/** For each line, the price on that supplier's bill before this one. Repeats and bills put aside don't count. */
export function movesIn(b: Bill, all: Bill[]): Move[] {
  if (!b.supplier || !b.date) return []
  const before = all
    .filter((o) => o.id !== b.id && counts(o) && o.date! < b.date! && supplierKey(o.supplier!) === supplierKey(b.supplier!))
    .sort((x, y) => y.date!.localeCompare(x.date!))
  return b.lines.flatMap((l) => {
    for (const o of before) {
      const was = o.lines.find((x) => itemKey(x.name) === itemKey(l.name))
      if (was) return was.price === l.price ? [] : [{ name: l.name, supplier: b.supplier!, before: was.price, now: l.price, qty: l.qty, date: b.date!, since: o.date!, billId: b.id }]
    }
    return []
  })
}
/** The latest move of every item, biggest rise first. */
export function allMoves(all: Bill[]): Move[] {
  const latest = new Map<string, Move>()
  const real = all.filter((b) => counts(b) || (b.status === 'new' && twinOf(b, all)?.kind !== 'same'))
  for (const b of real.sort((x, y) => (x.date ?? '').localeCompare(y.date ?? ''))) for (const m of movesIn(b, all)) latest.set(supplierKey(m.supplier) + itemKey(m.name), m)
  return [...latest.values()].sort((x, y) => y.now / y.before - x.now / x.before)
}

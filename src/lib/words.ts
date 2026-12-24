import type { Day, Problem } from '../data/types'

export const money = (cents: number, sign = '$') => (cents < 0 ? '-' : '') + sign + (Math.abs(cents) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const part = (d: Day, o: Intl.DateTimeFormatOptions) => new Date(d).toLocaleDateString('en-US', { timeZone: 'UTC', ...o })
/** "Mar 9", with the year only when it isn't this one. */
export const short = (d: Day, today: Day) => part(d, { month: 'short', day: 'numeric', ...(d.slice(0, 4) !== today.slice(0, 4) && { year: 'numeric' }) }).replace(/ /g, '\u00a0')
export const long = (d: Day) => part(d, { month: 'short', day: 'numeric', year: 'numeric' })
export const when = (d: Day, today: Day) => {
  const n = Math.round((Date.parse(d) - Date.parse(today)) / 86_400_000)
  if (n < -1) return `${-n} days late`
  if (n === -1) return 'a day late'
  if (n === 0) return 'today'
  if (n === 1) return 'tomorrow'
  return n < 7 ? `on ${part(d, { weekday: 'long' })}` : `in ${n} days`
}
export const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

export const wrong: Record<Problem, string> = {
  same_bill: 'You already have this bill, so it stays off the pay list.',
  looks_alike: 'This looks like a bill you have. Check it first.',
  gap: "The total doesn't match its lines. Check it first.",
  incomplete: 'It needs a supplier, a number, a date and a total first.',
  locked: 'Someone has moved this bill already. The list is up to date now.',
  too_late: 'A payment can only be undone on the day it was marked.',
  not_a_pdf: "That file isn't a PDF we can open. Save the bill as a PDF and try again.",
  too_big: 'That file is over 10 MB. Try a smaller copy.',
  not_allowed: "You don't have access to that. Sign in again.",
  offline: "Can't reach the server. Check your connection and try again.",
}

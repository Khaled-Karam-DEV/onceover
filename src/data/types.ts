/** Money is whole cents. Days are 'YYYY-MM-DD'. */
export type Day = string

export interface Line { name: string; qty: number; price: number; amount: number }
export interface Extra { name: string; amount: number }

/** What a bill says. Anything the reader couldn't find is null, and a person types it in. */
export interface Facts {
  supplier: string | null
  number: string | null
  date: Day | null
  due: Day | null
  lines: Line[]
  extras: Extra[]
  total: number | null
}

/** Just in, waiting to be paid, paid, or put aside. */
export type Status = 'new' | 'to_pay' | 'paid' | 'aside'

export interface Bill extends Facts {
  id: string
  status: Status
  file: string
  addedAt: number
  paidOn: Day | null
  /** The bill a person looked at and said: no, that is another one. */
  differentFrom: string | null
  /** A person accepted a total that is not the sum of its lines. */
  gapAccepted: boolean
}

export type Problem = 'same_bill' | 'looks_alike' | 'gap' | 'incomplete' | 'locked' | 'too_late' | 'not_a_pdf' | 'too_big' | 'not_allowed' | 'offline'
export class Refused extends Error {
  code: Problem
  constructor(code: Problem) { super(code); this.code = code }
}

export interface Answers { different?: string; gap?: boolean }

/** Everything a screen may ask for. The demo and Supabase each have their own way of doing it. */
export interface Repo {
  readonly demo: boolean
  today(): Day
  list(): Promise<Bill[]>
  open(bill: Bill): Promise<ArrayBuffer>
  add(facts: Facts, pdf: ArrayBuffer): Promise<Bill>
  correct(id: string, facts: Facts): Promise<Bill>
  /** Onto the pay list. Refused when it is a bill we already have. */
  approve(id: string, answers: Answers): Promise<Bill>
  aside(id: string): Promise<Bill>
  /** Back among the new ones, from the pay list or from aside. */
  back(id: string): Promise<Bill>
  pay(id: string): Promise<Bill>
  /** Only on the day it was marked paid. */
  unpay(id: string): Promise<Bill>
}

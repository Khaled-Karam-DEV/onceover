import { createClient } from '@supabase/supabase-js'
import { Refused, type Bill, type Day, type Extra, type Line, type Problem, type Repo, type Status } from './types'

interface Row {
  id: string; status: Status; supplier: string | null; number: string | null; date: Day | null; due: Day | null
  lines: Line[]; extras: Extra[]; total: number | null; file: string; added_at: string; paid_on: Day | null; different_from: string | null; gap_accepted: boolean
}
const toBill = (r: Row): Bill => ({
  id: r.id, status: r.status, supplier: r.supplier, number: r.number, date: r.date, due: r.due, lines: r.lines, extras: r.extras, total: r.total,
  file: r.file, addedAt: Date.parse(r.added_at), paidOn: r.paid_on, differentFrom: r.different_from, gapAccepted: r.gap_accepted,
})

// A Record, so the compiler complains when types.ts gains a code that isn't here.
const codes: Record<Problem, true> = { same_bill: true, looks_alike: true, gap: true, incomplete: true, locked: true, too_late: true, not_a_pdf: true, too_big: true, not_allowed: true, offline: true }
/** The database refuses with a code. Anything else is a bug or a bad setup, and stays an ordinary error. */
function problem(error: { message: string }, status = 0): Error {
  if (Object.hasOwn(codes, error.message)) return new Refused(error.message as Problem)
  if (status === 401 || status === 403) return new Refused('not_allowed')
  if (status === 0 || status >= 500) return new Refused('offline')
  return new Error(error.message)
}

export interface Session { signedIn(): Promise<boolean>; signIn(email: string, password: string): Promise<boolean>; signOut(): Promise<void> }

export function supabaseRepo(url: string, key: string): Repo & { session: Session } {
  const db = createClient(url, key, { auth: { detectSessionInUrl: false } })
  let kitchen: Promise<{ id: string; timezone: string }> | null = null
  let zone: string | undefined
  const mine = () => (kitchen ??= (async () => {
    const { data, error, status } = await db.from('kitchens').select('id, timezone').limit(1).single()
    if (error) { kitchen = null; throw status === 406 ? new Refused('not_allowed') : problem(error, status) }
    zone = data.timezone
    return data
  })())
  async function call(fn: string, args: object): Promise<Bill> {
    const { data, error, status } = await db.rpc(fn, args)
    if (error) throw problem(error, status)
    return toBill(data as Row)
  }
  return {
    demo: false,
    today: () => new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()),
    async list() {
      const { id } = await mine()
      const all: Row[] = []
      // The API hands out a thousand rows at a time.
      for (;;) {
        const { data, error, status } = await db.from('bills').select('*').eq('kitchen_id', id).order('added_at').order('id').range(all.length, all.length + 999)
        if (error) throw problem(error, status)
        all.push(...(data as Row[]))
        if (data.length < 1000) return all.map(toBill)
      }
    },
    async open(bill) {
      const { data, error } = await db.storage.from('bills').download(bill.file)
      if (error) throw new Refused('offline')
      return data.arrayBuffer()
    },
    async add(facts, pdf) {
      const { id } = await mine()
      const file = `${id}/${crypto.randomUUID()}.pdf`
      const { error } = await db.storage.from('bills').upload(file, pdf, { contentType: 'application/pdf' })
      if (error) throw new Refused('offline')
      return call('add_bill', { kitchen: id, facts, file })
    },
    correct: (bill, facts) => call('correct_bill', { bill, facts }),
    approve: (bill, { different = null, gap = false }: { different?: string | null; gap?: boolean }) => call('approve_bill', { bill, different, gap }),
    aside: (bill) => call('put_aside', { bill }),
    back: (bill) => call('bring_back', { bill }),
    pay: (bill) => call('mark_paid', { bill }),
    unpay: (bill) => call('undo_paid', { bill }),
    session: {
      signedIn: async () => (await db.auth.getSession()).data.session !== null,
      async signIn(email, password) {
        const { error } = await db.auth.signInWithPassword({ email, password })
        if (error && (!error.status || error.status >= 500)) throw new Refused('offline')
        kitchen = null
        return !error
      },
      // Only here. The same person may still be at work on another machine.
      async signOut() {
        await db.auth.signOut({ scope: 'local' })
        // It works without a connection too. If the session is somehow still here, nobody should think it's gone.
        if ((await db.auth.getSession()).data.session) throw new Refused('offline')
        kitchen = null
      },
    },
  }
}

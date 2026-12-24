import { missing, gapOf, twinOf } from './rules'
import { openPdf } from '../lib/pdf'
import { Refused, type Bill, type Day, type Repo, type Status } from './types'

/** The bills are PDFs with dates on them, so the demo's day stands still. */
const TODAY: Day = '2027-03-12'
const start: [file: string, status: Status, paidOn?: Day][] = [
  ['ostrander-4402', 'paid', '2027-03-01'], ['harbor-7655', 'paid', '2027-03-08'], ['pell-20874', 'paid', '2027-03-05'], ['ostrander-4471', 'paid', '2027-03-09'],
  ['corvid-118', 'to_pay'], ['fennimore-2207', 'to_pay'], ['quill-00912', 'to_pay'],
  ['pell-20931', 'new'], ['ostrander-4471-email', 'new'], ['corvid-119', 'new'], ['harbor-7720', 'new'],
]
export const SAMPLE = 'quill-912-email'
export const fetchSample = async (name: string) => {
  const r = await fetch(`bills/${name}.pdf`).catch(() => { throw new Refused('offline') })
  if (!r.ok) throw new Refused('offline')
  return r.arrayBuffer()
}

/** Lives in this tab and starts again on reload. It keeps the same rules as the database. */
export function demoRepo(read: (pdf: ArrayBuffer) => Promise<Pick<Awaited<ReturnType<typeof openPdf>>, 'facts'>> = openPdf, get = fetchSample): Repo {
  const files = new Map<string, ArrayBuffer>()
  let bills: Bill[] = []
  let n = 0
  const make = (b: Partial<Bill> & Pick<Bill, 'file'>, facts: Awaited<ReturnType<typeof read>>['facts']): Bill =>
    ({ id: `b${++n}`, status: 'new', addedAt: n, paidOn: null, differentFrom: null, gapAccepted: false, ...b, ...facts })

  const opening = Promise.all(start.map(async ([name]) => {
    const pdf = await get(name)
    files.set(name, pdf)
    return (await read(pdf)).facts
  }))
  // Whoever asks first hears about a failure. This only keeps it from being reported twice.
  opening.catch(() => {})
  const ready = opening.then((all) => { bills = all.map((facts, i) => make({ file: start[i][0], status: start[i][1], paidOn: start[i][2] ?? null }, facts)) })
  ready.catch(() => {})

  async function change(id: string, from: Status[], f: (b: Bill) => Partial<Bill>): Promise<Bill> {
    await ready
    const b = bills.find((b) => b.id === id)
    if (!b || !from.includes(b.status)) throw new Refused('locked')
    const next = { ...b, ...f(b) }
    bills = bills.map((o) => (o.id === id ? next : o))
    return next
  }
  return {
    demo: true,
    today: () => TODAY,
    list: async () => { await ready; return bills },
    open: async (b) => files.get(b.file) ?? get(b.file),
    async add(facts, pdf) {
      await ready
      const file = `mine-${n + 1}`
      files.set(file, pdf)
      const b = make({ file }, facts)
      bills = [...bills, b]
      return b
    },
    correct: (id, facts) => change(id, ['new'], () => ({ ...facts, gapAccepted: false, differentFrom: null })),
    approve: (id, { different, gap }) => change(id, ['new'], (b) => {
      if (missing(b).length) throw new Refused('incomplete')
      const asked = { ...b, differentFrom: different ?? b.differentFrom, gapAccepted: gapOf(b) !== 0 && (gap ?? b.gapAccepted) }
      const twin = twinOf(asked, bills)
      if (twin) throw new Refused(twin.kind === 'same' ? 'same_bill' : 'looks_alike')
      if (gapOf(b) !== 0 && !asked.gapAccepted) throw new Refused('gap')
      return { ...asked, status: 'to_pay' }
    }),
    aside: (id) => change(id, ['new'], () => ({ status: 'aside' })),
    back: (id) => change(id, ['to_pay', 'aside'], () => ({ status: 'new', gapAccepted: false, differentFrom: null })),
    pay: (id) => change(id, ['to_pay'], () => ({ status: 'paid', paidOn: TODAY })),
    unpay: (id) => change(id, ['paid'], (b) => {
      if (b.paidOn !== TODAY) throw new Refused('too_late')
      return { status: 'to_pay', paidOn: null }
    }),
  }
}

import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from 'motion/react'
import { useState } from 'react'
import type { Bill } from '../data/types'
import { toXlsx } from '../data/xlsx'
import { slide } from '../lib/motion'
import { useBook } from '../lib/store'
import { money, short, when } from '../lib/words'

export function Pay() {
  const { bills, repo, run, busy } = useBook()
  const still = useReducedMotion()
  const [paying, setPaying] = useState<string | null>(null)
  const today = repo.today()
  const owed = bills!.filter((b) => b.status === 'to_pay').sort((a, b) => (a.due ?? '9').localeCompare(b.due ?? '9'))
  const paid = bills!.filter((b) => b.status === 'paid').sort((a, b) => b.paidOn!.localeCompare(a.paidOn!))
  const aside = bills!.filter((b) => b.status === 'aside')
  const next = owed[0]

  const pay = async (b: Bill) => {
    if (paying || busy) return
    setPaying(b.id)
    // The yellow sheet has to be over the blue one before the slip can move.
    if (!still) await new Promise((r) => setTimeout(r, 420))
    await run(() => repo.pay(b.id), { text: `Marked ${b.supplier} as paid`, undo: () => repo.unpay(b.id) })
    setPaying(null)
  }
  const save = () => {
    const url = URL.createObjectURL(new Blob([toXlsx([...owed, ...paid])], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }))
    Object.assign(document.createElement('a'), { href: url, download: `bills-${today}.xlsx` }).click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  const slip = (b: Bill, says: string, act?: React.ReactNode, late = false) => (
    <motion.li key={b.id} layout={still ? false : 'position'} layoutId={still ? undefined : `slip-${b.id}`} transition={slide} className={`slip ${b.status}`}>
      <a href={`#/bills/${b.id}`}><b>{b.supplier}</b><span>{b.number}</span></a>
      <span className={late ? 'due late' : 'due'}>{says}</span>
      <b className="sum">{money(b.total!)}</b>
      {act}
      <AnimatePresence>{paying === b.id && !still && <motion.i className="film" initial={{ x: '103%' }} animate={{ x: 0 }} transition={{ duration: 0.4, ease: [0.5, 0, 0.1, 1] }} />}</AnimatePresence>
    </motion.li>
  )
  return (
    <main className="pay">
      <header className="head"><h1>{owed.length ? `${money(owed.reduce((n, b) => n + b.total!, 0))} to pay` : 'Nothing to pay'}</h1>
        <p>{next ? `Next is ${next.supplier}, ${next.due ? `due ${when(next.due, today)}` : 'with no due date'}.` : 'Bills you approve show up here, soonest first.'}</p></header>
      <LayoutGroup>
        <section aria-label="To pay"><h2>To pay</h2>
          <ul>{owed.map((b) => slip(b, b.due ? `Due ${short(b.due, today)}` : 'No due date', <button className="main" disabled={busy || paying !== null} onClick={() => void pay(b)} aria-label={`Mark as paid, ${b.supplier} ${b.number}`}>Mark as paid</button>, !!b.due && b.due < today))}</ul>
          {!owed.length && <p className="none">The list is clear.</p>}
        </section>
        <section aria-label="Paid"><h2>Paid <button className="link" onClick={save} disabled={!owed.length && !paid.length}>Save it all to Excel</button></h2>
          <ul>{paid.map((b) => slip(b, `Paid ${short(b.paidOn!, today)}`))}</ul>
          {!paid.length && <p className="none">Nothing paid yet.</p>}
        </section>
      </LayoutGroup>
      {aside.length > 0 && <section aria-label="Put aside" className="asides"><h2>Put aside</h2><ul>{aside.map((b) => slip(b, 'Won’t be paid', <button className="link" disabled={busy} onClick={() => void run(() => repo.back(b.id), { text: `${b.supplier} is back with your new bills` })}>Bring it back</button>))}</ul></section>}
    </main>
  )
}

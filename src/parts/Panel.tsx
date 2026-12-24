import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { gapOf, missing, movesIn, sumOf, supplierKey, type Move, type Twin } from '../data/rules'
import type { Bill } from '../data/types'
import { usePage } from '../lib/hooks'
import { quick, slide } from '../lib/motion'
import { useBook } from '../lib/store'
import { count, long, money, short, when } from '../lib/words'
import { Editor } from './Editor'
import { EACH, FLY, OPEN } from './Flight'
import { Strips } from './Strips'

/** Coming down on the table, being read, read, the old bill coming in under it, and the two of them as one. */
export type Phase = 'landing' | 'reading' | 'read' | 'matching' | 'matched'

function finding(b: Bill, twin: Twin | null, phase: Phase, all: Bill[], today: string): [head: string, say: string] {
  const s = (d: string) => short(d, today)
  if (b.status === 'to_pay') return [`${money(b.total!)} to pay`, b.due ? `Due ${when(b.due, today)}, ${s(b.due)}.` : 'No due date on it.']
  if (b.status === 'paid') return [`Paid on ${s(b.paidOn!)}`, `${money(b.total!)} to ${b.supplier}.`]
  if (b.status === 'aside') return ['Put aside', "It isn't on your pay list, and it won't be paid."]
  if (phase === 'landing' || phase === 'reading') return ['Reading it', 'Every figure comes off the paper itself.']
  if (phase === 'matching') return ['Haven’t we seen this?', `Laying it over ${twin!.bill.number}, from ${s(twin!.bill.date!)}.`]
  if (twin?.kind === 'same') {
    const o = twin.bill, spelled = o.number !== b.number ? ' Only the number is written another way.' : ''
    return o.status === 'paid' ? [`You paid this on ${s(o.paidOn!)}`, `It’s the same bill.${spelled}`] : ['You already have this one', `It’s on your pay list.${spelled}`]
  }
  if (twin && supplierKey(twin.bill.supplier!) !== supplierKey(b.supplier!)) return ['Same bill, another name?', `${twin.bill.supplier} charged ${money(b.total!)} too, under the same number. What differs is lit up.`]
  if (twin) return ['Same amount, new bill?', `${b.supplier} also charged ${money(b.total!)} on ${s(twin.bill.date!)}. What differs is lit up.`]
  const gone = missing(b)
  if (gone.length) return ['Some of it is missing', `We couldn’t find the ${gone.join(', the ').replace(/, the ([^,]*)$/, ' or the $1')}. Type it in from the paper.`]
  const gap = gapOf(b)
  if (gap) return [`${money(Math.abs(gap))} too ${gap > 0 ? 'much' : 'little'}`, `The lines come to ${money(sumOf(b))}. The bill asks for ${money(b.total!)}.`]
  const ups = movesIn(b, all).filter((m) => m.now > m.before)
  if (ups.length) return [ups.length === 1 ? 'One price went up' : `${['', '', 'Two', 'Three', 'Four', 'Five'][ups.length] ?? ups.length} prices went up`, `That’s ${money(ups.reduce((n, m) => n + Math.round((m.now - m.before) * m.qty), 0))} more on this bill than at the old prices.`]
  return ['Nothing odd here', 'It adds up, it’s new, and the prices haven’t moved.']
}

export function Head({ bill, twin, phase }: { bill: Bill | undefined; twin: Twin | null; phase: Phase }) {
  const { bills, repo } = useBook()
  const still = useReducedMotion()
  const [head, say] = bill ? finding(bill, twin, phase, bills!, repo.today()) : ['All caught up', 'Every bill that came in has been dealt with.']
  return (
    <header className="head" aria-live="polite" tabIndex={-1}>
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.div key={head} initial={still ? { opacity: 0 } : { y: 26, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.08 } }} transition={slide}>
          <h1>{head}</h1>
          <p>{say}</p>
        </motion.div>
      </AnimatePresence>
    </header>
  )
}

export function Body({ bill: b, twin, phase, order, held, onLit, leave, different, onDifferent }: {
  bill: Bill; twin: Twin | null; phase: Phase; order: string[]; held: boolean; onLit: (key: string | null) => void
  leave: (how: 'pay' | 'aside', f: () => Promise<Bill>, says: string) => void
  /** The bill a person has just said this one isn't. */
  different: string | null; onDifferent: (id: string | null) => void
}) {
  const { bills, repo, run, busy } = useBook()
  const [editing, setEditing] = useState(false)
  const today = repo.today()
  // Closing the form puts you back on the button that opened it.
  const box = useRef<HTMLElement>(null), was = useRef(false)
  useEffect(() => {
    if (was.current && !editing) (box.current?.querySelector<HTMLElement>('[data-fix]') ?? document.querySelector<HTMLElement>('.head'))?.focus({ preventScroll: true })
    was.current = editing
  }, [editing])
  // While it's on its way out the buttons are gone, so a second fast tap has nothing to land on.
  const shown = !held && (phase === 'read' || phase === 'matched')
  const verdict = phase === 'matched' ? twin : null
  const gap = gapOf(b), moves = b.status === 'new' ? movesIn(b, bills!) : []

  const { page } = usePage(b)
  const approve = (answers = {}) => leave('pay', () => repo.approve(b.id, { ...(different && { different }), ...answers }), `${b.supplier}, ${money(b.total!)}, is on your pay list`)
  const aside = () => leave('aside', () => repo.aside(b.id), 'Put aside. It won’t be paid')
  const fix = (label = 'Fix a figure', main = false) => <button data-fix className={main ? 'main' : 'link'} onClick={() => setEditing(true)}>{label}</button>
  const putAside = (label = 'Put it aside', main = false) => <button className={main ? 'main' : 'link'} disabled={busy} onClick={aside}>{label}</button>

  if (editing) return <Editor bill={b} busy={busy} onClose={() => setEditing(false)} onSave={async (facts) => { if (await run(() => repo.correct(b.id, facts))) { onDifferent(null); setEditing(false) } }} />

  let acts
  if (b.status === 'to_pay') acts = <><button className="main" disabled={busy} onClick={() => void run(() => repo.pay(b.id), { text: `Marked ${b.supplier} as paid`, undo: () => repo.unpay(b.id) })}>Mark as paid</button><button className="link" disabled={busy} onClick={() => void run(() => repo.back(b.id))}>Take it off the list</button></>
  else if (b.status === 'paid') acts = b.paidOn === today ? <button className="link" disabled={busy} onClick={() => void run(() => repo.unpay(b.id))}>Undo the payment</button> : null
  else if (b.status === 'aside') acts = <button className="main" disabled={busy} onClick={() => void run(() => repo.back(b.id))}>Bring it back</button>
  else if (verdict?.kind === 'same') acts = <>{putAside('Put it aside', true)}{fix('The number is wrong')}</>
  else if (verdict) acts = <><button className="main" disabled={busy} onClick={() => (gap ? onDifferent(verdict.bill.id) : approve({ different: verdict.bill.id }))}>It’s a different bill</button>{putAside('It’s the same, put it aside')}</>
  else if (missing(b).length) acts = <>{fix('Type in the rest', true)}{putAside()}</>
  else if (gap) acts = <>{putAside('Put it aside', true)}<button className="link" disabled={busy} onClick={() => approve({ gap: true })}>Pay {money(b.total!)} anyway</button>{fix()}</>
  else acts = <><button className="main" disabled={busy} onClick={() => approve()}>Add to pay list</button>{fix()}{putAside()}</>

  return (
    <section ref={box} className="body" aria-label="What the bill says">
      {verdict ? (
        <motion.div className="pair" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={quick}>
          <Slip stock="new" says="This one" b={b} today={today} />
          <motion.div initial={{ x: -22 }} animate={{ x: 0 }} transition={slide}><Slip stock={verdict.bill.status} says={verdict.bill.status === 'paid' ? `Paid ${short(verdict.bill.paidOn!, today)}` : 'On your pay list'} b={verdict.bill} today={today} /></motion.div>
        </motion.div>
      ) : (
        <Figures b={b} phase={phase} order={order} moves={moves} gap={b.status === 'new' && shown ? gap : 0} onLit={onLit} />
      )}
      {b.status === 'new' && page && page.pages > 1 && <p className="pages">This PDF has {page.pages} pages. Only the first was read, so look at the rest before you pay.</p>}
      <div className={shown ? 'acts' : 'acts wait'} inert={!shown}>{acts}</div>
    </section>
  )
}

const Slip = ({ stock, says, b, today }: { stock: string; says: string; b: Bill; today: string }) => (
  <div className={`strip ${stock}`}><span>{says}</span><b>{b.number}</b><span>{short(b.date!, today)}</span><b>{money(b.total!)}</b></div>
)

function Figures({ b, phase, order, moves, gap, onLit }: { b: Bill; phase: Phase; order: string[]; moves: Move[]; gap: number; onLit: (key: string | null) => void }) {
  const { repo } = useBook()
  // A figure turns up in its place just as the one from the paper gets there.
  const cell = (key: string) => ({
    'data-cell': key,
    className: phase === 'landing' ? 'cell unread' : phase === 'reading' ? 'cell coming' : 'cell',
    style: phase === 'reading' ? { animationDelay: `${order.indexOf(key) * EACH + OPEN + FLY * 0.82}s` } : undefined,
    onPointerEnter: () => onLit(key), onPointerLeave: () => onLit(null),
  })
  const none = <em>not found</em>
  return (
    <div className="figures">
      <dl>
        <div><dt>From</dt><dd><span {...cell('supplier')}>{b.supplier ?? none}</span></dd></div>
        <div><dt>Number</dt><dd><span {...cell('number')}>{b.number ?? none}</span></dd></div>
        <div><dt>Date</dt><dd><span {...cell('date')}>{b.date ? long(b.date) : none}</span></dd></div>
        <div><dt>Due</dt><dd><span {...cell('due')}>{b.due ? long(b.due) : none}</span></dd></div>
      </dl>
      <table>
        <thead className="sr"><tr><th>Item</th><th>Quantity</th><th>Price</th><th>Amount</th></tr></thead>
        <tbody>
          {b.lines.map((l, i) => {
            const m = phase === 'read' ? moves.find((m) => m.name === l.name) : undefined
            return (
              <tr key={i}>
                <td><span {...cell(`line.${i}.name`)}>{l.name}</span>
                  {m && <motion.div className="move" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={quick}><Strips small over={{ size: m.now, stock: 'new' }} under={{ size: m.before, stock: 'paid' }} />{money(m.before)} on {short(m.since, repo.today())}</motion.div>}</td>
                <td><span {...cell(`line.${i}.qty`)}>{l.qty}</span></td>
                <td><span {...cell(`line.${i}.price`)}>{money(l.price, '')}</span></td>
                <td><span {...cell(`line.${i}.amount`)}>{money(l.amount, '')}</span></td>
              </tr>
            )
          })}
          {b.extras.map((e, i) => <tr key={`e${i}`}><td>{e.name}</td><td /><td /><td><span {...cell(`extra.${i}`)}>{money(e.amount, '')}</span></td></tr>)}
        </tbody>
        <tfoot><tr><th colSpan={2} scope="row">Total</th><td colSpan={2}><span {...cell('total')}>{b.total === null ? none : money(b.total)}</span></td></tr></tfoot>
      </table>
      {gap !== 0 && (
        <motion.div className="gap" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={quick}>
          <Strips over={{ size: Math.max(b.total!, 1), stock: 'new' }} under={{ size: Math.max(sumOf(b), 1), stock: 'paid' }} />
          <p><span>{count(b.lines.length + b.extras.length, 'line')} come to {money(sumOf(b))}</span><b>{money(Math.abs(gap))} {gap > 0 ? 'over' : 'short'}</b></p>
        </motion.div>
      )}
    </div>
  )
}

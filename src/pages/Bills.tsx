import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { SAMPLE } from '../data/demo'
import { fit, type Box } from '../data/read'
import { twinOf, type Twin } from '../data/rules'
import type { Bill } from '../data/types'
import { go, usePage, useRoute, useWide } from '../lib/hooks'
import { nudge, quick, slide } from '../lib/motion'
import type { Page } from '../lib/pdf'
import { useBook } from '../lib/store'
import { count } from '../lib/words'
import { EACH, Flight } from '../parts/Flight'
import { Body, Head, type Phase } from '../parts/Panel'
import { Sheet, place } from '../parts/Sheet'

/** How far each bill has got on the table. Kept while you look at the other pages, so nothing is read out twice. */
const got = new Map<string, Phase>()
/** Where a sheet goes when it leaves the table. */
type Way = 'pay' | 'aside' | 'swap'

const orderOf = (b: Bill) => ['supplier', 'number', 'date', 'due', ...b.lines.flatMap((_, i) => ['name', 'qty', 'price', 'amount'].map((c) => `line.${i}.${c}`)), ...b.extras.map((_, i) => `extra.${i}`), 'total']

export function Bills({ onFiles, onSample }: { onFiles: (files: FileList) => void; onSample: () => void }) {
  const { bills: all, repo, run } = useBook()
  const bills = all!
  const { id } = useRoute()
  const still = useReducedMotion()
  const [held, setHeld] = useState<string | null>(null)
  const [, redraw] = useState(0)
  const way = useRef<Way>('swap')
  const waiting = bills.filter((b) => b.status === 'new')
  const bill = bills.find((b) => b.id === (held ?? id)) ?? waiting[0]
  // Told it's another bill, and the total still has to be looked at. Both answers go in together.
  const [other, setOther] = useState<{ bill: string; from: string } | null>(null)
  const different = other && other.bill === bill?.id ? other.from : null
  const twin = useMemo(() => (bill?.status === 'new' ? twinOf(different ? { ...bill, differentFrom: different } : bill, bills) : null), [bill, bills, different])
  const phase: Phase = !bill ? 'read' : got.get(bill.id) ?? (bill.status !== 'new' ? 'read' : still ? (twin ? 'matched' : 'read') : 'landing')
  // Read, but the old one isn't under it yet. Until it is, there is no answer to show and nothing to press.
  const told: Phase = phase === 'read' && twin ? 'matching' : phase
  const step = useCallback((id: string, p: Phase) => { got.set(id, p); redraw((n) => n + 1) }, [])
  const [lit, setLit] = useState<string | null>(null)

  // Nobody has to watch the reading to the end.
  useEffect(() => {
    if (phase !== 'reading' || !bill) return
    const skip = () => step(bill.id, 'read')
    addEventListener('pointerdown', skip); addEventListener('keydown', skip)
    return () => { removeEventListener('pointerdown', skip); removeEventListener('keydown', skip) }
  }, [phase, bill, step])

  const leave = async (how: Way, f: () => Promise<Bill>, text: string) => {
    way.current = how
    setHeld(bill.id)
    const done = await run(f, { text, undo: (b) => { got.set(b.id, 'read'); return repo.back(b.id) } })
    // Long enough to see the paper change colour before it goes.
    if (done && how === 'pay' && !still) await new Promise((r) => setTimeout(r, 380))
    setHeld(null)
    if (done) setOther(null)
    if (done) { go('/bills'); document.querySelector<HTMLElement>('.head')?.focus({ preventScroll: true }) }
  }
  const pick = (b: Bill) => { way.current = 'swap'; go(`/bills/${b.id}`) }

  return (
    <main className={`bills ${phase === 'matching' || phase === 'matched' ? 'lit' : ''}`}>
      <Pile bills={waiting.filter((b) => b.id !== bill?.id)} onPick={pick} onFiles={onFiles} onSample={onSample} />
      <div className="table">
        <AnimatePresence custom={way} initial>
          {bill && <OnTable key={bill.id} bill={bill} twin={twin} phase={phase} step={step} lit={lit} way={way} />}
        </AnimatePresence>
        {!bill && <Empty onFiles={onFiles} />}
      </div>
      <Head bill={bill} twin={twin} phase={told} />
      {bill && <Body key={bill.id} bill={bill} twin={twin} phase={told} order={orderOf(bill)} onLit={setLit} held={held !== null} leave={leave} different={different}
        onDifferent={(from) => { setOther(from ? { bill: bill.id, from } : null); if (from) document.querySelector<HTMLElement>('.head')?.focus({ preventScroll: true }) }} />}
    </main>
  )
}

/** The next five are enough to pick from. The count says how many are under them. */
function Pile({ bills, onPick, onFiles, onSample }: { bills: Bill[]; onPick: (b: Bill) => void; onFiles: (f: FileList) => void; onSample: () => void }) {
  const { repo, bills: all } = useBook()
  const tried = all!.some((b) => b.number === 'QP 912')
  return (
    <aside className="pile" aria-label="Waiting">
      <ul>
        <AnimatePresence mode="popLayout" initial={false}>
          {bills.slice(0, 5).map((b, i) => (
            <motion.li key={b.id} layout="position" transition={slide} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0 } }} style={{ rotate: [-2.2, 1.6, -0.8, 2][i % 4] }}>
              <Thumb bill={b} onPick={onPick} />
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
      <div className="add">
        {bills.length > 0 && <b>{count(bills.length, 'more bill')} waiting</b>}
        <span><span className="drops">Drop a PDF anywhere, or </span><label className="link">choose a file<input type="file" accept="application/pdf" multiple onChange={(e) => { if (e.target.files) onFiles(e.target.files); e.target.value = '' }} /></label></span>
        {repo.demo && !tried && <button className="link" onClick={onSample} data-sample={SAMPLE}>Try a sample bill</button>}
      </div>
    </aside>
  )
}

function Thumb({ bill, onPick }: { bill: Bill; onPick: (b: Bill) => void }) {
  const { page } = usePage(bill)
  return <button className="thumb" data-thumb={bill.id} onClick={() => onPick(bill)}><Sheet page={page} stock="new" alt="" /><span>{bill.supplier ?? 'Unknown supplier'}</span></button>
}

function OnTable({ bill, twin, phase, step, lit, way }: { bill: Bill; twin: Twin | null; phase: Phase; step: (id: string, p: Phase) => void; lit: string | null; way: { current: Way } }) {
  const { page, failed } = usePage(bill)
  const { page: old, failed: lost } = usePage(twin?.bill)
  const still = useReducedMotion(), wide = useWide()
  const sheet = useRef<HTMLDivElement>(null)
  const [down, setDown] = useState(phase !== 'landing')
  const [apart, setApart] = useState(false)
  const order = useMemo(() => orderOf(bill), [bill])
  // It comes off the pile, from exactly where it was lying.
  const [from] = useState(() => {
    const thumb = document.querySelector(`[data-thumb="${bill.id}"] .sheet`)?.getBoundingClientRect(), table = document.querySelector('.table')?.getBoundingClientRect()
    if (!thumb || !table) return { x: -innerWidth * 0.7, y: 40, rotate: -7, scale: 1 }
    return { x: thumb.x + thumb.width / 2 - table.x - table.width / 2, y: thumb.y + thumb.height / 2 - table.y - table.height / 2, rotate: -2, scale: thumb.width / table.width }
  })
  const id = bill.id
  useEffect(() => { if (down && page && phase === 'landing') step(id, 'reading') }, [down, page, phase, step, id])
  useEffect(() => { if (failed && phase === 'landing') step(id, 'read') }, [failed, phase, step, id])
  // If either paper can't be drawn there is nothing to lay over, so it goes straight to the answer.
  useEffect(() => { if (phase === 'read' && twin && (old || lost)) step(id, still || lost || failed ? 'matched' : 'matching') }, [phase, twin, old, lost, failed, still, step, id])
  // Once nothing matches any more, after a corrected number, the old sheet has no business here.
  useEffect(() => { if (!twin && (phase === 'matching' || phase === 'matched')) step(id, 'read') }, [twin, phase, step, id])
  const over = twin && old && page && (phase === 'matching' || phase === 'matched')

  return (
    <motion.div className="on" initial={still ? { opacity: 0 } : from} animate={{ x: 0, y: 0, rotate: 0, scale: 1, opacity: 1 }} transition={still ? quick : { ...slide, delay: way.current === 'swap' ? 0 : 0.14 }}
      custom={way} variants={{ exit: (w: { current: Way }) => exits(still ? 'still' : w.current) }} exit="exit" onAnimationComplete={(v) => { if (v !== 'exit') setDown(true) }}>
      <AnimatePresence>
        {over && <Under key="old" now={page} old={old} twin={twin} landed={phase === 'matched'} apart={apart} onLanded={() => step(id, 'matched')} />}
      </AnimatePresence>
      <motion.div ref={sheet} className={phase === 'matched' ? 'top grab' : 'top'} drag={phase === 'matched' ? (wide ? true : 'x') : false} dragSnapToOrigin dragMomentum={false} dragElastic={1} dragTransition={{ bounceStiffness: 260, bounceDamping: 32 }}
        animate={apart && over ? { x: '8%', y: '-2%', rotate: 0 } : { x: 0, y: 0, rotate: 0 }} transition={slide}>
        <Sheet page={page} stock={bill.status} alt={`The bill from ${bill.supplier ?? 'an unknown supplier'}`}>
          {page && phase !== 'landing' && !over && order.map((k, i) => page.at[k] && <i key={k} className={lit === k ? 'window lit' : 'window'} style={{ ...place(page.at[k], page), animationDelay: phase === 'reading' ? `${i * EACH}s` : '-9s' }} />)}
          {over && phase === 'matched' && oddOnes(old, page).map((b, i) => <i key={i} className="window odd" style={place(b, page, 4)} />)}
        </Sheet>
        {failed && <p className="torn">{failed}</p>}
      </motion.div>
      {over && phase === 'matched' && <button className="link apart" onClick={() => setApart(!apart)} aria-pressed={apart}>{apart ? 'Lay it back' : 'Pull them apart'}</button>}
      {phase === 'reading' && page && wide && !still && <Flight page={page} keys={order} sheet={sheet} onDone={() => step(id, 'read')} />}
      {phase === 'reading' && !wide && <Later onDone={() => step(id, 'read')} after={order.length * EACH + 0.5} />}
    </motion.div>
  )
}

/** What the two bills don't share, from either of them, in the new one's measures. */
function oddOnes(old: Page, now: Page): Box[] {
  const f = fit(old.words, now.words)
  return [...f.odd, ...fit(now.words, old.words).odd.map((b) => ({ x: b.x * f.k + f.x, y: b.y * f.k + f.y, w: b.w * f.k, h: b.h * f.k }))]
}

const exits = (w: Way | 'still') => ({
  still: { opacity: 0, transition: { duration: 0.12 } },
  pay: { x: '38%', y: '-62%', scale: 0.07, rotate: 9, opacity: [1, 1, 0], transition: { duration: 0.55, ease: [0.6, 0, 0.3, 1] as const, opacity: { duration: 0.55, times: [0, 0.85, 1] } } },
  aside: { y: '118%', rotate: -9, transition: { duration: 0.5, ease: [0.6, 0, 0.7, 0.4] as const } },
  swap: { x: '-110%', scale: 0.25, rotate: -5, opacity: 0, transition: { duration: 0.4, ease: [0.5, 0, 0.3, 1] as const } },
})[w]

function Later({ after, onDone }: { after: number; onDone: () => void }) {
  const done = useRef(onDone)
  done.current = onDone
  useEffect(() => { const t = setTimeout(() => done.current(), after * 1000); return () => clearTimeout(t) }, [after])
  return null
}

/**
 * The bill we already have, sliding in under the new one: roughly there, a push, then one more until the two are one.
 * The outer box moves like a hand would. The inner one holds the exact fit worked out from the words.
 */
function Under({ now, old, twin, landed, apart, onLanded }: { now: Page; old: Page; twin: Twin; landed: boolean; apart: boolean; onLanded: () => void }) {
  const f = useMemo(() => fit(old.words, now.words), [old, now])
  const [straight] = useState(landed)
  return (
    <motion.div className="under" initial={straight ? false : { x: '150%', y: '-5%', rotate: 9 }}
      animate={straight ? { x: 0 } : { x: ['150%', '6%', '6%', '1.8%', '1.8%', '0%'], y: ['-5%', '3%', '3%', '-0.9%', '-0.9%', '0%'], rotate: [9, 4.2, 4.2, -1.1, -1.1, 0] }}
      transition={straight ? undefined : { duration: 2.1, times: [0, 0.4, 0.45, 0.66, 0.72, 1], ease: [[0.16, 1, 0.3, 1], 'linear', nudge, 'linear', nudge] }}
      exit={{ x: '130%', rotate: 5, transition: { duration: 0.4, ease: [0.6, 0, 0.8, 0.4] } }} onAnimationComplete={() => { if (!landed) onLanded() }}>
      {/* Both give way, so neither ends up on the buttons. */}
      <motion.div initial={false} animate={apart ? { x: '-4%', y: '1%', rotate: -3 } : { x: 0, y: 0, rotate: 0 }} transition={slide}>
      <div style={{ transformOrigin: '0 0', transform: `translate(${(f.x / now.width) * 100}%, ${(f.y / now.height) * 100}%) scale(${(f.k * old.width) / now.width})` }}>
        <Sheet page={old} stock={twin.bill.status} alt={`The bill you already have, number ${twin.bill.number}`} />
      </div>
      </motion.div>
    </motion.div>
  )
}

function Empty({ onFiles }: { onFiles: (f: FileList) => void }) {
  return (
    <motion.label className="on empty" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.25 }}>
      <span>Drop a bill here</span><small>or choose a PDF</small>
      <input type="file" accept="application/pdf" multiple onChange={(e) => { if (e.target.files) onFiles(e.target.files); e.target.value = '' }} />
    </motion.label>
  )
}

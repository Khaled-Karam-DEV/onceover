import { useState } from 'react'
import { toCents, toQty } from '../data/read'
import type { Bill, Facts } from '../data/types'

const plain = (cents: number | null) => (cents === null ? '' : (cents / 100).toFixed(2))

/** Type over what was read. Amounts follow quantity and price, the total stays what the paper says. */
export function Editor({ bill, busy, onSave, onClose }: { bill: Bill; busy: boolean; onSave: (f: Facts) => void; onClose: () => void }) {
  const [top, setTop] = useState({ supplier: bill.supplier ?? '', number: bill.number ?? '', date: bill.date ?? '', due: bill.due ?? '', total: plain(bill.total) })
  const [lines, setLines] = useState(() => bill.lines.map((l) => ({ name: l.name, qty: String(l.qty), price: plain(l.price), amount: l.amount })))
  const [bad, setBad] = useState<string | null>(null)
  const set = (k: keyof typeof top) => (e: { target: { value: string } }) => setTop({ ...top, [k]: e.target.value })
  const setLine = (i: number, k: 'name' | 'qty' | 'price', value: string) => setLines(lines.map((l, j) => {
    if (j !== i) return l
    const next = { ...l, [k]: value }, qty = toQty(next.qty), price = toCents(next.price)
    return { ...next, amount: k !== 'name' && qty !== null && price !== null ? Math.round(qty * price) : l.amount }
  }))

  const save = (e: React.FormEvent) => {
    e.preventDefault()
    const total = top.total.trim() ? toCents(top.total) : null
    if (top.total.trim() && total === null) return setBad('Write the total like 1,081.80')
    const out = []
    for (const l of lines) {
      const qty = toQty(l.qty), price = toCents(l.price)
      if (qty === null || price === null) return setBad(`Check the quantity and price of ${l.name || 'the empty line'}`)
      out.push({ name: l.name.trim(), qty, price, amount: l.amount })
    }
    onSave({ supplier: top.supplier.trim() || null, number: top.number.trim() || null, date: top.date || null, due: top.due || null, total, lines: out, extras: bill.extras })
  }
  return (
    <form className="body editor" onSubmit={save} onKeyDown={(e) => { if (e.key === 'Escape') onClose() }}>
      <label className="full">Supplier<input value={top.supplier} onChange={set('supplier')} maxLength={200} /></label>
      <label>Number<input autoFocus value={top.number} onChange={set('number')} maxLength={60} onFocus={(e) => e.target.select()} /></label>
      <label>Total<input inputMode="decimal" value={top.total} onChange={set('total')} /></label>
      <label>Date<input type="date" value={top.date} onChange={set('date')} /></label>
      <label>Due<input type="date" value={top.due} onChange={set('due')} /></label>
      <ul className="full">
        {lines.map((l, i) => (
          <li key={i}>
            <input aria-label={`Item ${i + 1}`} value={l.name} onChange={(e) => setLine(i, 'name', e.target.value)} maxLength={300} />
            <input aria-label={`Quantity of item ${i + 1}`} inputMode="decimal" value={l.qty} onChange={(e) => setLine(i, 'qty', e.target.value)} />
            <input aria-label={`Price of item ${i + 1}`} inputMode="decimal" value={l.price} onChange={(e) => setLine(i, 'price', e.target.value)} />
          </li>
        ))}
      </ul>
      {bad && <p className="full bad" role="alert">{bad}</p>}
      <div className="acts full"><button className="main" disabled={busy}>Save the figures</button><button type="button" className="link" onClick={onClose}>Leave as it was</button></div>
    </form>
  )
}

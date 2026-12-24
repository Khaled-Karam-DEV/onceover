import { allMoves } from '../data/rules'
import { useBook } from '../lib/store'
import { money, short } from '../lib/words'
import { Strips } from '../parts/Strips'

export function Prices() {
  const { bills, repo } = useBook()
  const moves = allMoves(bills!), ups = moves.filter((m) => m.now > m.before)
  const more = ups.reduce((n, m) => n + Math.round((m.now - m.before) * m.qty), 0)
  const today = repo.today()
  return (
    <main className="prices">
      <header className="head"><h1>{ups.length ? `${money(more)} more` : 'Prices haven’t moved'}</h1>
        <p>{ups.length ? `That’s what ${ups.length === 1 ? 'one item' : `${ups.length} items`} added to your latest bills. Yellow is the old price, pink is the new one.` : 'When a supplier charges more or less than last time, the item shows up here.'}</p></header>
      <ol>
        {moves.map((m) => {
          const by = m.now - m.before
          return (
            <li key={m.supplier + m.name}>
              <a href={`#/bills/${m.billId}`}><b>{m.name}</b><span>{m.supplier}</span></a>
              <Strips over={{ size: m.now, stock: 'new' }} under={{ size: m.before, stock: 'paid old' }}>
                <span className="was">{money(m.before)}<small>{short(m.since, today)}</small></span>
              </Strips>
              <p><b>{money(m.now)}</b><span>{by > 0 ? 'up' : 'down'} {money(Math.abs(by))}, {Math.round((Math.abs(by) / m.before) * 100)}%</span></p>
            </li>
          )
        })}
      </ol>
    </main>
  )
}

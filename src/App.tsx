import { AnimatePresence, motion } from 'motion/react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { SAMPLE, fetchSample } from './data/demo'
import { go, useRoute } from './lib/hooks'
import { quick } from './lib/motion'
import { openPdf } from './lib/pdf'
import { explain, useBook } from './lib/store'
import { Bills } from './pages/Bills'
import { Pay } from './pages/Pay'
import { Prices } from './pages/Prices'
import { Mark } from './parts/Sheet'

const titles: Record<string, string> = { bills: 'Bills', pay: 'To pay', prices: 'Prices' }

export function App({ onSignOut }: { onSignOut?: () => Promise<void> }) {
  const { repo, bills, failed, load, run, tell } = useBook()
  const { page } = useRoute()
  const [over, setOver] = useState(false)
  const [opening, setOpening] = useState(false)

  const take = useCallback(async (name: string, get: () => Promise<ArrayBuffer>) => {
    setOpening(true)
    try {
      const pdf = await get(), { facts } = await openPdf(pdf)
      const b = await run(() => repo.add(facts, pdf), undefined, true)
      if (b) go(`/bills/${b.id}`)
    } catch (e) { tell(name ? `${name}: ${explain(e)}` : explain(e)) } finally { setOpening(false) }
  }, [repo, run, tell])
  const onFiles = useCallback(async (files: FileList) => { for (const f of [...files]) await take(files.length > 1 ? f.name : '', () => f.arrayBuffer()) }, [take])

  const depth = useRef(0)
  useEffect(() => {
    const has = (e: DragEvent) => e.dataTransfer?.types.includes('Files')
    const enter = (e: DragEvent) => { if (has(e)) { depth.current++; setOver(true) } }
    const out = (e: DragEvent) => { if (has(e) && --depth.current <= 0) { depth.current = 0; setOver(false) } }
    const move = (e: DragEvent) => { if (has(e)) e.preventDefault() }
    const drop = (e: DragEvent) => { if (!has(e)) return; e.preventDefault(); depth.current = 0; setOver(false); if (e.dataTransfer!.files.length) void onFiles(e.dataTransfer!.files) }
    addEventListener('dragenter', enter); addEventListener('dragleave', out); addEventListener('dragover', move); addEventListener('drop', drop)
    return () => { removeEventListener('dragenter', enter); removeEventListener('dragleave', out); removeEventListener('dragover', move); removeEventListener('drop', drop) }
  }, [onFiles])
  useEffect(() => { document.title = `${titles[page] ?? 'Bills'}, Onceover`; scrollTo(0, 0) }, [page])

  const link = (to: string, n?: number) => <a href={`#/${to}`} aria-current={page === to ? 'page' : undefined}>{titles[to]}{n ? <span>{n}</span> : null}</a>
  const of = (s: string) => bills?.filter((b) => b.status === s).length
  return (
    <>
      <header className="bar"><a className="logo" href="#/bills"><Mark />Onceover</a><nav aria-label="Main">{link('bills', of('new'))}{link('pay', of('to_pay'))}{link('prices')}</nav></header>
      {failed && !bills ? <main className="stop"><h1>That didn’t load</h1><p>{failed}</p><button className="main" onClick={() => void load()}>Try again</button></main>
        : !bills ? <main className="stop" aria-busy="true"><i className="blank" /><p className="sr">Opening your bills</p></main>
        : page === 'pay' ? <Pay /> : page === 'prices' ? <Prices />
        : <Bills onFiles={(f) => void onFiles(f)} onSample={() => void take('', () => fetchSample(SAMPLE))} />}
      <footer>{repo.demo ? 'A demo, with bills from invented suppliers. In here it’s always Friday, Mar 12, 2027. Reload to start again.' : <button className="link" onClick={() => void onSignOut?.().catch((e) => tell(explain(e)))}>Sign out</button>}</footer>
      <AnimatePresence>
        {(over || opening) && <motion.div className="dropping" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={quick}><motion.i initial={{ y: 30, rotate: 5 }} animate={{ y: 0, rotate: -2 }} transition={quick}><b>{over ? 'Let go to read it' : 'Opening it'}</b></motion.i></motion.div>}
      </AnimatePresence>
      <Toast />
    </>
  )
}

function Toast() {
  const { note, hush } = useBook()
  useEffect(() => { if (note) { const t = setTimeout(hush, 7000); return () => clearTimeout(t) } }, [note, hush])
  return (
    <div className="toasts" role="status">
      <AnimatePresence mode="popLayout">
        {note && <motion.div key={note.id} className="toast" initial={{ y: 30, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.1 } }} transition={quick}>{note.text}{note.undo && <button onClick={note.undo}>Undo</button>}</motion.div>}
      </AnimatePresence>
    </div>
  )
}

import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Refused, type Bill, type Repo } from '../data/types'
import { turns } from './turns'
import { wrong } from './words'

export interface Note { id: number; text: string; undo?: () => void }
interface Book {
  repo: Repo
  bills: Bill[] | null
  /** Set when the first load fails. */
  failed: string | null
  busy: boolean
  note: Note | null
  load(): Promise<void>
  /** Runs one change at a time. Says what went wrong, and answers whether it went through. A second tap is let go, a dropped file has to wait. */
  run(f: () => Promise<Bill>, says?: { text: string; undo?: (b: Bill) => Promise<Bill> }, wait?: boolean): Promise<Bill | null>
  tell(text: string): void
  hush(): void
}
const Context = createContext<Book | null>(null)
export const useBook = () => use(Context)!

export const explain = (e: unknown) => (e instanceof Refused ? wrong[e.code] : 'Something broke on our side. Try again.')

export function BookProvider({ repo, children }: { repo: Repo; children: ReactNode }) {
  const [bills, setBills] = useState<Bill[] | null>(null)
  const [failed, setFailed] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<Note | null>(null)
  const turn = useRef(turns()), n = useRef(0)
  const tell = useCallback((text: string, undo?: () => void) => setNote({ id: ++n.current, text, undo }), [])
  const load = useCallback(async () => {
    try { const all = await repo.list(); setBills(all); setFailed(null) } catch (e) { setFailed(explain(e)) }
  }, [repo])
  useEffect(() => { void load() }, [load])
  // Someone else in the kitchen may have been busy while this window was in the back.
  useEffect(() => {
    if (repo.demo) return
    const back = () => { if (document.visibilityState === 'visible') void load() }
    document.addEventListener('visibilitychange', back)
    return () => document.removeEventListener('visibilitychange', back)
  }, [repo, load])

  const run = useCallback<Book['run']>((f, says, wait) => turn.current(async () => {
    // A second tap lands here before React has drawn the button as busy.
    setBusy(true)
    try {
      const b = await f()
      setBills((all) => (all!.some((o) => o.id === b.id) ? all!.map((o) => (o.id === b.id ? b : o)) : [...all!, b]))
      if (says) { const { undo } = says; tell(says.text, undo && (() => { void run(() => undo(b)); setNote(null) })) } else setNote(null)
      return b
    } catch (e) {
      tell(explain(e))
      if (e instanceof Refused && ['locked', 'same_bill', 'looks_alike'].includes(e.code)) void load()
      return null
    } finally { setBusy(false) }
  }, wait), [load, tell])

  const book = useMemo<Book>(() => ({ repo, bills, failed, busy, note, load, run, tell, hush: () => setNote(null) }), [repo, bills, failed, busy, note, load, run, tell])
  return <Context value={book}>{children}</Context>
}

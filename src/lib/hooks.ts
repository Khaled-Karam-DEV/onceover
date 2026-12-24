import { useEffect, useState, useSyncExternalStore } from 'react'
import type { Bill } from '../data/types'
import { pageOf, type Page } from './pdf'
import { explain, useBook } from './store'

const watchHash = (f: () => void) => { addEventListener('hashchange', f); return () => removeEventListener('hashchange', f) }
export function useRoute(): { page: string; id: string | undefined } {
  const [, page = '', id] = useSyncExternalStore(watchHash, () => location.hash).split('/')
  return { page: page || 'bills', id }
}
export const go = (to: string) => { location.hash = to }

export function useMedia(query: string) {
  return useSyncExternalStore((f) => { const m = matchMedia(query); m.addEventListener('change', f); return () => m.removeEventListener('change', f) }, () => matchMedia(query).matches)
}
export const useWide = () => useMedia('(min-width: 1000px)')

/** The bill's page once it has been opened, or why it couldn't be. */
export function usePage(bill: Bill | null | undefined): { page: Page | null; failed: string | null } {
  const { repo } = useBook()
  const [got, set] = useState<{ file: string; page: Page | null; failed: string | null } | null>(null)
  const file = bill?.file
  useEffect(() => {
    if (!bill) return
    let on = true
    pageOf(bill, repo).then((page) => on && set({ file: bill.file, page, failed: null }), (e) => on && set({ file: bill.file, page: null, failed: explain(e) }))
    return () => { on = false }
    // The file is what matters. A bill that was corrected is still the same sheet.
  }, [file, repo])
  return got && got.file === file ? got : { page: null, failed: null }
}

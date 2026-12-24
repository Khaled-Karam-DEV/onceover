/** One piece of work at a time. A second one is let go, or with `wait`, has its turn after the first. */
export function turns() {
  let last: Promise<unknown> | null = null
  return async <T,>(work: () => Promise<T>, wait = false): Promise<T | null> => {
    if (last && !wait) return null
    while (last) await last
    const mine = (async () => { try { return await work() } finally { last = null } })()
    last = mine.catch(() => {})
    return mine
  }
}

import { motion } from 'motion/react'
import { useEffect, useRef, useState, type RefObject } from 'react'
import type { Box } from '../data/read'
import type { Page } from '../lib/pdf'

/** When each figure sets off, in seconds. */
export const EACH = 0.05, FLY = 0.52, OPEN = 0.12
export const flightTime = (n: number) => (n - 1) * EACH + OPEN + FLY

/** Lifts the read figures off the paper, in the paper's own ink, and carries each one to its place on the right. */
export function Flight({ page, keys, sheet, onDone }: { page: Page; keys: string[]; sheet: RefObject<HTMLElement | null>; onDone: () => void }) {
  const [paths, setPaths] = useState<{ key: string; box: Box; from: DOMRect; to: DOMRect; k: number }[]>([])
  const done = useRef(onDone)
  done.current = onDone
  useEffect(() => {
    const s = sheet.current!.getBoundingClientRect(), k = s.width / page.width
    setPaths(keys.flatMap((key) => {
      const box = page.at[key], cell = document.querySelector(`[data-cell="${key}"]`)
      if (!box || !cell) return []
      return [{ key, box, k, from: new DOMRect(s.x + box.x * k, s.y + (box.y - 3) * k, box.w * k, (box.h + 6) * k), to: cell.getBoundingClientRect() }]
    }))
    const t = setTimeout(() => done.current(), flightTime(keys.length) * 1000 + 120)
    return () => clearTimeout(t)
  }, [page, keys, sheet])
  return (
    <div className="flight" aria-hidden="true">
      {paths.map(({ key, box, from, to, k }) => {
        const size = Math.min(1.6, Math.max(0.5, Math.min(to.height * 0.8, 24) / from.height))
        const end = key.endsWith('name') || key === 'supplier' ? to.left : to.right - from.width * size
        const delay = keys.indexOf(key) * EACH + OPEN
        return (
          <motion.i key={key} style={{ left: from.x, top: from.y, width: from.width, height: from.height, backgroundImage: `url(${page.image})`, backgroundSize: `${page.width * k}px ${page.height * k}px`, backgroundPosition: `${-box.x * k}px ${-(box.y - 3) * k}px` }}
            initial={{ x: 0, y: 0, scale: 1, opacity: 0 }}
            animate={{ x: end - from.x, y: to.y + to.height / 2 - from.y - (from.height * size) / 2, scale: size, opacity: [0, 1, 1, 0] }}
            transition={{ delay, duration: FLY, ease: [0.5, 0, 0.1, 1], opacity: { delay, duration: FLY, times: [0, 0.05, 0.8, 1], ease: 'linear' } }} />
        )
      })}
    </div>
  )
}

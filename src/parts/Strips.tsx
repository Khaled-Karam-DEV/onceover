import { motion } from 'motion/react'
import type { ReactNode } from 'react'
import { slide } from '../lib/motion'

/** Two strips laid on each other. Whatever the longer one has over sticks out, and that part is the news. */
export function Strips({ under, over, small, children }: { under: { size: number; stock: string }; over: { size: number; stock: string }; small?: boolean; children?: ReactNode }) {
  const full = Math.max(under.size, over.size)
  return (
    <div className={small ? 'strips small' : 'strips'} aria-hidden={children ? undefined : true}>
      <i className={over.stock} style={{ width: `${(over.size / full) * 100}%` }} />
      <motion.i className={under.stock} style={{ width: `${(under.size / full) * 100}%` }} initial={{ x: '-108%' }} animate={{ x: 0 }} transition={{ ...slide, duration: 0.8, delay: 0.1 }} />
      {children}
    </div>
  )
}

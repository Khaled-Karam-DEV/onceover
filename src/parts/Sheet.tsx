import type { ReactNode } from 'react'
import type { Box } from '../data/read'
import type { Status } from '../data/types'
import type { Page } from '../lib/pdf'

export const place = (b: Box, page: Page, room = 3) => ({
  left: `${((b.x - room) / page.width) * 100}%`, top: `${((b.y - room) / page.height) * 100}%`,
  width: `${((b.w + room * 2) / page.width) * 100}%`, height: `${((b.h + room * 2) / page.height) * 100}%`,
})

/** A see-through sheet. Its colour says where the bill is in its life, and `children` are windows cut in the paper. */
export function Sheet({ page, stock, alt, children }: { page: Page | null; stock: Status; alt: string; children?: ReactNode }) {
  return (
    <div className={`sheet ${stock}`} style={page ? { aspectRatio: `${page.width} / ${page.height}` } : undefined}>
      {children}
      {page && <img src={page.image} alt={alt} draggable={false} />}
    </div>
  )
}

export function Mark() {
  return <svg className="mark" viewBox="0 0 26 26" aria-hidden="true"><path className="m1" d="M0 4h17v22H0z" /><path className="m2" d="M9 0h17v22H9z" /></svg>
}

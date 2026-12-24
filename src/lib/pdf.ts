import type { PDFDocumentProxy } from 'pdfjs-dist'
import { read, type Reading, type Word } from '../data/read'
import { Refused, type Bill, type Repo } from '../data/types'

export interface Page extends Reading { words: Word[]; width: number; height: number; image: string; /** How many the PDF has. Only the first is read. */ pages: number }

export const MOST_BYTES = 10 * 1024 * 1024

const engine = () => import('./pdfjs')

/** The words of the first page and where they are, with nothing drawn. */
export async function wordsOf(doc: PDFDocumentProxy): Promise<{ words: Word[]; width: number; height: number }> {
  const page = await doc.getPage(1)
  const { width, height } = page.getViewport({ scale: 1 })
  const { items } = await page.getTextContent()
  const words = items.flatMap((i) => {
    if (!('str' in i) || !i.str.trim()) return []
    const h = Math.hypot(i.transform[2], i.transform[3]) * 0.76
    return [{ text: i.str.trim(), x: i.transform[4], y: height - i.transform[5] - h, w: i.width, h }]
  })
  return { words, width, height }
}

export async function openPdf(bytes: ArrayBuffer): Promise<Page> {
  if (bytes.byteLength > MOST_BYTES) throw new Refused('too_big')
  const { getDocument } = await engine()
  let doc: PDFDocumentProxy
  // pdf.js takes the buffer away with it, so it gets a copy.
  try { doc = await getDocument({ data: bytes.slice(0) }).promise } catch { throw new Refused('not_a_pdf') }
  try {
    const { words, width, height } = await wordsOf(doc)
    const page = await doc.getPage(1)
    const viewport = page.getViewport({ scale: Math.min(3, Math.max(2, devicePixelRatio * 1.5)) * (612 / width) })
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(viewport.width); canvas.height = Math.round(viewport.height)
    // Only the ink is drawn. The paper is ours, and light comes through it.
    // Asking for the context first matters: pdf.js would ask for one that can't be see-through.
    canvas.getContext('2d')
    await page.render({ canvas, viewport, background: 'rgba(0,0,0,0)' }).promise
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done))
    return { ...read(words), words, width, height, image: URL.createObjectURL(blob!), pages: doc.numPages }
  } finally { void doc.loadingTask.destroy() }
}

const pages = new Map<string, Promise<Page>>()
/** A bill's page, opened once. */
export function pageOf(bill: Bill, repo: Repo): Promise<Page> {
  let page = pages.get(bill.file)
  if (!page) {
    page = repo.open(bill).then(openPdf)
    page.catch(() => pages.delete(bill.file))
    pages.set(bill.file, page)
  }
  return page
}

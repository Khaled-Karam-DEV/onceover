import { readFileSync } from 'node:fs'
import { strFromU8, unzipSync } from 'fflate'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { beforeEach, describe, expect, it } from 'vitest'
import { wordsOf } from '../lib/pdf'
import { demoRepo } from './demo'
import { read } from './read'
import type { Bill, Repo } from './types'
import { toXlsx } from './xlsx'

let repo: Repo
const open = async (pdf: ArrayBuffer) => read((await wordsOf(await getDocument({ data: new Uint8Array(pdf.slice(0)), verbosity: 0 }).promise)).words)
const get = async (name: string) => new Uint8Array(readFileSync(`public/bills/${name}.pdf`)).buffer as ArrayBuffer
const find = async (file: string): Promise<Bill> => (await repo.list()).find((b) => b.file === file)!
beforeEach(() => { repo = demoRepo(open, get) })

describe('the demo keeps the same rules as the database', () => {
  it("won't put the repeated dairy bill on the pay list, whatever it is told", async () => {
    const b = await find('ostrander-4471-email'), first = await find('ostrander-4471')
    await expect(repo.approve(b.id, {})).rejects.toThrow('same_bill')
    await expect(repo.approve(b.id, { different: first.id, gap: true })).rejects.toThrow('same_bill')
  })
  it('asks about the coffee, then takes the answer', async () => {
    const b = await find('corvid-119'), last = await find('corvid-118')
    await expect(repo.approve(b.id, {})).rejects.toThrow('looks_alike')
    await expect(repo.approve(b.id, { different: last.id })).resolves.toMatchObject({ status: 'to_pay', differentFrom: last.id })
  })
  it('asks about the fish, which costs $20.00 more than its lines', async () => {
    const b = await find('harbor-7720')
    await expect(repo.approve(b.id, {})).rejects.toThrow('gap')
    await expect(repo.approve(b.id, { gap: true })).resolves.toMatchObject({ status: 'to_pay' })
  })
  it('only writes down a gap that was there', async () => {
    await expect(repo.approve((await find('pell-20931')).id, { gap: true })).resolves.toMatchObject({ gapAccepted: false })
    await expect(repo.approve((await find('harbor-7720')).id, { gap: true })).resolves.toMatchObject({ gapAccepted: true })
  })
  it('pays once, and undoes only today', async () => {
    const b = await find('fennimore-2207')
    const both = await Promise.allSettled([repo.pay(b.id), repo.pay(b.id)])
    expect(both.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected'])
    await expect(repo.unpay(b.id)).resolves.toMatchObject({ status: 'to_pay', paidOn: null })
    await expect(repo.unpay((await find('ostrander-4471')).id)).rejects.toThrow('too_late')
  })
  it('keeps paid bills as they are', async () => {
    const b = await find('ostrander-4471')
    await expect(repo.correct(b.id, b)).rejects.toThrow('locked')
    await expect(repo.back(b.id)).rejects.toThrow('locked')
  })
  it('says so when the bills cannot be fetched', async () => {
    await expect(demoRepo(open, async () => { throw new Error('offline') }).list()).rejects.toThrow('offline')
  })
})

it('writes a workbook with real dates, real numbers and harmless names', async () => {
  const b = { ...(await find('ostrander-4471')), supplier: '=HYPERLINK("x") & <Sons>' }
  const files = unzipSync(toXlsx([b])), xml = strFromU8(files['xl/worksheets/sheet1.xml'])
  expect(xml).toContain('t="inlineStr"><is><t xml:space="preserve">=HYPERLINK(&quot;x&quot;) &amp; &lt;Sons&gt;</t>')
  expect(xml).toContain('<c r="C2" s="2"><v>46450</v></c>') // Mar 4, 2027
  expect(xml).toContain('<v>1081.8</v>')
  expect(strFromU8(files['xl/worksheets/sheet2.xml']).match(/<row /g)).toHaveLength(7)
})

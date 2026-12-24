import { strToU8, zipSync } from 'fflate'
import type { Bill, Day } from './types'

type Cell = string | { day: Day } | { cents: number } | { n: number } | null
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!).replace(/[\0-\x08\x0b\x0c\x0e-\x1f]/g, '')
/** Excel counts days from the end of 1899. */
const serial = (d: Day) => Date.parse(d) / 86_400_000 + 25569
const column = (i: number) => String.fromCharCode(65 + i)

function sheet(widths: number[], heads: string[], rows: Cell[][]): string {
  const cell = (c: Cell, i: number, r: number, bold = false) => {
    const at = `r="${column(i)}${r}"`
    if (c === null) return ''
    // Text goes in as text, so a supplier called "=1+1" stays a name.
    if (typeof c === 'string') return `<c ${at} t="inlineStr"${bold ? ' s="1"' : ''}><is><t xml:space="preserve">${esc(c)}</t></is></c>`
    if ('day' in c) return `<c ${at} s="2"><v>${serial(c.day)}</v></c>`
    if ('cents' in c) return `<c ${at} s="3"><v>${c.cents / 100}</v></c>`
    return `<c ${at}><v>${c.n}</v></c>`
  }
  const body = [heads as Cell[], ...rows].map((row, r) => `<row r="${r + 1}">${row.map((c, i) => cell(c, i, r + 1, r === 0)).join('')}</row>`).join('')
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${body}</sheetData></worksheet>`
}

const says = { new: 'New', to_pay: 'To pay', paid: 'Paid', aside: 'Put aside' }
const day = (d: Day | null): Cell => (d ? { day: d } : null)

/** Two sheets: a row for each bill, and a row for each line on them. */
export function toXlsx(bills: Bill[]): Uint8Array<ArrayBuffer> {
  const files = {
    '[Content_Types].xml': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>',
    '_rels/.rels': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    'xl/workbook.xml': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Bills" sheetId="1" r:id="rId1"/><sheet name="Lines" sheetId="2" r:id="rId2"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>',
    'xl/styles.xml': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="2"><numFmt numFmtId="164" formatCode="mmm\\ d\\,\\ yyyy"/><numFmt numFmtId="165" formatCode="#,##0.00"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="4"><xf xfId="0"/><xf xfId="0" fontId="1" applyFont="1"/><xf xfId="0" numFmtId="164" applyNumberFormat="1"/><xf xfId="0" numFmtId="165" applyNumberFormat="1"/></cellXfs></styleSheet>',
    'xl/worksheets/sheet1.xml': sheet([26, 14, 14, 14, 12, 12, 14], ['Supplier', 'Number', 'Date', 'Due', 'Total', 'Status', 'Paid on'],
      bills.map((b) => [b.supplier, b.number, day(b.date), day(b.due), b.total === null ? null : { cents: b.total }, says[b.status], day(b.paidOn)])),
    'xl/worksheets/sheet2.xml': sheet([26, 14, 14, 32, 10, 12, 12], ['Supplier', 'Number', 'Date', 'Item', 'Quantity', 'Price', 'Amount'],
      bills.flatMap((b) => [...b.lines.map((l): Cell[] => [b.supplier, b.number, day(b.date), l.name, { n: l.qty }, { cents: l.price }, { cents: l.amount }]),
        ...b.extras.map((e): Cell[] => [b.supplier, b.number, day(b.date), e.name, null, null, { cents: e.amount }])])),
  }
  return zipSync(Object.fromEntries(Object.entries(files).map(([name, xml]) => [name, strToU8(xml)]))) as Uint8Array<ArrayBuffer>
}

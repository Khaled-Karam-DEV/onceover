// Draws the demo's supplier bills as real PDFs. The app gets nothing but these files, and has to read them.
//   npm run bills
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { inflateSync } from 'node:zlib'
import fontkit from '@pdf-lib/fontkit'
import { PDFDocument, rgb } from 'pdf-lib'

const out = 'public/bills'
mkdirSync(out, { recursive: true })
/** A WOFF is a TrueType font with each table zipped. fontkit trips over some, so unzip it first. */
function face(family, weight) {
  const w = readFileSync(`node_modules/@fontsource/${family}/files/${family}-latin-${weight}-normal.woff`)
  const n = w.readUInt16BE(12)
  const head = Buffer.alloc(12 + n * 16)
  w.copy(head, 0, 4, 8)
  const pow = Math.floor(Math.log2(n))
  head.writeUInt16BE(n, 4); head.writeUInt16BE(16 << pow, 6); head.writeUInt16BE(pow, 8); head.writeUInt16BE(n * 16 - (16 << pow), 10)
  const parts = [head]
  let at = head.length
  for (let i = 0; i < n; i++) {
    const from = 44 + i * 20, to = 12 + i * 16
    const [offset, zipped, size] = [4, 8, 12].map((o) => w.readUInt32BE(from + o))
    const raw = w.subarray(offset, offset + zipped)
    const table = zipped < size ? inflateSync(raw) : raw
    w.copy(head, to, from, from + 4); w.copy(head, to + 4, from + 16, from + 20)
    head.writeUInt32BE(at, to + 8); head.writeUInt32BE(size, to + 12)
    const padded = Buffer.alloc((size + 3) & ~3); table.copy(padded)
    parts.push(padded); at += padded.length
  }
  return Buffer.concat(parts)
}
const money = (cents, sign = '') => sign + (cents / 100).toLocaleString('en-US', { minimumFractionDigits: 2 })

const suppliers = {
  ostrander: { name: 'Ostrander Dairy', where: '418 Creamery Road, Millbrook', font: ['zilla-slab', 400, 600], ink: '#2a1f3a', order: ['item', 'qty', 'price', 'amount'], heads: ['Item', 'Qty', 'Price', 'Amount'], big: 34, says: 'Thank you. Please quote the invoice number when you pay.' },
  pell: { name: 'Pell & Sons Produce', where: 'Stall 14, Eastgate Market', font: ['barlow-condensed', 400, 600], ink: '#1d3326', order: ['qty', 'item', 'price', 'amount'], heads: ['Qty', 'Description', 'Unit price', 'Line total'], big: 42, says: 'Short or bruised? Call before noon on the day of delivery.', left: true },
  corvid: { name: 'Corvid Coffee', where: 'The Old Pump House, Wren Street', font: ['courier-prime', 400, 700], ink: '#231f20', order: ['item', 'qty', 'price', 'amount'], heads: ['Item', 'Qty', 'Each', 'Total'], big: 26, says: 'Standing order, every Friday. Roasted the day before.', left: true },
  harbor: { name: 'Harbor & Lund', where: 'Fish market, Pier 6', font: ['work-sans', 400, 600], ink: '#14304a', order: ['item', 'qty', 'price', 'amount'], heads: ['Catch', 'Pounds', 'Per lb', 'Amount'], big: 30, says: 'Landed this morning. Keep on ice.' },
  fennimore: { name: 'Fennimore Linen', where: '9 Mangle Yard', font: ['libre-caslon-text', 400, 700], ink: '#33222b', order: ['item', 'qty', 'price', 'amount'], heads: ['Description', 'Count', 'Rate', 'Total'], big: 28, says: 'Collected on Mondays, back on Wednesdays.' },
  quill: { name: 'Quill Paper Goods', where: 'Unit 3, Tannery Lane', font: ['work-sans', 400, 600], ink: '#2b2b2b', order: ['item', 'qty', 'price', 'amount'], heads: ['Product', 'Quantity', 'Price', 'Amount'], big: 24, says: 'Returns within 30 days, in the box.', left: true },
}

// name, quantity, unit price in cents
const espresso = [['House espresso, 5 lb', 4, 5800], ['Decaf, 5 lb', 1, 5200], ['Paper filters, box', 2, 1400]]
const paper = [['Takeout boxes, case', 3, 4600], ['Cup lids, case', 2, 3125], ['Till rolls, box', 2, 3200]]
const dairy = [['Unsalted butter, 5 lb block', 12, 2460], ['Whole milk, 1 gal', 40, 485], ['Heavy cream, 1 qt', 24, 640], ['Mascarpone, 5 lb tub', 6, 3150], ['Eggs, case of 15 dozen', 4, 5800]]
const bills = [
  { file: 'ostrander-4402', by: 'ostrander', no: 'INV-4402', date: 'Feb 18, 2027', due: 'Mar 4, 2027', lines: [['Unsalted butter, 5 lb block', 10, 2320], ['Whole milk, 1 gal', 36, 485], ['Heavy cream, 1 qt', 20, 640], ['Eggs, case of 15 dozen', 4, 5800]], extra: ['Delivery', 1800] },
  { file: 'ostrander-4471', by: 'ostrander', no: 'INV-4471', date: 'Mar 4, 2027', due: 'Mar 18, 2027', lines: dairy, extra: ['Delivery', 1800] },
  // The same bill again, printed from an email: a little smaller, a little lower, and the number written another way.
  { file: 'ostrander-4471-email', by: 'ostrander', no: '4471', date: 'Mar 4, 2027', due: 'Mar 18, 2027', lines: dairy, extra: ['Delivery', 1800], fit: [0.985, 7, -9] },
  { file: 'pell-20874', by: 'pell', no: '20874', date: 'Feb 26, 2027', due: 'Mar 12, 2027', lines: [['Hass avocados, case of 48', 4, 4150], ['Lemons, case of 115', 2, 2800], ['Baby spinach, 4 lb', 6, 1475], ['Roma tomatoes, 25 lb', 3, 2600], ['Flat parsley, 30 bunches', 1, 2200]] },
  { file: 'pell-20931', by: 'pell', no: '20931', date: 'Mar 11, 2027', due: 'Mar 25, 2027', lines: [['Hass avocados, case of 48', 5, 5200], ['Lemons, case of 115', 2, 3150], ['Baby spinach, 4 lb', 6, 1475], ['Roma tomatoes, 25 lb', 4, 2600], ['Flat parsley, 30 bunches', 1, 2200]] },
  { file: 'corvid-118', by: 'corvid', no: '118', date: 'Mar 5, 2027', due: 'Mar 19, 2027', lines: espresso },
  { file: 'corvid-119', by: 'corvid', no: '119', date: 'Mar 12, 2027', due: 'Mar 26, 2027', lines: espresso },
  { file: 'harbor-7655', by: 'harbor', no: 'HL-7655', date: 'Feb 25, 2027', due: 'Mar 11, 2027', lines: [['Cod loin', 16, 1140], ['Mussels', 20, 385], ['Smoked haddock', 8, 1325]], extra: ['Ice and delivery', 1200] },
  // The total is $20.00 more than its own lines.
  { file: 'harbor-7720', by: 'harbor', no: 'HL-7720', date: 'Mar 11, 2027', due: 'Mar 25, 2027', lines: [['Cod loin', 18, 1140], ['Mussels', 20, 385], ['Smoked haddock', 8, 1325], ['Sea scallops', 6, 2150]], extra: ['Ice and delivery', 1200], over: 2000 },
  { file: 'fennimore-2207', by: 'fennimore', no: 'F 2207', date: 'Mar 1, 2027', due: 'Mar 15, 2027', lines: [['Aprons, washed', 30, 140], ['Napkins, washed and pressed', 400, 22], ['Tablecloths, pressed', 16, 350]] },
  { file: 'quill-00912', by: 'quill', no: 'QP-00912', date: 'Mar 3, 2027', due: 'Mar 24, 2027', lines: paper },
  { file: 'quill-912-email', by: 'quill', no: 'QP 912', date: 'Mar 3, 2027', due: 'Mar 24, 2027', lines: paper, fit: [0.99, 4, 6] },
]

for (const b of bills) {
  const s = suppliers[b.by]
  const doc = await PDFDocument.create()
  doc.registerFontkit(fontkit)
  doc.setTitle(`${s.name} ${b.no}`)
  doc.setCreationDate(new Date('2027-03-01T09:00:00Z'))
  doc.setModificationDate(new Date('2027-03-01T09:00:00Z'))
  const [thin, bold] = [await doc.embedFont(face(s.font[0], s.font[1])), await doc.embedFont(face(s.font[0], s.font[2]))]
  const page = doc.addPage([612, 792])
  const n = parseInt(s.ink.slice(1), 16)
  const ink = rgb((n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255)
  const [k, dx, dy] = b.fit ?? [1, 0, 0]
  const X = (x) => x * k + dx, Y = (y) => 792 - (y * k + dy)
  const put = (x, y, text, { size = 12.5, font = thin, right } = {}) =>
    page.drawText(String(text), { x: X(x) - (right ? font.widthOfTextAtSize(String(text), size * k) : 0), y: Y(y), size: size * k, font, color: ink })
  const rule = (x1, x2, y, thickness = 1.4) => page.drawLine({ start: { x: X(x1), y: Y(y) }, end: { x: X(x2), y: Y(y) }, thickness: thickness * k, color: ink })
  const B = { font: bold }, R = { right: true }

  put(50, 82, s.name, { size: s.big, ...B })
  put(50, 104, s.where)
  if (s.left) {
    // Labels and values in two columns, on the left.
    for (const [i, [label, value]] of [['Invoice no.', b.no], ['Date', b.date], ['Due', b.due]].entries()) { put(50, 150 + i * 20, label); put(140, 150 + i * 20, value, B) }
    put(562, 150, 'Tansy Lane Kitchen', { ...B, ...R }); put(562, 170, '22 Tansy Lane', R)
  } else {
    put(562, 76, 'Invoice', { size: 18, ...R }); put(562, 100, b.no, { size: 18, ...B, ...R })
    put(50, 158, 'Billed to'); put(50, 177, 'Tansy Lane Kitchen', { size: 15, ...B }); put(50, 195, '22 Tansy Lane')
    put(430, 158, 'Date', R); put(430, 177, b.date, { size: 14, ...B, ...R })
    put(562, 158, 'Due', R); put(562, 177, b.due, { size: 14, ...B, ...R })
  }

  const at = s.order[0] === 'qty' ? { qty: [50], item: [100], price: [452, R], amount: [562, R] } : { item: [50], qty: [362, R], price: [452, R], amount: [562, R] }
  rule(50, 562, 226); rule(50, 562, 264)
  s.order.forEach((c, i) => put(at[c][0], 250, s.heads[i], { ...B, ...at[c][1] }))
  let y = 292, sum = 0
  for (const [name, qty, price] of b.lines) {
    const cells = { item: name, qty, price: money(price), amount: money(qty * price) }
    for (const c of s.order) put(at[c][0], y, cells[c], at[c][1])
    rule(50, 562, y + 11, 0.4)
    sum += qty * price
    y += 33
  }
  y += 14
  if (b.extra) {
    put(452, y, 'Subtotal', R); put(562, y, money(sum), R); y += 23
    put(452, y, b.extra[0], R); put(562, y, money(b.extra[1]), R); y += 16
    sum += b.extra[1]
  }
  rule(340, 562, y)
  put(420, y + 33, 'Total', { size: 18, ...B, ...R })
  put(562, y + 33, money(sum + (b.over ?? 0), '$'), { size: 24, ...B, ...R })
  put(50, 716, s.says)
  writeFileSync(`${out}/${b.file}.pdf`, await doc.save())
}
console.log(`${bills.length} bills in ${out}`)

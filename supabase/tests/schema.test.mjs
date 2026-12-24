// Runs the real migration in a real Postgres that needs no server.  npm run test:db
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { before, describe, test } from 'node:test'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite()
const sql = (f) => readFileSync(new URL(f, import.meta.url), 'utf8')
const [ines, tom, eve] = [1, 2, 3].map((n) => `00000000-0000-4000-8000-00000000000${n}`)
let kitchen, other

const as = (who, f) => db.transaction(async (tx) => {
  await tx.query(`select set_config('request.jwt.claims', $1, true)`, [who ? JSON.stringify({ sub: who }) : ''])
  await tx.exec(`set local role ${who ? 'authenticated' : 'anon'}`)
  return f(tx)
})
const call = (who, fn, ...args) => as(who, async (tx) => (await tx.query(`select * from public.${fn}(${args.map((_, i) => `$${i + 1}`).join(',')})`, args)).rows[0])
const refused = (p, code) => assert.rejects(p, (e) => { assert.match(e.message, new RegExp(code)); return true })
const facts = (f = {}) => ({ supplier: 'Ostrander Dairy', number: 'INV-4471', date: '2027-03-04', due: '2027-03-18', lines: [{ name: 'Butter', qty: 12, price: 2460, amount: 29520 }], extras: [{ name: 'Delivery', amount: 1800 }], total: 31320, ...f })
const add = (f, who = ines) => call(who, 'add_bill', kitchen, facts(f), `${kitchen}/a.pdf`)
let n = 0
const fresh = (f) => add({ supplier: `Supplier ${++n}`, number: `N-${n}`, ...f })

before(async () => {
  await db.exec(sql('auth_stub.sql'))
  await db.exec(sql('../migrations/20270301000000_init.sql'))
  await db.query('insert into auth.users (id) values ($1), ($2), ($3)', [ines, tom, eve])
  ;[kitchen, other] = (await db.query(`insert into public.kitchens (name) values ('Tansy Lane Kitchen'), ('Next door') returning id`)).rows.map((r) => r.id)
  await db.query('insert into public.members values ($1, $2), ($1, $3), ($4, $5)', [kitchen, ines, tom, other, eve])
})

test('writes a number the same way the app does', async () => {
  for (const [written, key] of JSON.parse(sql('../../src/data/numbers.json'))) assert.equal((await db.query('select public.number_key($1) k', [written])).rows[0].k, key, written)
})

test('writes a supplier the same way the app does', async () => {
  for (const [written, key] of JSON.parse(sql('../../src/data/suppliers.json'))) assert.equal((await db.query('select public.supplier_key($1) k', [written])).rows[0].k, key, written)
})

describe('one bill, once', () => {
  test('the same number written another way is refused, by anyone in the kitchen', async () => {
    const a = await add(), b = await add({ number: '4471' }, tom)
    assert.equal((await call(ines, 'approve_bill', a.id)).status, 'to_pay')
    await refused(call(tom, 'approve_bill', b.id), 'same_bill')
    await call(ines, 'mark_paid', a.id)
    await refused(call(tom, 'approve_bill', b.id), 'same_bill')
    await refused(call(tom, 'approve_bill', b.id, a.id, true), 'same_bill')
  })
  test('even with every function out of the way, the index says no', async () => {
    const b = await add({ number: 'inv 04471', supplier: 'OSTRANDER  DAIRY' })
    await refused(db.query(`update public.bills set status = 'to_pay' where id = $1`, [b.id]), 'one_bill_once')
  })
  test("another supplier may use that number, and so may another kitchen's bill", async () => {
    const b = await fresh({ number: '4471', total: 100, lines: [], extras: [] })
    assert.equal((await call(ines, 'approve_bill', b.id)).status, 'to_pay')
    const theirs = await call(eve, 'add_bill', other, facts(), `${other}/a.pdf`)
    assert.equal((await call(eve, 'approve_bill', theirs.id)).status, 'to_pay')
  })
  test('correcting a wrongly read number lets it through', async () => {
    const b = await add({ number: '4471', total: 5000, lines: [], extras: [] })
    await call(ines, 'correct_bill', b.id, facts({ number: '4477', total: 5000, lines: [], extras: [] }))
    assert.equal((await call(ines, 'approve_bill', b.id)).status, 'to_pay')
  })
  test('a bill taken off the pay list makes room for it again', async () => {
    const a = await fresh(), b = await add({ supplier: `Supplier ${n}`, number: `N-${n}` })
    await call(ines, 'approve_bill', a.id); await refused(call(ines, 'approve_bill', b.id), 'same_bill')
    await call(ines, 'bring_back', a.id); await call(ines, 'approve_bill', b.id)
    await refused(call(ines, 'approve_bill', a.id), 'same_bill')
  })
})

describe('bills that need a person', () => {
  test('a look-alike waits until someone says it is different, and that is written down', async () => {
    const a = await fresh({ number: '118' }), b = await add({ supplier: `Supplier ${n}`, number: '119', date: '2027-03-12' })
    await call(ines, 'approve_bill', a.id)
    await refused(call(ines, 'approve_bill', b.id), 'looks_alike')
    assert.equal((await call(tom, 'approve_bill', b.id, a.id)).different_from, a.id)
    const { rows } = await db.query(`select by_user, note from public.trail where bill_id = $1 and did = 'approved'`, [b.id])
    assert.deepEqual(rows, [{ by_user: tom, note: { different_from: a.id } }])
  })
  test('the same number and total under another name is asked about, whatever the date', async () => {
    const a = await fresh({ number: 'R-88' }), b = await add({ supplier: 'Someone Else', number: 'r88', date: '2027-09-01' })
    await call(ines, 'approve_bill', a.id); await refused(call(ines, 'approve_bill', b.id), 'looks_alike')
    assert.equal((await call(ines, 'approve_bill', b.id, a.id)).different_from, a.id)
  })
  test('an accent is not another supplier', async () => {
    const a = await add({ supplier: 'Café Roma', number: 'C1' }), b = await add({ supplier: 'CAFE ROMA', number: 'C-1', total: 5, lines: [], extras: [] })
    await call(ines, 'approve_bill', a.id); await refused(call(ines, 'approve_bill', b.id), 'same_bill')
  })
  test('a gap is written down only when there is one', async () => {
    const b = await call(ines, 'approve_bill', (await fresh()).id, null, true); assert.equal(b.gap_accepted, false)
    const { rows } = await db.query(`select note from public.trail where bill_id = $1 and did = 'approved'`, [b.id]); assert.deepEqual(rows, [{ note: {} }])
  })
  test('saying it is another bill does not wave the total through', async () => {
    const a = await fresh({ total: 33320 }), b = await add({ supplier: `Supplier ${n}`, number: 'other', total: 33320 })
    await call(ines, 'approve_bill', a.id, null, true); await refused(call(ines, 'approve_bill', b.id, a.id), 'gap')
    const done = await call(ines, 'approve_bill', b.id, a.id, true); assert.deepEqual([done.different_from, done.gap_accepted], [a.id, true])
  })
  test('saying it differs from some other bill is no answer', async () => {
    const x = await fresh(), a = await fresh({ number: '1' }), b = await add({ supplier: `Supplier ${n}`, number: '2' })
    await call(ines, 'approve_bill', a.id)
    await refused(call(ines, 'approve_bill', b.id, x.id), 'looks_alike')
  })
  test('one answer settles a standing order, however many weeks came before', async () => {
    const weeks = [await fresh({ number: 'W1', date: '2027-02-19' })]
    await call(ines, 'approve_bill', weeks[0].id)
    for (const [number, date] of [['W2', '2027-02-26'], ['W3', '2027-03-05'], ['W4', '2027-03-12']]) {
      const b = await add({ supplier: `Supplier ${n}`, number, date })
      await refused(call(ines, 'approve_bill', b.id), 'looks_alike')
      await call(ines, 'approve_bill', b.id, weeks.at(-1).id)
      weeks.push(b)
    }
  })
  test('46 days apart is not a look-alike', async () => {
    const a = await fresh({ number: 'M1', date: '2027-01-01' }), b = await add({ supplier: `Supplier ${n}`, number: 'M2', date: '2027-02-16' })
    await call(ines, 'approve_bill', a.id); await call(ines, 'approve_bill', b.id)
  })
  test('a total that is not the sum of its lines has to be accepted', async () => {
    const b = await fresh({ total: 33320 })
    await refused(call(ines, 'approve_bill', b.id), 'gap')
    assert.equal((await call(ines, 'approve_bill', b.id, null, true)).gap_accepted, true)
  })
  test('correcting a bill forgets what was accepted before', async () => {
    const b = await fresh({ total: 33320 })
    await call(ines, 'approve_bill', b.id, null, true); await call(ines, 'bring_back', b.id)
    assert.equal((await call(ines, 'correct_bill', b.id, facts({ supplier: `Supplier ${n}`, total: 40000 }))).gap_accepted, false)
    await refused(call(ines, 'approve_bill', b.id), 'gap')
  })
  test('nothing goes on the list without a number, a date and a total', async () => {
    for (const f of [{ number: null }, { number: '--' }, { date: null }, { total: null }, { supplier: ' ' }]) await refused(call(ines, 'approve_bill', (await fresh(f)).id), 'incomplete')
  })
})

describe('where a bill can go', () => {
  test('a paid bill cannot be changed, moved or paid again', async () => {
    const b = await fresh()
    await call(ines, 'approve_bill', b.id)
    assert.ok((await call(ines, 'mark_paid', b.id)).paid_on)
    for (const [fn, ...args] of [['mark_paid'], ['correct_bill', facts()], ['bring_back'], ['put_aside'], ['approve_bill']]) await refused(call(ines, fn, b.id, ...args), 'locked')
  })
  test('a payment can be undone the same day only', async () => {
    const b = await fresh()
    await call(ines, 'approve_bill', b.id); await call(ines, 'mark_paid', b.id)
    assert.deepEqual([(await call(ines, 'undo_paid', b.id)).status], ['to_pay'])
    await call(ines, 'mark_paid', b.id)
    await db.query(`update public.bills set paid_on = paid_on - 1 where id = $1`, [b.id])
    await refused(call(ines, 'undo_paid', b.id), 'too_late')
    const { rows } = await db.query('select did from public.trail where bill_id = $1 order by id', [b.id])
    assert.deepEqual(rows.map((r) => r.did), ['added', 'approved', 'marked paid', 'payment undone', 'marked paid'])
  })
  test('an unapproved bill cannot be paid', async () => refused(call(ines, 'mark_paid', (await fresh()).id), 'locked'))
})

describe('who can see and touch what', () => {
  test("another kitchen's bills are invisible and untouchable", async () => {
    const b = await fresh()
    assert.equal((await as(eve, (tx) => tx.query('select 1 from public.bills where id = $1', [b.id]))).rows.length, 0)
    for (const fn of ['approve_bill', 'put_aside', 'mark_paid']) await refused(call(eve, fn, b.id), 'not_allowed')
    await refused(call(eve, 'add_bill', kitchen, facts(), `${kitchen}/x.pdf`), 'not_allowed')
    await refused(call(eve, 'add_bill', other, facts(), `${kitchen}/a.pdf`), 'not_allowed')
  })
  test('tables can only be read', async () => {
    for (const q of [`update public.bills set status = 'paid'`, 'delete from public.bills', 'delete from public.trail', `insert into public.members values ('${kitchen}', '${eve}')`]) await refused(as(eve, (tx) => tx.exec(q)), 'permission denied')
  })
  test('someone signed out gets nothing', async () => {
    for (const t of ['bills', 'kitchens', 'members', 'trail']) await refused(as(null, (tx) => tx.query(`select * from public.${t}`)), 'permission denied')
    await refused(call(null, 'mark_paid', ines), 'permission denied')
    await refused(as(ines, (tx) => tx.query('select private.today($1)', [kitchen])), 'permission denied')
  })
  test('odd lines are refused', async () => {
    for (const lines of [{}, [{ name: 'x' }], [{ amount: 'lots' }], Array(501).fill({ name: 'x', amount: 1 })]) await assert.rejects(add({ lines }))
  })
})

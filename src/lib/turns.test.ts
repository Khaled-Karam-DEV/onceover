import { expect, it } from 'vitest'
import { turns } from './turns'

const slow = (say: string, log: string[], fail = false) => async () => { log.push(`${say} in`); await new Promise((r) => setTimeout(r, 5)); log.push(`${say} out`); if (fail) throw new Error(say); return say }

it('lets a second tap go while the first is on its way', async () => {
  const turn = turns(), log: string[] = []
  expect(await Promise.all([turn(slow('a', log)), turn(slow('b', log))])).toEqual(['a', null])
  expect(await turn(slow('c', log))).toBe('c')
})
it('keeps every bill dropped while something else is running, in order, even after a failure', async () => {
  const turn = turns(), log: string[] = []
  const all = await Promise.allSettled([turn(slow('pay', log, true)), turn(slow('one', log), true), turn(slow('two', log), true)])
  expect(all.map((r) => (r.status === 'fulfilled' ? r.value : 'failed'))).toEqual(['failed', 'one', 'two'])
  expect(log).toEqual(['pay in', 'pay out', 'one in', 'one out', 'two in', 'two out'])
})

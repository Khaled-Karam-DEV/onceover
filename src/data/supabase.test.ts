import { afterEach, expect, it, vi } from 'vitest'
import { supabaseRepo } from './supabase'

afterEach(() => vi.unstubAllGlobals())
const token = ['{"alg":"HS256","typ":"JWT"}', JSON.stringify({ sub: '1', exp: 4e9 }), 'x'].map((s) => Buffer.from(s).toString('base64url')).join('.')
const session = { access_token: token, refresh_token: 'r', token_type: 'bearer', expires_in: 3600, user: { id: '1', aud: 'authenticated' } }

it.each([['online', false], ['with the server down', true]])('signs out here and nowhere else, %s', async (_, down) => {
  const asked: string[] = []
  vi.stubGlobal('fetch', async (url: string | URL) => {
    asked.push(String(url))
    if (String(url).includes('/token')) return Response.json(session)
    return down ? Response.json({ message: 'down' }, { status: 500 }) : new Response(null, { status: 204 })
  })
  const { session: me } = supabaseRepo('http://localhost:1', 'key')
  expect(await me.signIn('a@example.com', 'x')).toBe(true)
  expect(await me.signedIn()).toBe(true)
  await me.signOut()
  expect(asked.at(-1)).toContain('scope=local')
  expect(await me.signedIn()).toBe(false)
})

import { useState } from 'react'
import type { Session } from '../data/supabase'
import { explain } from '../lib/store'
import { Mark } from '../parts/Sheet'

export function SignIn({ session, onIn }: { session: Session; onIn: () => void }) {
  const [bad, setBad] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    setBusy(true); setBad(null)
    try { if (await session.signIn(String(f.get('email')), String(f.get('password')))) onIn(); else setBad('That email and password don’t go together.') } catch (e) { setBad(explain(e)) }
    setBusy(false)
  }
  return (
    <main className="signin"><form onSubmit={submit}><Mark /><h1>Onceover</h1>
      <label>Email<input name="email" type="email" autoComplete="username" required autoFocus /></label>
      <label>Password<input name="password" type="password" autoComplete="current-password" required /></label>
      {bad && <p className="bad" role="alert">{bad}</p>}
      <button className="main" disabled={busy}>Sign in</button></form></main>
  )
}

import '@fontsource-variable/mona-sans/standard.css'
import './styles.css'
import { MotionConfig } from 'motion/react'
import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { demoRepo } from './data/demo'
import type { supabaseRepo } from './data/supabase'
import { BookProvider } from './lib/store'
import { SignIn } from './pages/SignIn'

const { VITE_SUPABASE_URL: url, VITE_SUPABASE_KEY: key } = import.meta.env

function Online({ repo }: { repo: ReturnType<typeof supabaseRepo> }) {
  const [inside, setInside] = useState<boolean | null>(null)
  useEffect(() => { void repo.session.signedIn().then(setInside) }, [repo])
  if (inside === null) return null
  if (!inside) return <SignIn session={repo.session} onIn={() => setInside(true)} />
  return <BookProvider repo={repo}><App onSignOut={() => void repo.session.signOut().then(() => setInside(false))} /></BookProvider>
}

const root = createRoot(document.getElementById('root')!)
const show = (app: React.ReactNode) => root.render(<StrictMode><MotionConfig reducedMotion="user">{app}</MotionConfig></StrictMode>)
if (url && key) void import('./data/supabase').then(({ supabaseRepo }) => show(<Online repo={supabaseRepo(url, key)} />))
else show(<BookProvider repo={demoRepo()}><App /></BookProvider>)

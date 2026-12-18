'use client'

import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { Suspense, useEffect, useState, type FormEvent } from 'react'
import { Lock, LogIn, Mail, ShieldCheck } from 'lucide-react'
import { xanoLogin, saveXanoSession } from '@/lib/xano-auth'
import { verifyHumanCheck } from '@/lib/anti-bot'
import { authSafeError } from '@/lib/member-routes'
import { HumanCheckFields, useHumanCheck } from '@/components/human-check-fields'
import { PasswordInput } from '@/components/password-input'
import { SiteHeader } from '@/components/site-header'
import { SiteFooter } from '@/components/site-footer'

 type LoginState = { ok: true; session: { authenticated: true; user_id: string } } | { ok: false; error: string } | null

export default function LoginPage() {
  return <Suspense fallback={<main className="auth-page film-grain"><div className="auth-card">Loading sign in…</div></main>}><LoginForm /></Suspense>
}

function LoginForm() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const [state, setState] = useState<LoginState>(null)
  const [pending, setPending] = useState(false)
  const human = useHumanCheck()

  useEffect(() => {
    if (!state?.ok) return
    saveXanoSession(state.session)
    const next = searchParams.get('next')
    router.replace(next && next.startsWith('/') && !next.startsWith('//') ? next : '/dashboard')
  }, [router, searchParams, state])

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setPending(true)
    setState(null)
    const form = new FormData(event.currentTarget)
    try {
      const humanCheck = await verifyHumanCheck({
        honeypot: human.honeypot,
        startedAt: human.getStartedAt(),
        token: human.token,
      })
      if (!humanCheck.ok) {
        setState({ ok: false, error: humanCheck.error ?? 'Complete the human verification check and try again.' })
        human.reset()
        return
      }
      const session = await xanoLogin(String(form.get('email') ?? ''), String(form.get('password') ?? ''))
      saveXanoSession(session)
      setState({ ok: true, session })
      const next = searchParams.get('next')
      router.replace(next && next.startsWith('/') && !next.startsWith('//') ? next : '/dashboard')
    } catch (error) {
      human.reset()
      setState({ ok: false, error: authSafeError(error, 'Unable to sign in. Check your email and password.') })
    } finally {
      setPending(false)
    }
  }

  return <><SiteHeader /><main className="auth-page film-grain"><div className="auth-orb auth-orb-one" /><div className="auth-orb auth-orb-two" /><section className="auth-card glass-panel" aria-labelledby="login-title"><Link href="/" className="auth-back">← Back to home</Link><div className="auth-badge">Madallion / secure access</div><p className="eyebrow inline-flex items-center gap-1.5"><ShieldCheck size={14} aria-hidden="true" /> Member access</p><h1 id="login-title">Welcome back</h1><p className="auth-description">Sign in to your account and keep your capital moving with clarity.</p><form onSubmit={handleSubmit} className="auth-form"><label htmlFor="email"><span className="inline-flex items-center gap-1.5"><Mail size={16} aria-hidden="true" /> Email address</span><input id="email" name="email" type="email" autoComplete="email" required placeholder="you@example.com" /></label><label htmlFor="password"><span className="inline-flex items-center gap-1.5"><Lock size={16} aria-hidden="true" /> Password</span><PasswordInput id="password" name="password" autoComplete="current-password" required placeholder="Enter your password" /></label><HumanCheckFields honeypot={human.honeypot} onHoneypotChange={human.setHoneypot} onToken={human.setToken} resetKey={human.resetKey} />{state && !state.ok ? <p role="alert" className="auth-error">{state.error}</p> : null}<button type="submit" disabled={pending}>{pending ? <><span className="auth-spinner" aria-hidden="true" /> Signing in…</> : <><LogIn size={16} aria-hidden="true" /> Sign in securely</>}</button></form><p className="auth-footer"><Link href="/forgot-password">Forgot password?</Link> · New to Madallion? <Link href="/register">Create an account</Link></p></section></main><SiteFooter /></>
}

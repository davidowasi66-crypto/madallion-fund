'use client'

import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { FormEvent, Suspense, useEffect, useState } from 'react'
import { Lock, Mail, User, UserPlus } from 'lucide-react'
import { saveXanoSession, xanoSignup } from '@/lib/xano-auth'
import { verifyHumanCheck } from '@/lib/anti-bot'
import { authSafeError } from '@/lib/member-routes'
import { HumanCheckFields, useHumanCheck } from '@/components/human-check-fields'
import { clearStoredReferralCode, storedReferralCode } from '@/lib/referral-link'
import { PasswordInput } from '@/components/password-input'
import { SiteHeader } from '@/components/site-header'
import { SiteFooter } from '@/components/site-footer'

function passwordStrength(value: string) {
  let score = 0
  if (value.length >= 8) score += 1
  if (/[A-Za-z]/.test(value) && /\d/.test(value)) score += 1
  if (value.length >= 12) score += 1
  if (/[^A-Za-z0-9]/.test(value)) score += 1
  return Math.min(4, score)
}

const STRENGTH_LABEL = ['Too short', 'Weak', 'Fair', 'Good', 'Strong']

export default function RegisterPage() {
  return <Suspense fallback={<main className="auth-page film-grain"><div className="auth-card">Loading account form…</div></main>}><RegisterForm /></Suspense>
}

function RegisterForm() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [appliedReferral, setAppliedReferral] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [accepted, setAccepted] = useState(false)
  const human = useHumanCheck()

  useEffect(() => {
    setAppliedReferral(searchParams.get('ref')?.trim() || storedReferralCode() || '')
  }, [searchParams])

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    const trimmedName = name.trim()
    const trimmedEmail = email.trim().toLowerCase()
    const trimmedPassword = password
    if (!trimmedName || !trimmedEmail || !trimmedPassword) {
      setError('Complete all fields to create your account.')
      return
    }
    if (!accepted) {
      setError('Accept the terms and risk disclosure to create your account.')
      return
    }
    if (trimmedPassword.length < 8 || !/[A-Za-z]/.test(trimmedPassword) || !/\d/.test(trimmedPassword)) {
      setError('Use at least 8 characters, with a mix of letters and numbers.')
      return
    }
    setLoading(true)
    try {
      const humanCheck = await verifyHumanCheck({
        honeypot: human.honeypot,
        startedAt: human.getStartedAt(),
        token: human.token,
      })
      if (!humanCheck.ok) {
        setError(humanCheck.error ?? 'Complete the human verification check and try again.')
        human.reset()
        return
      }
      const session = await xanoSignup(trimmedName, trimmedEmail, trimmedPassword, appliedReferral)
      if (!session?.authenticated) throw new Error('Your account was created, but the session could not be started. Try signing in, or check whether email verification is required.')
      saveXanoSession(session)
      clearStoredReferralCode()
      const next = searchParams.get('next')
      router.push(next && next.startsWith('/') && !next.startsWith('//') ? next : '/dashboard')
    } catch (cause) {
      human.reset()
      setError(authSafeError(cause, 'Unable to create the account. Please try again.'))
    } finally {
      setLoading(false)
    }
  }

  return <><SiteHeader /><main className="auth-page film-grain"><div className="auth-card"><Link href="/" className="auth-back">← Back to home</Link><p className="eyebrow inline-flex items-center gap-1.5"><UserPlus size={14} aria-hidden="true" /> Start building</p><h1>Create your account</h1><p className="auth-description">Set up your Madallion investor account.</p>{appliedReferral ? <p role="status" className="mt-3 rounded-lg border border-emerald-400/30 bg-emerald-400/10 px-3 py-2 text-xs text-emerald-200">Invited by code <span className="font-mono font-semibold">{appliedReferral}</span></p> : null}<form onSubmit={handleSubmit} className="auth-form"><label><span className="inline-flex items-center gap-1.5"><User size={16} aria-hidden="true" /> Full name</span><input type="text" autoComplete="name" required value={name} onChange={(event) => setName(event.target.value)} /></label><label><span className="inline-flex items-center gap-1.5"><Mail size={16} aria-hidden="true" /> Email</span><input type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} /></label><label><span className="inline-flex items-center gap-1.5"><Lock size={16} aria-hidden="true" /> Password</span><PasswordInput autoComplete="new-password" required minLength={8} value={password} onChange={(event) => setPassword(event.target.value)} /><span className="mt-1 block text-[11px] leading-5 text-[#9EB0A8]">Use at least 8 characters, with a mix of letters and numbers.</span><span className="mt-1 flex gap-1" aria-hidden="true">{[0, 1, 2, 3].map((step) => <span key={step} className={`h-1 flex-1 rounded-full ${password && step < passwordStrength(password) ? (passwordStrength(password) >= 3 ? 'bg-[#B9F47F]' : 'bg-[#C7A566]') : 'bg-white/10'}`} />)}</span><span className="mt-1 block text-[10px] text-[#9EB0A8]" aria-live="polite">{password ? STRENGTH_LABEL[passwordStrength(password)] : 'Password strength'}</span></label><label className="auth-consent"><input type="checkbox" checked={accepted} onChange={(event) => setAccepted(event.target.checked)} className="mt-0.5 size-4 shrink-0 accent-[#C7A566]" required /><span>I agree to the <Link href="/terms" className="text-[#C7A566] underline underline-offset-2">Terms</Link> and have read the <Link href="/risk" className="text-[#C7A566] underline underline-offset-2">risk disclosure</Link>.</span></label><HumanCheckFields honeypot={human.honeypot} onHoneypotChange={human.setHoneypot} onToken={human.setToken} resetKey={human.resetKey} />{error ? <p role="alert" className="auth-error">{error}</p> : null}<button type="submit" disabled={loading || !accepted}>{loading ? 'Creating account…' : <><UserPlus size={16} aria-hidden="true" /> Create account</>}</button></form><p className="auth-footer">Already registered? <Link href="/login">Sign in</Link></p></div></main><SiteFooter /></>
}

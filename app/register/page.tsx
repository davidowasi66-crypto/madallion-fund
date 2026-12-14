'use client'

import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { FormEvent, Suspense, useEffect, useState } from 'react'
import { Lock, Mail, User, UserPlus } from 'lucide-react'
import { saveXanoSession, xanoSignup } from '@/lib/xano-auth'
import { clearStoredReferralCode, storedReferralCode } from '@/lib/referral-link'
import { PasswordInput } from '@/components/password-input'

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
    setLoading(true)
    try {
      const session = await xanoSignup(trimmedName, trimmedEmail, trimmedPassword, appliedReferral)
      if (!session?.authenticated) throw new Error('Xano created the account but did not establish a session. Try signing in, or check whether email verification is required.')
      saveXanoSession(session)
      clearStoredReferralCode()
      const next = searchParams.get('next')
      router.push(next && next.startsWith('/') && !next.startsWith('//') ? next : '/dashboard')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to create the account. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  return <main className="auth-page film-grain"><div className="auth-card"><Link href="/" className="auth-back">← Back to home</Link><p className="eyebrow inline-flex items-center gap-1.5"><UserPlus size={14} aria-hidden="true" /> Start building</p><h1>Create your account</h1><p className="auth-description">Set up your Madallion investor account.</p>{appliedReferral ? <p role="status" className="mt-3 rounded-lg border border-emerald-400/30 bg-emerald-400/10 px-3 py-2 text-xs text-emerald-200">Invited by code <span className="font-mono font-semibold">{appliedReferral}</span></p> : null}<form onSubmit={handleSubmit} className="auth-form"><label><span className="inline-flex items-center gap-1.5"><User size={16} aria-hidden="true" /> Full name</span><input type="text" autoComplete="name" required value={name} onChange={(event) => setName(event.target.value)} /></label><label><span className="inline-flex items-center gap-1.5"><Mail size={16} aria-hidden="true" /> Email</span><input type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} /></label><label><span className="inline-flex items-center gap-1.5"><Lock size={16} aria-hidden="true" /> Password</span><PasswordInput autoComplete="new-password" required minLength={8} value={password} onChange={(event) => setPassword(event.target.value)} /><span className="mt-1 block text-[11px] leading-5 text-[#9EB0A8]">Use at least 8 characters, with a mix of letters and numbers.</span></label>{error ? <p role="alert" className="auth-error">{error}</p> : null}<button type="submit" disabled={loading}>{loading ? 'Creating account…' : <><UserPlus size={16} aria-hidden="true" /> Create account</>}</button></form><p className="auth-footer">Already registered? <Link href="/login">Sign in</Link></p></div></main>
}

'use client'

import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { FormEvent, Suspense, useEffect, useState } from 'react'
import { KeyRound, Lock, ShieldCheck } from 'lucide-react'
import { clearXanoSession, xanoMagicLinkLogin, xanoUpdatePassword } from '@/lib/xano-auth'
import { authSafeError } from '@/lib/member-routes'
import { PasswordInput } from '@/components/password-input'
import { SiteHeader } from '@/components/site-header'
import { SiteFooter } from '@/components/site-footer'

function supportHref() {
  const configured = [process.env.NEXT_PUBLIC_TELEGRAM_SUPPORT_URL, process.env.NEXT_PUBLIC_TELEGRAM_GROUP_URL]
    .map((value) => value?.trim())
    .find((value) => value && !/your-(support|group)/i.test(value))
  return configured || 'https://t.me/madallionfund'
}
const SUPPORT_URL = supportHref()

function resetLinkError(cause: unknown) {
  const message = cause instanceof Error ? cause.message : ''
  if (/\b(404|410)\b|invalid|expired|not found/i.test(message)) {
    return 'This reset link is invalid or expired. Request a new link or paste the latest code from your email.'
  }
  if (/timed out|failed to fetch|network/i.test(message)) {
    return 'We could not verify the reset link. Check your connection and try again.'
  }
  return 'We could not verify this reset link. Request a new link or paste the latest code from your email.'
}

function ResetPasswordForm() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const initialToken = searchParams.get('magic_token') ?? searchParams.get('token') ?? searchParams.get('magicToken') ?? searchParams.get('reset_token') ?? ''
  const [token, setToken] = useState(initialToken)
  const [email, setEmail] = useState(searchParams.get('email') ?? '')
  const [code, setCode] = useState('')
  const [ready, setReady] = useState(false)
  const [checking, setChecking] = useState(Boolean(initialToken))
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  useEffect(() => {
    const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''))
    const hashToken = hash.get('magic_token') ?? hash.get('token') ?? hash.get('magicToken') ?? hash.get('reset_token')
    if (hashToken) setToken(hashToken)
  }, [])

  useEffect(() => {
    if (!token) {
      setChecking(false)
      return
    }
    let active = true
    setChecking(true)
    setReady(false)
    setError('')
    xanoMagicLinkLogin(token, email || undefined)
      .then(() => { if (active) setReady(true) })
      .catch((cause) => { if (active) setError(resetLinkError(cause)) })
      .finally(() => { if (active) setChecking(false) })
    return () => { active = false }
  }, [token, email])

  function submitCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const value = code.trim()
    if (!value) {
      setError('Paste the reset code from your email to continue.')
      return
    }
    setError('')
    setToken(value)
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setMessage('')
    if (password.length < 8) { setError('Use at least 8 characters.'); return }
    if (password !== confirm) { setError('The passwords do not match.'); return }
    setLoading(true)
    try {
      const result = await xanoUpdatePassword(password, confirm)
      setMessage(result?.message || 'Password updated. You can now sign in.')
      clearXanoSession()
      window.setTimeout(() => router.replace('/login'), 1200)
    } catch (cause) {
      setError(authSafeError(cause, 'Unable to update your password.'))
    } finally {
      setLoading(false)
    }
  }

  return (
    <>
      <SiteHeader />
      <main className="auth-page film-grain">
      <div className="auth-card">
        <Link href="/login" className="auth-back">← Back to sign in</Link>
        <p className="eyebrow inline-flex items-center gap-1.5"><ShieldCheck size={14} aria-hidden="true" /> Account recovery</p>
        <h1>Choose a new password</h1>

        {checking ? (
          <p className="auth-description">Checking your reset link…</p>
        ) : ready ? (
          <form onSubmit={submit} className="auth-form">
            <label htmlFor="new-password">
              <span className="inline-flex items-center gap-1.5"><Lock size={16} aria-hidden="true" /> New password</span>
              <PasswordInput id="new-password" autoComplete="new-password" required minLength={8} value={password} onChange={(event) => setPassword(event.target.value)} />
            </label>
            <label htmlFor="confirm-password">
              <span className="inline-flex items-center gap-1.5"><Lock size={16} aria-hidden="true" /> Confirm password</span>
              <PasswordInput id="confirm-password" autoComplete="new-password" required minLength={8} value={confirm} onChange={(event) => setConfirm(event.target.value)} />
            </label>
            {message && <p role="status" className="auth-success">{message}</p>}
            {error && <p role="alert" className="auth-error">{error}</p>}
            <button type="submit" disabled={loading}>{loading ? 'Updating password…' : 'Update password'}</button>
          </form>
        ) : (
          <>
            <p className="auth-description">
              {error || 'Open the reset link from your email, or paste the one-time code below.'}
            </p>
            <form onSubmit={submitCode} className="auth-form">
              <label htmlFor="reset-code">
                <span className="inline-flex items-center gap-1.5"><KeyRound size={16} aria-hidden="true" /> Reset code</span>
                <input id="reset-code" type="text" autoComplete="one-time-code" value={code} onChange={(event) => setCode(event.target.value)} placeholder="Paste the code from your email" />
              </label>
              <label htmlFor="reset-email">
                <span className="inline-flex items-center gap-1.5"><Lock size={16} aria-hidden="true" /> Email address (optional)</span>
                <input id="reset-email" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" />
              </label>
              <button type="submit">Continue with code</button>
            </form>
            <p className="auth-footer"><Link href="/forgot-password">Request a new reset link</Link></p>
          </>
        )}

        <p className="auth-footer">
          Need help?{' '}
          <a href={SUPPORT_URL} target="_blank" rel="noreferrer">Contact support</a>
        </p>
      </div>
      </main>
      <SiteFooter />
    </>
  )
}

export default function ResetPasswordPage() {
  return <Suspense fallback={<main className="auth-page film-grain"><div className="auth-card">Loading reset form…</div></main>}><ResetPasswordForm /></Suspense>
}

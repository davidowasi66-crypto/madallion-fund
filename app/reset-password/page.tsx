'use client'

import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { FormEvent, Suspense, useEffect, useState } from 'react'
import { Lock, ShieldCheck } from 'lucide-react'
import { xanoMagicLinkLogin, xanoUpdatePassword } from '@/lib/xano-auth'

function ResetPasswordForm() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const token = searchParams.get('magic_token') ?? searchParams.get('token') ?? searchParams.get('magicToken') ?? ''
  const email = searchParams.get('email') ?? ''
  const [ready, setReady] = useState(false)
  const [checking, setChecking] = useState(Boolean(token))
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  useEffect(() => {
    if (!token) return
    let active = true
    setChecking(true)
    xanoMagicLinkLogin(token, email || undefined)
      .then(() => { if (active) setReady(true) })
      .catch((cause) => { if (active) setError(cause instanceof Error ? cause.message : 'This reset link is invalid or expired.') })
      .finally(() => { if (active) setChecking(false) })
    return () => { active = false }
  }, [token, email])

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
      window.setTimeout(() => router.replace('/login'), 1200)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to update your password.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="auth-page film-grain">
      <div className="auth-card">
        <Link href="/login" className="auth-back">← Back to sign in</Link>
        <p className="eyebrow inline-flex items-center gap-1.5"><ShieldCheck size={14} aria-hidden="true" /> Account recovery</p>
        <h1>Choose a new password</h1>
        {!token ? (
          <p className="auth-description">Open the reset link from your email to continue.</p>
        ) : checking ? (
          <p className="auth-description">Checking your reset link…</p>
        ) : ready ? (
          <form onSubmit={submit} className="auth-form">
            <label htmlFor="new-password">
              <span className="inline-flex items-center gap-1.5"><Lock size={16} aria-hidden="true" /> New password</span>
              <input id="new-password" type="password" autoComplete="new-password" required minLength={8} value={password} onChange={(event) => setPassword(event.target.value)} />
            </label>
            <label htmlFor="confirm-password">
              <span className="inline-flex items-center gap-1.5"><Lock size={16} aria-hidden="true" /> Confirm password</span>
              <input id="confirm-password" type="password" autoComplete="new-password" required minLength={8} value={confirm} onChange={(event) => setConfirm(event.target.value)} />
            </label>
            {message && <p role="status" className="auth-success">{message}</p>}
            {error && <p role="alert" className="auth-error">{error}</p>}
            <button type="submit" disabled={loading}>{loading ? 'Updating password…' : 'Update password'}</button>
          </form>
        ) : (
          <p role="alert" className="auth-error">{error || 'This reset link is invalid or expired.'}</p>
        )}
      </div>
    </main>
  )
}

export default function ResetPasswordPage() {
  return <Suspense fallback={<main className="auth-page film-grain"><div className="auth-card">Loading reset form…</div></main>}><ResetPasswordForm /></Suspense>
}

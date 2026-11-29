'use client'

import Link from 'next/link'
import { FormEvent, useState } from 'react'
import { Mail, ShieldCheck } from 'lucide-react'
import { xanoRequestReset } from '@/lib/xano-auth'

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('')
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setLoading(true)
    setMessage('')
    setError('')
    try {
      const result = await xanoRequestReset(email.trim().toLowerCase())
      setMessage(result?.message || 'If that email is registered, a reset link has been sent.')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to request a reset link.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="auth-page film-grain">
      <div className="auth-card">
        <Link href="/login" className="auth-back">← Back to sign in</Link>
        <p className="eyebrow inline-flex items-center gap-1.5"><ShieldCheck size={14} aria-hidden="true" /> Account recovery</p>
        <h1>Reset your password</h1>
        <p className="auth-description">Enter your account email and we’ll send a one-time reset link.</p>
        <form onSubmit={submit} className="auth-form">
          <label htmlFor="reset-email">
            <span className="inline-flex items-center gap-1.5"><Mail size={16} aria-hidden="true" /> Email address</span>
            <input id="reset-email" name="email" type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" />
          </label>
          {message && <p role="status" className="auth-success">{message}</p>}
          {error && <p role="alert" className="auth-error">{error}</p>}
          <button type="submit" disabled={loading}>{loading ? 'Sending reset link…' : 'Send reset link'}</button>
        </form>
        <p className="auth-footer">Remembered it? <Link href="/login">Sign in</Link></p>
      </div>
    </main>
  )
}

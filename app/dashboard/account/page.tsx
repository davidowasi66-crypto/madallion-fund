'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { AlertTriangle, ArrowLeft, Award, Bell, CheckCircle2, KeyRound, LogOut, Mail, ShieldCheck, Trash2, Wallet } from 'lucide-react'
import { MemberTabBar } from '@/components/member-tab-bar'
import { clearXanoSession, getXanoSession, xanoDeleteAccount, xanoRequestReset } from '@/lib/xano-auth'
import { getSiteSession } from '@/lib/site-session'
import { memberSafeError } from '@/lib/member-routes'

type Profile = Record<string, any>

function profileFrom(response: any): Profile {
  const value = response?.user ?? response?.data?.user ?? response?.data ?? response
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {}
}

export default function AccountSettingsPage() {
  const router = useRouter()
  const [ready, setReady] = useState(false)
  const [profile, setProfile] = useState<Profile>({})
  const [resetBusy, setResetBusy] = useState(false)
  const [resetMessage, setResetMessage] = useState('')
  const [resetError, setResetError] = useState('')
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [acknowledged, setAcknowledged] = useState(false)
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [deleteError, setDeleteError] = useState('')
  const [deleted, setDeleted] = useState(false)

  useEffect(() => {
    if (!getXanoSession()?.authenticated) {
      router.replace('/login?next=/dashboard/account')
      return
    }
    let active = true
    getSiteSession()
      .then((session) => { if (active) setProfile(profileFrom({ user: session.user })) })
      .catch((error) => {
        if (!active) return
        const message = error instanceof Error ? error.message : String(error)
        if (/^(401|403)$/.test(message)) {
          clearXanoSession()
          router.replace('/login?next=/dashboard/account')
        }
      })
      .finally(() => { if (active) setReady(true) })
    return () => { active = false }
  }, [router])

  const name = String(profile.name ?? 'Member')
  const email = String(profile.email ?? '').trim()
  const canDelete = Boolean(password) && confirmation.trim().toUpperCase() === 'DELETE' && acknowledged && !deleteBusy

  async function sendReset() {
    setResetMessage('')
    setResetError('')
    if (!email) {
      setResetError('Your account email is unavailable. Use the password reset page and enter your email there.')
      return
    }
    setResetBusy(true)
    try {
      const result = await xanoRequestReset(email)
      setResetMessage(result?.message || 'If that email is registered, a reset link has been sent. Check your inbox and spam folder.')
    } catch {
      setResetMessage('If that email is registered, a reset link has been sent. Check your inbox and spam folder.')
    } finally {
      setResetBusy(false)
    }
  }

  async function deleteAccount() {
    setDeleteError('')
    if (!canDelete) return
    setDeleteBusy(true)
    try {
      const result = await xanoDeleteAccount(password, confirmation.trim().toUpperCase())
      if (result?.success === false) {
        setDeleteError(result.message ?? 'Your account could not be deleted.')
        return
      }
      setDeleted(true)
      clearXanoSession()
      window.setTimeout(() => router.replace('/login?deleted=1'), 2400)
    } catch (cause) {
      setDeleteError(memberSafeError(cause, 'Unable to delete your account. Resolve any active balance, investment, or pending deposit or withdrawal first.'))
    } finally {
      setDeleteBusy(false)
    }
  }

  if (!ready) {
    return <main className="cinematic-page film-grain min-h-screen bg-[#06130F] p-6 text-[#eaf2ed]"><p className="text-sm text-[#a8c7b8]">Loading account settings…</p></main>
  }

  return (
    <main className="cinematic-page film-grain member-tab-page min-h-screen bg-[#06130F] text-[#eaf2ed]">
      <div className="mx-auto max-w-3xl px-5 pb-24 pt-6 sm:px-8">
        <div className="flex items-center justify-between gap-3">
          <Link href="/dashboard" className="inline-flex items-center gap-2 text-sm text-[#a8c7b8] hover:text-white">
            <ArrowLeft size={16} aria-hidden="true" /> Dashboard
          </Link>
          <button
            type="button"
            onClick={() => { clearXanoSession(); router.replace('/login') }}
            className="inline-flex items-center gap-2 rounded-xl border border-white/15 px-3 py-2 text-xs text-[#dcebe4]"
          >
            <LogOut size={14} aria-hidden="true" /> Log out
          </button>
        </div>

        <header className="mt-6">
          <p className="text-[10px] font-bold uppercase tracking-[.2em] text-[#C7A566]">Account</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-white">Settings and security</h1>
          <p className="mt-2 text-sm leading-6 text-[#a8c7b8]">Manage your payout wallet, notifications, password recovery, and account closure in one place.</p>
        </header>

        <section className="soft-3d-dark mt-6 rounded-3xl border border-[#C7A566]/20 bg-[#0B2420] p-5" aria-labelledby="profile-title">
          <h2 id="profile-title" className="text-sm font-semibold text-white">Profile</h2>
          <dl className="mt-3 grid gap-3 sm:grid-cols-2">
            <div className="rounded-2xl border border-white/10 bg-white/5 p-3">
              <dt className="text-[10px] font-bold uppercase tracking-[.14em] text-[#8fbfa8]">Name</dt>
              <dd className="mt-1 text-sm text-white">{name}</dd>
            </div>
            <div className="rounded-2xl border border-white/10 bg-white/5 p-3">
              <dt className="text-[10px] font-bold uppercase tracking-[.14em] text-[#8fbfa8]">Email</dt>
              <dd className="mt-1 break-all text-sm text-white">{email || 'Unavailable'}</dd>
            </div>
          </dl>
        </section>

        <section className="mt-4 grid gap-3 sm:grid-cols-2" aria-label="Account quick actions">
          <Link href="/dashboard/wallet" className="soft-3d-dark group rounded-3xl border border-[#C7A566]/20 bg-[#0B2420] p-5 transition hover:border-[#C7A566]/45">
            <span className="flex size-10 items-center justify-center rounded-full bg-[#C7A566]/10 text-[#E7D3A1]">
              <Wallet size={18} aria-hidden="true" />
            </span>
            <p className="mt-3 text-[10px] font-bold uppercase tracking-[.16em] text-[#C7A566]">Payments</p>
            <h2 className="mt-1 text-sm font-semibold text-white">Saved payout wallet</h2>
            <p className="mt-1 text-xs leading-5 text-[#9EB0A8]">Review or update the USDT wallet that receives withdrawals.</p>
          </Link>
          <Link href="/dashboard/notifications" className="soft-3d-dark group rounded-3xl border border-[#C7A566]/20 bg-[#0B2420] p-5 transition hover:border-[#C7A566]/45">
            <span className="flex size-10 items-center justify-center rounded-full bg-[#C7A566]/10 text-[#E7D3A1]">
              <Bell size={18} aria-hidden="true" />
            </span>
            <p className="mt-3 text-[10px] font-bold uppercase tracking-[.16em] text-[#C7A566]">Preferences</p>
            <h2 className="mt-1 text-sm font-semibold text-white">Notification preferences</h2>
            <p className="mt-1 text-xs leading-5 text-[#9EB0A8]">Choose which account, maturity, and payout updates reach you.</p>
          </Link>
        </section>

        <section className="soft-3d-dark mt-4 rounded-3xl border border-[#C7A566]/20 bg-[#0B2420] p-5" aria-labelledby="certificates-title">
          <div className="flex items-start gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-[#C7A566]/10 text-[#E7D3A1]">
              <Award size={18} aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2 id="certificates-title" className="text-sm font-semibold text-white">Certificates</h2>
              <p className="mt-1 text-xs leading-5 text-[#a8c7b8]">Deposit and withdrawal certificates live in your wallet. Investment certificates live with your investments.</p>
              <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2">
                <Link href="/dashboard/wallet" className="inline-flex items-center gap-1 text-xs font-semibold text-[#b9f47f] underline underline-offset-2">
                  View payment certificates
                </Link>
                <Link href="/dashboard/investments" className="inline-flex items-center gap-1 text-xs font-semibold text-[#b9f47f] underline underline-offset-2">
                  View investment certificates
                </Link>
              </div>
            </div>
          </div>
        </section>

        <section className="soft-3d-dark mt-4 rounded-3xl border border-[#C7A566]/20 bg-[#0B2420] p-5" aria-labelledby="recovery-title">
          <div className="flex items-start gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-[#C7A566]/10 text-[#E7D3A1]">
              <KeyRound size={18} aria-hidden="true" />
            </span>
            <div>
              <h2 id="recovery-title" className="text-sm font-semibold text-white">Password recovery</h2>
              <p className="mt-1 text-xs leading-5 text-[#a8c7b8]">Send a one-time reset link to your account email. The link expires after use.</p>
            </div>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => void sendReset()}
              disabled={resetBusy}
              className="inline-flex items-center gap-2 rounded-xl bg-[#b9f47f] px-4 py-2.5 text-xs font-semibold text-[#071a18] disabled:opacity-50"
            >
              <Mail size={14} aria-hidden="true" /> {resetBusy ? 'Sending…' : 'Send reset link'}
            </button>
            <Link href="/forgot-password" className="text-xs font-semibold text-[#b9f47f] underline underline-offset-2">
              Use another email
            </Link>
          </div>
          {resetMessage && <p className="mt-3 rounded-xl border border-emerald-300/20 bg-emerald-400/10 p-3 text-xs text-emerald-100" role="status">{resetMessage}</p>}
          {resetError && <p className="mt-3 rounded-xl border border-rose-300/20 bg-rose-400/10 p-3 text-xs text-rose-100" role="alert">{resetError}</p>}
        </section>

        <section className="mt-4 rounded-3xl border border-rose-300/25 bg-rose-950/20 p-5" aria-labelledby="delete-title">
          <div className="flex items-start gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-rose-400/10 text-rose-200">
              <Trash2 size={18} aria-hidden="true" />
            </span>
            <div>
              <h2 id="delete-title" className="text-sm font-semibold text-white">Delete account</h2>
              <p className="mt-1 text-xs leading-5 text-[#e7c7c7]">
                This closes your account and removes your name, email, password, and saved payout wallet. Transaction and investment records are retained for audit and compliance.
              </p>
            </div>
          </div>

          {deleted ? (
            <div className="mt-4 rounded-2xl border border-emerald-300/25 bg-emerald-400/10 p-4 text-sm text-emerald-100" role="status">
              <p className="flex items-center gap-2 font-semibold"><CheckCircle2 size={16} aria-hidden="true" /> Account deleted</p>
              <p className="mt-1 text-xs">You are being signed out. Financial records remain available to operations for audit.</p>
            </div>
          ) : (
            <>
              <ul className="mt-4 space-y-1.5 text-[11px] leading-5 text-[#e7c7c7]">
                <li>• Active investments must be closed or matured first.</li>
                <li>• Pending deposits and withdrawals must be resolved first.</li>
                <li>• Your available balance and accrued interest must be zero.</li>
              </ul>
              <div className="mt-3 rounded-2xl border border-amber-300/25 bg-amber-400/10 p-3 text-[11px] leading-5 text-amber-100">
                <p className="flex items-start gap-2 font-semibold">
                  <AlertTriangle size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
                  Withdraw your active wallet balance before deleting.
                </p>
                <p className="mt-1">
                  Any active wallet balance, accrued interest, or pending deposit or withdrawal cannot be recovered after account deletion. There is no claim process for funds left in the account.
                </p>
              </div>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <label className="block text-xs font-semibold text-[#f0dada]">
                  Current password
                  <input
                    type="password"
                    autoComplete="current-password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    className="mt-1 w-full rounded-xl border border-white/15 bg-[#071a18] px-3 py-2.5 text-sm font-normal text-white outline-none focus:border-[#b9f47f]"
                  />
                </label>
                <label className="block text-xs font-semibold text-[#f0dada]">
                  Type DELETE to confirm
                  <input
                    type="text"
                    autoComplete="off"
                    value={confirmation}
                    onChange={(event) => setConfirmation(event.target.value.toUpperCase())}
                    placeholder="DELETE"
                    className="mt-1 w-full rounded-xl border border-white/15 bg-[#071a18] px-3 py-2.5 font-mono text-sm font-normal text-white outline-none focus:border-[#b9f47f]"
                  />
                </label>
              </div>
              <label className="mt-3 flex items-start gap-2 rounded-xl border border-rose-300/20 bg-rose-400/5 p-3 text-[11px] leading-5 text-[#f0dada]">
                <input type="checkbox" checked={acknowledged} onChange={(event) => setAcknowledged(event.target.checked)} className="mt-0.5 size-4 shrink-0 accent-rose-400" />
                I understand this is permanent and that financial records will be retained for audit.
              </label>
              {deleteError && (
                <p className="mt-3 rounded-xl border border-rose-300/25 bg-rose-400/10 p-3 text-xs text-rose-100" role="alert">
                  <AlertTriangle size={13} className="mr-1 inline" aria-hidden="true" /> {deleteError}
                </p>
              )}
              <button
                type="button"
                onClick={() => void deleteAccount()}
                disabled={!canDelete}
                className="mt-4 inline-flex items-center gap-2 rounded-xl bg-rose-500 px-4 py-2.5 text-xs font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Trash2 size={14} aria-hidden="true" /> {deleteBusy ? 'Deleting…' : 'Delete my account'}
              </button>
            </>
          )}
        </section>

        <p className="mt-5 flex items-center justify-center gap-1.5 text-[11px] text-[#789589]">
          <ShieldCheck size={13} aria-hidden="true" /> Account changes are logged for security.
        </p>
      </div>
      <MemberTabBar />
    </main>
  )
}

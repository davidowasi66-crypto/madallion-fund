'use client'

import Link from 'next/link'
import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import useSWR from 'swr'
import { ArrowDownLeft, ArrowUpRight, Bell, Settings2 } from 'lucide-react'
import { NotificationPreferences } from '@/components/notification-preferences'
import { getMemberTransactions } from '@/lib/xano-ledger'
import { getMemberNotifications, type MemberNotification } from '@/lib/notifications-api'
import { clearXanoSession, getXanoSession } from '@/lib/xano-auth'
import { toNumeric, toTitleCase } from '@/lib/xano-client'
import { MemberTabBar } from '@/components/member-tab-bar'

type Row = Record<string, any>

function rowsFrom(response: any): Row[] {
  if (Array.isArray(response)) return response
  for (const key of ['transactions', 'items', 'data.transactions', 'data.items', 'data']) {
    const rows = key.split('.').reduce<any>((current, part) => current?.[part], response)
    if (Array.isArray(rows)) return rows
  }
  return []
}

function expiredSession(message: string) {
  return /(?:^|\D)401(?:\D|$)|unauthenticated|not authenticated|invalid token|token expired/i.test(message)
}

function eventDate(value: unknown) {
  if (value == null || value === '') return 'Date unavailable'
  const numeric = Number(value)
  const dateValue = Number.isFinite(numeric) ? new Date(numeric < 1e12 ? numeric * 1000 : numeric) : new Date(String(value))
  return Number.isNaN(dateValue.getTime()) ? 'Date unavailable' : dateValue.toLocaleString('en-NG', { dateStyle: 'medium', timeStyle: 'short' })
}

function transactionTitle(row: Row) {
  const raw = String(row.description ?? row.narration ?? row.reference ?? toTitleCase(String(row.type ?? row.kind ?? 'Ledger activity')))
  const combined = [row.description, row.narration, row.reference, row.type, row.kind, row.category]
    .filter(Boolean)
    .join(' ')
  return /referral|commission|invite bonus/i.test(combined) ? 'Referral payment' : raw
}

export function NotificationCenter() {
  const router = useRouter()
  const [sessionReady, setSessionReady] = useState(false)
  const [authenticated, setAuthenticated] = useState(false)
  useEffect(() => {
    const session = getXanoSession()
    setAuthenticated(Boolean(session?.authenticated))
    setSessionReady(true)
    if (!session?.authenticated) router.replace('/login?next=/dashboard/notifications')
  }, [router])

  const { data, error, isLoading } = useSWR(
    sessionReady && authenticated ? 'notification-center-ledger-events' : null,
    getMemberTransactions,
  )
  const { data: serverNotifications } = useSWR(
    sessionReady && authenticated ? 'notification-center-server-notifications' : null,
    getMemberNotifications,
  )
  const alerts = useMemo(() => (serverNotifications ?? []).slice(0, 8), [serverNotifications])
  const rows = useMemo(() => rowsFrom(data).slice(0, 30), [data])
  const errorMessage = error instanceof Error ? error.message : ''
  useEffect(() => {
    if (errorMessage && expiredSession(errorMessage)) {
      clearXanoSession()
      router.replace('/login?next=/dashboard/notifications')
    }
  }, [errorMessage, router])

  return (
    <main className="cinematic-page film-grain member-tab-page min-h-screen bg-[#06130F] text-[#eaf2ed]">
      <header className="bg-gradient-to-b from-[#0b4537] via-[#0d3d32] to-[#123f34] px-5 py-6 text-white sm:px-8">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-3">
            <Link href="/dashboard" className="rounded-full bg-white/10 px-3 py-2 text-xs font-semibold text-white">Dashboard</Link>
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[.2em] text-[#8fbfa8]">Member workspace</p>
              <h1 className="mt-1 text-2xl font-semibold tracking-tight">Notifications</h1>
            </div>
          </div>
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-white/10 text-[#b9f47f]" aria-hidden="true"><Bell size={18} /></span>
        </div>
      </header>

      <div className="mx-auto grid max-w-5xl gap-5 px-5 py-6 sm:px-8 lg:grid-cols-[1.4fr_.8fr]">
        <section className="rounded-3xl border border-[#dfe8e2] bg-white p-5 shadow-sm sm:p-6" aria-labelledby="ledger-events-title">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[.18em] text-[#65a85c]">Live account data</p>
              <h2 id="ledger-events-title" className="mt-1 text-lg font-semibold text-[#0b4537]">Recent ledger activity</h2>
            </div>
            <Link href="/dashboard/activity" className="text-sm font-semibold text-[#0b4537]">View activity</Link>
          </div>
          <p className="mt-2 text-xs leading-5 text-[#708079]">Account alerts from the notification service appear first, followed by your authenticated ledger activity.</p>

          {alerts.length > 0 && (
            <div className="mt-5 space-y-2" aria-live="polite">
              {alerts.map((alert: MemberNotification) => (
                <article key={alert.id} className="rounded-2xl border border-[#dcebdd] bg-[#f6faf5] p-3">
                  <div className="flex items-start gap-2">
                    <span className={`mt-1 size-2 shrink-0 rounded-full ${alert.read ? 'bg-[#b7cbbd]' : 'bg-[#4f9b4a]'}`} aria-hidden="true" />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-[#173c30]">{alert.title}</p>
                      {alert.message && <p className="mt-1 text-xs leading-5 text-[#60716b]">{alert.message}</p>}
                      <p className="mt-1 text-[11px] text-[#829088]">{eventDate(alert.created_at)}</p>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}

          <div className="mt-5 divide-y divide-[#e7eee8]" aria-live="polite">
            {!sessionReady || isLoading ? (
              <p className="py-10 text-center text-sm text-[#708079]">Loading account activity…</p>
            ) : error ? (
              <p role="alert" className="py-8 text-sm text-red-700">Unable to load account activity. Try again shortly.</p>
            ) : rows.length ? rows.map((row, index) => {
              const amount = toNumeric(row.amount ?? row.total_amount ?? row.value)
              const description = transactionTitle(row)
              return (
                <article key={row.id ?? row.transaction_id ?? index} className="flex items-start gap-3 py-4">
                  <span className={`mt-0.5 rounded-full p-2 ${amount >= 0 ? 'bg-[#eef7eb] text-[#2f7a4a]' : 'bg-[#fff0e8] text-[#c45c2a]'}`} aria-hidden="true">
                    {amount >= 0 ? <ArrowDownLeft size={15} /> : <ArrowUpRight size={15} />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-[#173c30]">{description}</p>
                    <p className="mt-1 text-xs text-[#829088]">{eventDate(row.created_at ?? row.createdAt ?? row.posted_at ?? row.date)} · {toTitleCase(String(row.type ?? row.kind ?? 'Ledger entry'))}</p>
                  </div>
                </article>
              )
            }) : (
              <div className="py-10 text-center">
                <Bell className="mx-auto text-[#8ca697]" size={21} aria-hidden="true" />
                <p className="mt-3 text-sm font-medium text-[#60716b]">No ledger activity yet</p>
                <p className="mt-1 text-xs text-[#829088]">Account updates will appear here when recorded.</p>
              </div>
            )}
          </div>
        </section>

        <section className="h-fit rounded-3xl border border-[#dfe8e2] bg-white p-5 shadow-sm sm:p-6" aria-labelledby="notification-preferences-title">
          <div className="flex items-center gap-2 text-[#65a85c]"><Settings2 size={16} aria-hidden="true" /><p className="text-[10px] font-bold uppercase tracking-[.18em]">Preferences</p></div>
          <h2 id="notification-preferences-title" className="mt-2 text-lg font-semibold text-[#0b4537]">Preferences</h2>
          <NotificationPreferences />
        </section>
      </div>
      {authenticated && <MemberTabBar />}
    </main>
  )
}

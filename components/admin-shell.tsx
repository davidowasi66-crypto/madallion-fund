'use client'

import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import useSWR from 'swr'
import {
  ArrowDownToLine,
  ArrowLeftRight,
  ArrowUpFromLine,
  Banknote,
  BookOpen,
  CalendarClock,
  ClipboardCheck,
  Coins,
  Gift,
  Handshake,
  Landmark,
  LayoutDashboard,
  LogOut,
  Menu,
  Network,
  Package,
  Percent,
  Scale,
  Settings,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Snowflake,
  type LucideIcon,
  TrendingUp,
  UsersRound,
  Webhook,
  Wrench,
  X,
} from 'lucide-react'
import { clearXanoSession } from '@/lib/xano-auth'
import { useDialogBehavior } from '@/lib/use-dialog-behavior'
import { getAdminDashboard } from '@/lib/xano-admin'

async function fetchAdminSession(): Promise<{ role: string; environment: string }> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 10_000)
  try {
    const response = await fetch('/api/admin/session', {
      cache: 'no-store',
      credentials: 'same-origin',
      signal: controller.signal,
    })
    const payload = await response.json().catch(() => null)
    if (response.status === 401 || response.status === 403) throw new Error(String(response.status))
    if (!response.ok) throw new Error(payload?.error ?? 'Unable to verify administrator access.')
    if (!payload?.admin) throw new Error('403')
    return {
      role: String(payload.role ?? 'admin').toLowerCase(),
      environment: String(payload.environment ?? 'Unknown'),
    }
  } finally {
    clearTimeout(timer)
  }
}

const groups: { label: string; items: { href: string; label: string; icon: LucideIcon }[] }[] = [
  { label: 'Overview', items: [
    { href: '/admin', label: 'Command Centre', icon: LayoutDashboard },
    { href: '/admin/analytics', label: 'AUM & TVL', icon: TrendingUp },
    { href: '/admin/approvals', label: 'Approvals', icon: ClipboardCheck },
    { href: '/admin/treasury', label: 'Treasury', icon: Landmark },
    { href: '/admin/plans', label: 'Plans', icon: Package },
  ] },
  { label: 'People', items: [
    { href: '/admin/users', label: 'Users', icon: UsersRound },
    { href: '/admin/referrals', label: 'Referrals', icon: Gift },
    { href: '/admin/partners', label: 'Partners', icon: Handshake },
  ] },
  { label: 'Ledger', items: [
    { href: '/admin/liabilities', label: 'Liability & Settlement', icon: Scale },
    { href: '/admin/ledger', label: 'Ledger', icon: BookOpen },
    { href: '/admin/ledger-tools', label: 'Ledger Tools', icon: Wrench },
    { href: '/admin/transactions', label: 'Transactions', icon: ArrowLeftRight },
  ] },
  { label: 'Payments', items: [
    { href: '/admin/deposits', label: 'Deposits', icon: ArrowDownToLine },
    { href: '/admin/withdrawals', label: 'Withdrawals', icon: ArrowUpFromLine },
    { href: '/admin/disbursements', label: 'Disbursements', icon: Banknote },
    { href: '/admin/channels', label: 'Money Channels', icon: Network },
    { href: '/admin/payment-points', label: 'Payment Points', icon: Coins },
    { href: '/admin/payment-controls', label: 'Payment Controls', icon: SlidersHorizontal },
    { href: '/admin/fee-settings', label: 'Fee Settings', icon: Percent },
    { href: '/admin/wallet-sweeps', label: 'Wallet Sweeps', icon: Snowflake },
    { href: '/admin/payment-events', label: 'Payment Events', icon: Webhook },
    { href: '/admin/reconciliation', label: 'Reconciliation', icon: ShieldAlert },
  ] },
  { label: 'Products', items: [
    { href: '/admin/accruals', label: 'Accruals', icon: CalendarClock },
    { href: '/admin/maturities', label: 'Maturity Payouts', icon: CalendarClock },
    { href: '/admin/certificates', label: 'Certificates', icon: ShieldCheck },
  ] },
  { label: 'System', items: [{ href: '/admin/settings', label: 'Settings', icon: Settings }] },
]

function pendingBadge(href: string, counts?: { total_pending_approvals: number; pending_deposits: number; pending_withdrawals: number }): number {
  if (!counts) return 0
  if (href === '/admin/approvals') return counts.total_pending_approvals
  if (href === '/admin/deposits') return counts.pending_deposits
  if (href === '/admin/withdrawals') return counts.pending_withdrawals
  return 0
}

export function AdminShell({ children, title, eyebrow }: { children: React.ReactNode; title: string; eyebrow: string }) {
  const pathname = usePathname()
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [checking, setChecking] = useState(true)
  const [allowed, setAllowed] = useState(false)
  const [role, setRole] = useState('')
  const [environment, setEnvironment] = useState('Unknown')
  const [checkError, setCheckError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const { data: dashboard } = useSWR(allowed ? 'admin-dashboard' : null, getAdminDashboard, {
    revalidateOnFocus: false,
    revalidateIfStale: false,
    refreshInterval: 60_000,
    dedupingInterval: 60_000,
  })
  const counts = dashboard?.counts
  useDialogBehavior(open, () => setOpen(false))

  useEffect(() => {
    setOpen(false)
  }, [pathname])

  useEffect(() => {
    let active = true
    setChecking(true)
    setCheckError('')
    fetchAdminSession()
      .then((session) => {
        if (!active) return
        setRole(session.role)
        setEnvironment(session.environment)
        setAllowed(true)
      })
      .catch((error) => {
        if (!active) return
        const message = error instanceof Error ? error.message : String(error)
        if (/^(401|403)$|not authenticated|forbidden/i.test(message)) {
          clearXanoSession()
          router.replace('/login?next=/admin')
          return
        }
        setCheckError('Unable to verify administrator access. Check your connection and retry.')
      })
      .finally(() => {
        if (active) setChecking(false)
      })
    return () => { active = false }
  }, [attempt, router])

  if (checking || !allowed) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-[#0a111c] px-6 text-center text-sm text-slate-400">
        {checkError ? (
          <>
            <p role="alert" className="max-w-sm text-red-200">{checkError}</p>
            <div className="flex gap-3">
              <button type="button" onClick={() => setAttempt((value) => value + 1)} className="rounded-lg bg-emerald-400 px-4 py-2 text-sm font-semibold text-slate-950">Retry</button>
              <Link href="/login?next=/admin" className="rounded-lg border border-slate-700 px-4 py-2 text-sm text-slate-200">Sign in</Link>
            </div>
          </>
        ) : (
          <p>Verifying administrator access…</p>
        )}
      </div>
    )
  }

  return <div className="min-h-screen bg-[#0a111c] text-slate-100">
    {open && <div className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm lg:hidden" onClick={() => setOpen(false)} aria-hidden="true" />}
    <aside className={`fixed inset-y-0 left-0 z-50 flex w-60 flex-col overflow-y-auto border-r border-slate-800 bg-[#0d1522] p-4 transition-transform lg:translate-x-0 ${open ? 'translate-x-0' : '-translate-x-full'}`}>
      <div className="flex items-center justify-between"><Link href="/" className="flex items-center gap-2 font-semibold text-white"><span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/15 text-xs font-bold text-emerald-300">M</span> Madallion</Link><button type="button" className="rounded-lg border border-slate-700 p-2 lg:hidden" onClick={() => setOpen(false)} aria-label="Close menu"><X size={16} /></button></div>
      <div className="mt-7 rounded-lg border border-slate-700 bg-slate-800/50 px-3 py-2"><p className="text-[9px] uppercase tracking-[.18em] text-slate-500">Environment</p><p className="mt-1 text-sm font-medium text-slate-200">{environment}</p></div>
      <nav className="mt-7 flex-1 space-y-6" aria-label="Admin navigation">
        {groups.map((group) => (
          <div key={group.label}>
            <p className="mb-2 px-2 text-[9px] font-bold uppercase tracking-[.18em] text-slate-500">{group.label}</p>
            <div className="space-y-1">
              {group.items.map((item) => {
                const Icon = item.icon
                const active = pathname === item.href
                const badge = pendingBadge(item.href, counts)
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setOpen(false)}
                    className={`flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm transition ${active ? 'bg-slate-800 text-white' : 'text-slate-300 hover:bg-slate-800/60'}`}
                  >
                    <Icon size={16} strokeWidth={2} className={active ? 'text-emerald-300' : 'text-slate-400'} />
                    <span>{item.label}</span>
                    {badge > 0 && (
                      <span
                        className="ml-auto inline-flex min-w-5 items-center justify-center rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300"
                        aria-label={`${badge} pending`}
                      >
                        {badge > 99 ? '99+' : badge}
                      </span>
                    )}
                  </Link>
                )
              })}
            </div>
          </div>
        ))}
      </nav>
      <div className="mt-8 rounded-xl border border-emerald-400/15 bg-emerald-400/5 p-3">
        <p className="text-xs font-semibold text-emerald-300">Access role</p>
        <p className="mt-1 text-sm text-white">{role}</p>
        <button
          type="button"
          onClick={() => { setOpen(false); clearXanoSession(); router.replace('/login') }}
          className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-lg border border-slate-700 px-3 py-2 text-xs font-semibold text-slate-300 transition hover:bg-slate-800"
        >
          <LogOut size={14} aria-hidden="true" /> Log out
        </button>
      </div>
    </aside>
    <div className="lg:pl-60"><header className="sticky top-0 z-30 border-b border-slate-800 bg-[#0a111c]/90 px-5 py-3 backdrop-blur-xl sm:px-7"><div className="flex items-center gap-4"><button className="rounded-xl border border-slate-700 p-2 lg:hidden" onClick={() => setOpen(true)} aria-label="Open menu"><Menu size={18} /></button><div><p className="text-[10px] uppercase tracking-[.18em] text-slate-500">{eyebrow}</p><h1 className="mt-1 text-xl font-semibold text-white">{title}</h1></div></div></header><main className="p-5 sm:p-7">{children}</main></div>
  </div>
}

export function Metric({ label, value, detail, tone = 'default', icon: Icon }: { label: string; value: string; detail: string; tone?: 'default' | 'good' | 'warn'; icon?: LucideIcon }) {
  const iconTone = tone === 'good' ? 'text-emerald-300' : tone === 'warn' ? 'text-amber-300' : 'text-slate-500'
  return <div className="rounded-xl border border-slate-800 bg-[#101a29] p-4"><div className="flex items-center justify-between gap-2"><p className="text-[10px] uppercase tracking-[.18em] text-slate-500">{label}</p>{Icon ? <Icon size={16} className={iconTone} /> : null}</div><p className="mt-3 text-2xl font-semibold text-white">{value}</p><p className={`mt-1 text-xs ${tone === 'good' ? 'text-emerald-300' : tone === 'warn' ? 'text-amber-300' : 'text-slate-400'}`}>{detail}</p></div>
}

export function SectionCard({ title, action, icon: Icon, children }: { title: string; action?: string; icon?: LucideIcon; children: React.ReactNode }) {
  return <section className="rounded-xl border border-slate-800 bg-[#101a29] p-4 sm:p-5"><div className="mb-4 flex items-center justify-between gap-3"><h2 className="flex items-center gap-2 text-sm font-semibold text-white">{Icon ? <Icon size={16} className="text-emerald-300" /> : null}{title}</h2>{action ? <span className="text-[10px] uppercase tracking-[.18em] text-slate-500">{action}</span> : null}</div>{children}</section>
}

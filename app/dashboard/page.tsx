'use client'

import Link from 'next/link'
import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import useSWR from 'swr'
import {
  Activity,
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  Bell,
  ChevronRight,
  CircleCheck,
  Clock3,
  Download,
  FileText,
  Gift,
  Layers,
  LogOut,
  Menu,
  Sparkles,
  Users,
  Wallet,
  X,
} from 'lucide-react'
import { clearXanoSession, getXanoSession } from '@/lib/xano-auth'
import { ActivityTicker } from '@/components/activity-ticker'
import { AnimatedNumber } from '@/components/animated-number'
import { MemberTabBar } from '@/components/member-tab-bar'
import { InviteEarnPopup } from '@/components/invite-earn-popup'
import { ReferralPayoutPrompt, SettledWithdrawalPrompt } from '@/components/share-prompts'
import { MemberMaturityPreview } from '@/components/investment-widgets'
import { getMyInvestments, normalizeInvestment, unwrapList, type Investment } from '@/lib/investment-api'
import { loadPayoutDestination, PAYOUT_DESTINATION_SWR_KEY } from '@/lib/payout-destination'
import { toTimestamp } from '@/lib/pending-route'
import { antiThrottleSwrConfig } from '@/lib/swr'
import { downloadCsv, type CsvValue } from '@/lib/csv'
import { fromMinorUnits, normalizeLedgerAccount, normalizeLedgerTransaction, toMoney, toNumeric, toTitleCase } from '@/lib/xano-client'
import { getReferralCredits, type ReferralCredits } from '@/lib/member-routes'
import { getMemberAccountStatement } from '@/lib/xano-ledger'

type Row = Record<string, any>

function profileFrom(response: Row): Row {
  const user = response?.user ?? response?.data?.user ?? response?.data ?? response
  return user && typeof user === 'object' && !Array.isArray(user) ? user : {}
}

function rowsFrom(response: any, ...keys: string[]): Row[] {
  if (Array.isArray(response)) return response
  for (const key of keys) {
    const value = key.split('.').reduce<any>((current, part) => current?.[part], response)
    if (Array.isArray(value)) return value
  }
  return []
}

function expiredSession(message: string) {
  return /(?:^|\D)401(?:\D|$)|unauthenticated|not authenticated|invalid token|token expired/i.test(message)
}

function isRateLimited(message: string) {
  return /(?:^|\D)429(?:\D|$)|rate limit|too many requests/i.test(message)
}

export default function DashboardPage() {
  const router = useRouter()
  const [menuOpen, setMenuOpen] = useState(false)
  const [ready, setReady] = useState(false)
  const [profile, setProfile] = useState<Row | null>(null)
  const [accounts, setAccounts] = useState<Row[]>([])
  const [transactions, setTransactions] = useState<Row[]>([])
  const [referralCredits, setReferralCredits] = useState<ReferralCredits | null>(null)
  const [statementAccount, setStatementAccount] = useState('')
  const [statement, setStatement] = useState<Row | null>(null)
  const [statementLoading, setStatementLoading] = useState(false)
  const [statementError, setStatementError] = useState('')
  const [error, setError] = useState('')
  const [rateLimited, setRateLimited] = useState(false)
  const [autoRetries, setAutoRetries] = useState(0)
  const [hideBalance, setHideBalance] = useState(false)
  const [loadAttempt, setLoadAttempt] = useState(0)
  const [showInvestmentTracking, setShowInvestmentTracking] = useState(false)
  const [memberInvestmentsKey, setMemberInvestmentsKey] = useState<string | null>(null)
  const [bootstrapInvestments, setBootstrapInvestments] = useState<Investment[]>([])
  const [showPayoutCheck, setShowPayoutCheck] = useState(false)
  const [onboardingDismissed, setOnboardingDismissed] = useState(false)

  useEffect(() => {
    let mounted = true

    async function load() {
      const session = getXanoSession()
      if (!session?.authenticated) {
        clearXanoSession()
        router.replace('/login?next=/dashboard')
        return
      }

      let payload: Record<string, any>
      try {
        const response = await fetch('/api/member/bootstrap', {
          cache: 'no-store',
          credentials: 'same-origin',
        })
        if (response.status === 401) {
          clearXanoSession()
          router.replace('/login?next=/dashboard')
          return
        }
        if (!response.ok) throw new Error(`${response.status}: Unable to load your account.`)
        payload = await response.json()
      } catch (cause) {
        if (!mounted) return
        const message = cause instanceof Error ? cause.message : 'Unable to load your account.'
        if (expiredSession(message)) {
          clearXanoSession()
          router.replace('/login?next=/dashboard')
          return
        }
        setRateLimited(isRateLimited(message))
        setError(
          isRateLimited(message)
            ? 'The ledger is busy right now. Retrying automatically…'
            : 'Your account could not be loaded. Please try again shortly.',
        )
        setReady(true)
        return
      }

      if (!mounted) return
      const user = profileFrom(payload.profile)
      setProfile(user)
      const role = String(user.role ?? '').toLowerCase()
      if (role === 'admin' || role === 'superadmin') {
        setReady(true)
        return
      }

      const accountError = String(payload.errors?.accounts ?? '')
      const transactionError = String(payload.errors?.transactions ?? '')
      if (expiredSession(accountError) || expiredSession(transactionError)) {
        clearXanoSession()
        router.replace('/login?next=/dashboard')
        return
      }

      const accountRows = rowsFrom(payload.accounts, 'accounts', 'items', 'data').map(normalizeLedgerAccount)
      setAccounts(accountRows)
      setBootstrapInvestments(
        unwrapList(payload.investments, ['investments', 'items', 'data.investments', 'data.items', 'data.rows', 'rows', 'inv_page.items']).map(normalizeInvestment),
      )
      setStatementAccount(String(accountRows[0]?.id ?? accountRows[0]?.account_id ?? ''))
      if (!accountError) {
        setTransactions(rowsFrom(payload.transactions, 'transactions', 'items', 'data').map(normalizeLedgerTransaction))
      }

      const limited = isRateLimited(accountError || transactionError)
      const accountFailed = Boolean(accountError)
      setRateLimited(limited)
      if (accountFailed) {
        setError(
          limited
            ? 'The ledger is busy right now. Retrying automatically…'
            : 'Account details could not be loaded. Please try again shortly.',
        )
      } else {
        setError('')
        if (!limited) setAutoRetries(0)
      }
      setReady(true)

      if (accountFailed || limited) return

      // Referral credits are secondary; let the account snapshot paint first so
      // it does not compete with the initial ledger burst.
      window.setTimeout(() => {
        if (!mounted) return
        void getReferralCredits()
          .then((credits) => { if (mounted) setReferralCredits(credits) })
          .catch(() => undefined)
      }, 3_000)
    }

    void load()
    return () => {
      mounted = false
    }
  }, [router, loadAttempt])

  useEffect(() => {
    if (!ready || rateLimited) {
      setShowInvestmentTracking(false)
      return
    }
    const timer = window.setTimeout(() => setShowInvestmentTracking(true), 2_000)
    return () => window.clearTimeout(timer)
  }, [ready, rateLimited])

  useEffect(() => {
    if (!rateLimited || autoRetries >= 3) return
    const timer = window.setTimeout(() => {
      setAutoRetries((count) => count + 1)
      setShowInvestmentTracking(false)
      setReady(false)
      setLoadAttempt((attempt) => attempt + 1)
    }, 70_000)
    return () => window.clearTimeout(timer)
  }, [rateLimited, autoRetries])

  const { data: memberInvestmentsData = [] } = useSWR<Investment[]>(
    memberInvestmentsKey,
    getMyInvestments,
    { ...antiThrottleSwrConfig, revalidateOnFocus: false },
  )
  const memberInvestments = memberInvestmentsData.length ? memberInvestmentsData : bootstrapInvestments
  const { data: payoutDestination } = useSWR(
    showPayoutCheck ? PAYOUT_DESTINATION_SWR_KEY : null,
    loadPayoutDestination,
    { ...antiThrottleSwrConfig, revalidateOnFocus: false },
  )

  useEffect(() => {
    const userId = getXanoSession()?.user_id ?? 'me'
    setOnboardingDismissed(window.localStorage.getItem(`madallion-onboarding-dismissed-${userId}`) === '1')
  }, [])

  function dismissOnboarding() {
    const userId = getXanoSession()?.user_id ?? 'me'
    window.localStorage.setItem(`madallion-onboarding-dismissed-${userId}`, '1')
    setOnboardingDismissed(true)
  }

  async function loadStatement(accountId: string) {
    setStatementAccount(accountId)
    setStatement(null)
    setStatementError('')
    if (!accountId) return
    setStatementLoading(true)
    try {
      const response = await getMemberAccountStatement(accountId)
      setStatement(response?.statement ?? response?.data ?? response)
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'Unable to load this account statement.'
      if (expiredSession(message)) {
        clearXanoSession()
        router.replace('/login?next=/dashboard')
      } else {
        setStatementError(message)
      }
    } finally {
      setStatementLoading(false)
    }
  }

  const role = String(profile?.role ?? '').toLowerCase()
  const isAdmin = role === 'admin' || role === 'superadmin'

  useEffect(() => {
    if (!ready || rateLimited || isAdmin || bootstrapInvestments.length) return
    const session = getXanoSession()
    if (!session?.authenticated) return
    const timer = window.setTimeout(
      () => setMemberInvestmentsKey(`member-investments-${session.user_id || 'me'}`),
      3_500,
    )
    return () => window.clearTimeout(timer)
  }, [ready, rateLimited, isAdmin, bootstrapInvestments.length])

  useEffect(() => {
    if (!ready || rateLimited || isAdmin) return
    const timer = window.setTimeout(() => setShowPayoutCheck(true), 4_000)
    return () => window.clearTimeout(timer)
  }, [ready, rateLimited, isAdmin])

  const currency = String(profile?.currency ?? profile?.base_currency ?? accounts[0]?.currency ?? 'USDT')
  const referralAvailable = Math.max(0, toNumeric(referralCredits?.available))
  const referralAccountIncluded = accounts.some((account) =>
    /referral|commission|bonus|reward/i.test(
      [account.name, account.account_name, account.account_number, account.type].filter(Boolean).join(' '),
    ),
  )
  const referralTransactionIncluded = transactions.some((transaction) =>
    /referral|commission|invite bonus/i.test(
      [transaction.description, transaction.narration, transaction.reference, transaction.type, transaction.kind, transaction.category]
        .filter(Boolean)
        .join(' '),
    ),
  )
  const balance = useMemo(
    () =>
      accounts.reduce((sum, account) => sum + toNumeric(account.balance ?? account.current_balance ?? account.amount), 0) +
      (referralAccountIncluded || referralTransactionIncluded ? 0 : referralAvailable),
    [accounts, referralAccountIncluded, referralTransactionIncluded, referralAvailable],
  )
  const deposits = useMemo(() => transactionTotal(transactions, 'deposit'), [transactions])
  const withdrawals = useMemo(() => transactionTotal(transactions, 'withdraw'), [transactions])
  const activeMemberInvestments = useMemo(
    () =>
      memberInvestments.filter((investment) => {
        const status = String(investment.status ?? 'active').toLowerCase()
        if (/settled|completed|closed|paid|matured|refunded|cancelled/.test(status)) return false
        const maturity = toTimestamp(
          investment.ends_at ?? investment.maturity_at ?? investment.matures_at ?? investment.maturity_date ?? investment.end_date,
        )
        return maturity == null || maturity > Date.now()
      }),
    [memberInvestments],
  )
  const depositDone = deposits > 0 || balance > 0
  const planDone = activeMemberInvestments.length > 0
  const payoutDone = Boolean(payoutDestination)
  const onboardingComplete = depositDone && planDone && payoutDone
  const showOnboarding = !isAdmin && !onboardingDismissed && !onboardingComplete
  const onboardingSteps = [
    {
      title: 'Deposit USDT',
      detail: 'Fund your wallet with at least 5 USDT on Polygon (10 USDT on BEP20).',
      href: '/dashboard/wallet?mode=deposit',
      done: depositDone,
    },
    {
      title: 'Activate a plan',
      detail: 'Start with the Trial plan or pick a term that fits your timeline.',
      href: '/plans',
      done: planDone,
    },
    {
      title: 'Save payout wallet',
      detail: 'Add the USDT address where withdrawals should land.',
      href: '/dashboard/wallet?mode=withdraw',
      done: payoutDone,
    },
  ]
  const onboardingDoneCount = onboardingSteps.filter((step) => step.done).length
  const statementRows = rowsFrom(statement, 'postings', 'entries', 'transactions', 'items', 'data')

  function downloadStatementCsv() {
    if (!statement) return
    const selected = accounts.find((account) => String(account.id ?? account.account_id ?? '') === statementAccount)
    const accountName = String(selected?.name ?? selected?.account_name ?? (statementAccount || 'account'))
    const opening = fromMinorUnits(statement.opening_balance ?? statement.openingBalance)
    const closing = fromMinorUnits(statement.closing_balance ?? statement.closingBalance)
    const rows: CsvValue[][] = [
      ['Madallion Fund account statement'],
      ['Account', accountName],
      ['Currency', String(statement.currency ?? currency)],
      ['Opening balance', opening.toFixed(2)],
      ['Closing balance', closing.toFixed(2)],
      ['Generated at', new Date().toISOString()],
      [],
      ['Date', 'Description', 'Reference', 'Type', 'Amount', 'Currency', 'Status'],
      ...statementRows.map((entry) => [
        String(entry.date ?? entry.created_at ?? entry.posted_at ?? ''),
        String(entry.description ?? entry.narration ?? entry.reference ?? 'Posting'),
        String(entry.reference ?? entry.id ?? ''),
        String(entry.type ?? entry.kind ?? entry.category ?? ''),
        fromMinorUnits(entry.amount ?? entry.value).toFixed(2),
        String(entry.currency ?? statement.currency ?? currency),
        String(entry.status ?? ''),
      ]),
    ]
    const safeName = accountName.replace(/[^a-z0-9]+/gi, '-').replace(/^-+|-+$/g, '').toLowerCase() || 'account'
    downloadCsv(`madallion-statement-${safeName}-${new Date().toISOString().slice(0, 10)}.csv`, rows)
  }

  const displayName = String(profile?.name ?? profile?.full_name ?? 'Member')
  const greeting = useMemo(() => {
    const hour = new Date().getHours()
    if (hour < 12) return 'Good morning'
    if (hour < 17) return 'Good afternoon'
    return 'Good evening'
  }, [])

  if (!ready) {
    return (
      <main className="min-h-screen bg-[#071a18] px-5 py-5 text-[#dcebe4]">
        <div className="mx-auto w-full max-w-7xl">
          <ActivityTicker variant="member" />
          <p className="mt-6 text-center text-sm text-[#9ab8ab]">Loading your account…</p>
        </div>
      </main>
    )
  }

  if (isAdmin) {
    return (
      <main className="min-h-screen bg-[#071a18] px-5 py-10 text-[#edf7f1]">
        <section className="mx-auto max-w-3xl rounded-3xl border border-white/10 soft-3d-dark p-8">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#b9f47f]">Administrator access</p>
          <h1 className="mt-3 text-3xl font-semibold">Welcome{profile?.name ? `, ${profile.name}` : ''}</h1>
          <p className="mt-3 text-sm text-[#aac1b7]">Open the admin workspace to manage ledger operations.</p>
          <Link
            href="/admin"
            className="soft-3d-button mt-6 inline-flex items-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold"
          >
            Open admin dashboard <ChevronRight size={16} />
          </Link>
          <button
            onClick={() => {
              clearXanoSession()
              router.replace('/login')
            }}
            className="ml-4 inline-flex items-center gap-2 rounded-xl border border-white/15 px-5 py-3 text-sm text-white"
          >
            <LogOut size={16} /> Log out
          </button>
        </section>
      </main>
    )
  }

  return (
    <main className="cinematic-page film-grain member-tab-page min-h-screen bg-[#06130F] text-[#eaf2ed]">
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-72 border-r border-white/10 bg-[#0a211e] p-5 text-[#edf7f1] transition-transform lg:translate-x-0 ${
          menuOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="flex items-center justify-between">
          <Link href="/" className="font-semibold tracking-tight">
            Madallion <span className="text-[#b9f47f]">fund</span>
          </Link>
          <button className="lg:hidden" onClick={() => setMenuOpen(false)} aria-label="Close menu">
            ×
          </button>
        </div>
        <p className="mt-12 text-[10px] font-semibold uppercase tracking-[0.24em] text-[#6e9183]">Member workspace</p>
        <nav className="mt-4 space-y-1" aria-label="Account navigation">
          {[
            ['/dashboard', 'Overview'],
            ['/dashboard/investments', 'Investments'],
            ['/dashboard/wallet', 'Wallet'],
            ['/dashboard/activity', 'Activity'],
            ['/dashboard/notifications', 'Notifications'],
            ['/affiliate', 'Referrals'],
            ['/dashboard/account', 'Account'],
            ['/plans', 'Plans'],
          ].map(([href, label]) => (
            <Link
              key={href}
              href={href}
              className="flex items-center justify-between rounded-xl px-3 py-2.5 text-sm text-[#aac1b7] hover:bg-white/5 hover:text-white"
            >
              {label}
              <ChevronRight size={15} />
            </Link>
          ))}
        </nav>
        <button
          onClick={() => {
            clearXanoSession()
            router.replace('/login')
          }}
          className="absolute bottom-7 left-5 flex items-center gap-2 text-sm text-[#789589]"
        >
          <LogOut size={16} /> Log out
        </button>
      </aside>

      <div className="lg:pl-72">
        <header className="bg-gradient-to-b from-[#0b4537] via-[#0d3d32] to-[#123f34] px-5 pb-8 pt-5 text-white sm:px-8">
          <div className="mx-auto max-w-3xl">
            <div className="flex items-center justify-between gap-3">
              <button className="lg:hidden rounded-full bg-white/10 p-2" onClick={() => setMenuOpen(true)} aria-label="Open menu">
                <Menu size={18} />
              </button>
              <div className="min-w-0 flex-1">
                <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#8fbfa8]">{greeting}</p>
                <p className="mt-1 truncate text-lg font-semibold">{displayName}</p>
              </div>
              <Link href="/dashboard/notifications" aria-label="Notifications" className="inline-flex size-10 shrink-0 items-center justify-center rounded-full border border-white/15 bg-white/10 text-[#b9f47f] hover:bg-white/15">
                <Bell size={18} aria-hidden="true" />
              </Link>
              <span className="shrink-0 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs text-[#b9f47f]">
                {role || 'member'}
              </span>
            </div>

            <div className="mt-6 rounded-3xl border border-white/10 bg-black/20 p-5 backdrop-blur-sm">
              <div className="flex items-center justify-between">
                <p className="flex items-center gap-1.5 text-xs uppercase tracking-[0.16em] text-[#8eaea0]">
                  <Wallet size={16} className="text-[#b9f47f]" />
                  Available balance
                </p>
                <button
                  type="button"
                  onClick={() => setHideBalance((v) => !v)}
                  className="text-xs text-[#b9f47f]"
                  aria-label={hideBalance ? 'Show balance' : 'Hide balance'}
                >
                  {hideBalance ? 'Show' : 'Hide'}
                </button>
              </div>
              <p className="mt-3 text-4xl font-semibold tracking-tight">
                {hideBalance ? '••••••' : <AnimatedNumber value={balance} format={toMoney} />}
              </p>
              <p className="mt-2 text-xs text-[#8eaea0]">{currency} ledger · funds on your Madallion accounts{referralAvailable > 0 ? ' · includes referral earnings' : ''}</p>
              <div className="mt-5 grid grid-cols-2 gap-3">
                <Link
                  href="/dashboard/wallet?mode=deposit"
                  className="flex items-center justify-center gap-2 rounded-2xl bg-white py-3.5 text-sm font-semibold text-[#0b4537]"
                >
                  + Deposit
                </Link>
                <Link
                  href="/dashboard/wallet?mode=withdraw"
                  className="flex items-center justify-center gap-2 rounded-2xl border border-white/20 bg-white/5 py-3.5 text-sm font-semibold text-white"
                >
                  <ArrowUpRight size={16} /> Withdraw
                </Link>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-3 text-center">
                <div className="rounded-2xl bg-white/5 px-3 py-3">
                  <p className="flex items-center justify-center gap-1.5 text-[10px] uppercase tracking-[0.14em] text-[#8eaea0]">
                    <ArrowDownLeft size={16} />
                    Deposits
                  </p>
                  <p className="mt-1 text-sm font-semibold">{hideBalance ? '•••' : <AnimatedNumber value={deposits} format={toMoney} />}</p>
                </div>
                <div className="rounded-2xl bg-white/5 px-3 py-3">
                  <p className="flex items-center justify-center gap-1.5 text-[10px] uppercase tracking-[0.14em] text-[#8eaea0]">
                    <ArrowUpRight size={16} />
                    Withdrawals
                  </p>
                  <p className="mt-1 text-sm font-semibold">{hideBalance ? '•••' : <AnimatedNumber value={withdrawals} format={toMoney} />}</p>
                </div>
              </div>
            </div>
          </div>
        </header>

        <div className="mx-auto max-w-3xl px-5 sm:px-8">
          <div className="pt-4">
            <ActivityTicker variant="member" />
          </div>
          {error && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
              <span>{rateLimited && autoRetries >= 3 ? 'The ledger is still rate limiting requests. Tap Retry now.' : error}</span>
              <button
                type="button"
                onClick={() => {
                  setError('')
                  setRateLimited(false)
                  setAutoRetries(0)
                  setShowInvestmentTracking(false)
                  setReady(false)
                  setLoadAttempt((attempt) => attempt + 1)
                }}
                className="rounded-lg bg-amber-900 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-amber-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-700"
              >
                Retry now
              </button>
            </div>
          )}

          {showOnboarding && (
            <section className="mt-4 rounded-3xl border border-[#d7e8c9] bg-[#f7fbf3] p-5 soft-3d" aria-labelledby="first-60-title">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.18em] text-[#65a85c]">
                    <Sparkles size={13} aria-hidden="true" />
                    First 60 seconds
                  </p>
                  <h2 id="first-60-title" className="mt-1 text-lg font-semibold text-[#0b4537]">Three steps to your first payout</h2>
                  <p className="mt-1 text-xs leading-5 text-[#60716b]">Follow the lowest-friction path: deposit, activate the Trial plan, then save where payouts should land.</p>
                </div>
                <button
                  type="button"
                  onClick={dismissOnboarding}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-semibold text-[#708079] hover:bg-white"
                  aria-label="Hide onboarding checklist"
                >
                  <X size={13} aria-hidden="true" /> Hide
                </button>
              </div>

              <div className="mt-3 flex items-center gap-2">
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#e3edde]">
                  <div className="h-full rounded-full bg-[#2f7a4a] transition-all" style={{ width: `${(onboardingDoneCount / onboardingSteps.length) * 100}%` }} />
                </div>
                <span className="text-[10px] font-bold uppercase tracking-[.12em] text-[#60716b]">{onboardingDoneCount}/{onboardingSteps.length}</span>
              </div>

              <ol className="mt-4 space-y-2">
                {onboardingSteps.map((step, index) => (
                  <li key={step.title}>
                    <Link
                      href={step.href}
                      className={`flex items-start gap-3 rounded-2xl border px-3.5 py-3 transition ${step.done ? 'border-[#cfe4c1] bg-white' : 'border-[#dfe8e2] bg-white hover:border-[#9bc37f]'}`}
                    >
                      <span className={`mt-0.5 inline-flex size-7 shrink-0 items-center justify-center rounded-full ${step.done ? 'bg-[#2f7a4a] text-white' : 'bg-[#eef4ea] text-[#315b3d]'}`}>
                        {step.done ? <CircleCheck size={16} aria-hidden="true" /> : <span className="text-xs font-bold">{index + 1}</span>}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-2 text-sm font-semibold text-[#0b4537]">
                          {step.title}
                          {step.done && <span className="text-[10px] font-bold uppercase tracking-[.12em] text-[#2f7a4a]">Done</span>}
                        </span>
                        <span className="mt-0.5 block text-xs leading-5 text-[#60716b]">{step.detail}</span>
                      </span>
                      {!step.done && <ArrowRight size={15} className="mt-1 shrink-0 text-[#2f7a4a]" aria-hidden="true" />}
                    </Link>
                  </li>
                ))}
              </ol>
            </section>
          )}

          <div className="mt-5 grid grid-cols-4 gap-3">
            <QuickTile href="/dashboard/investments" label="Invest" icon={<Layers size={18} />} tone="violet" />
            <QuickTile href="/dashboard/activity" label="Activity" icon={<FileText size={18} />} tone="blue" />
            <QuickTile href="/affiliate#downline" label="Downline" icon={<Users size={18} />} tone="amber" />
            <QuickTile href="/plans" label="Plans" icon={<Gift size={18} />} tone="rose" />
          </div>

          <div className="mt-2">
            {showInvestmentTracking ? (
              <MemberMaturityPreview walletBalance={balance} />
            ) : (
              <div className="rounded-2xl border border-white/10 bg-[#0b2420] px-4 py-5 text-sm text-[#8eaea0]">
                Loading investment progress…
              </div>
            )}
          </div>

          <section className="mt-6 rounded-3xl border border-[#dfe8e2] soft-3d p-5">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#65a85c]">Activity center</p>
                <h2 className="mt-1 flex items-center gap-1.5 text-lg font-semibold text-[#0b4537]">
                  <Activity size={16} className="text-[#65a85c]" />
                  Latest movements
                </h2>
              </div>
              <Link href="/dashboard/activity" className="inline-flex items-center gap-1 text-sm font-semibold text-[#0b4537]">
                View all
                <ChevronRight size={15} />
              </Link>
            </div>
            <div className="mt-4 max-h-[420px] overflow-y-auto overscroll-contain pr-1">
              <div className="divide-y divide-[#e7eee8]">
                {transactions.map((transaction, index) => (
                  <TransactionRow key={transaction.id ?? transaction.transaction_id ?? index} transaction={transaction} />
                ))}
              </div>
              {!transactions.length && <Empty text="No transactions recorded yet." />}
            </div>
          </section>

          <section className="mt-6 rounded-3xl border border-[#dfe8e2] soft-3d p-5">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#65a85c]">Wallets</p>
                <h2 className="mt-1 flex items-center gap-1.5 text-lg font-semibold text-[#0b4537]">
                  <Wallet size={16} className="text-[#65a85c]" />
                  Your accounts
                </h2>
              </div>
              <span className="text-xs text-[#708079]">{accounts.length} total</span>
            </div>
            <div className="mt-4 space-y-2">
              {accounts.length ? (
                accounts.slice(0, 6).map((account, index) => (
                  <AccountRow
                    key={account.id ?? account.account_id ?? index}
                    account={account}
                    onStatement={() => void loadStatement(String(account.id ?? account.account_id ?? ''))}
                  />
                ))
              ) : (
                <Empty text="No ledger accounts returned yet." />
              )}
            </div>
          </section>

          <section className="mt-6 mb-8 rounded-3xl border border-[#dfe8e2] soft-3d p-5">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#65a85c]">Official statement</p>
                <h2 className="mt-1 text-lg font-semibold text-[#0b4537]">Account statement</h2>
              </div>
              <FileText size={18} className="text-[#65a85c]" />
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <select
                aria-label="Select account for statement"
                value={statementAccount}
                onChange={(event) => {
                  setStatementAccount(event.target.value)
                  setStatement(null)
                  setStatementError('')
                }}
                className="rounded-xl border border-[#dfe8e2] bg-[#f4f8f3] px-3 py-2 text-sm text-[#0b4537]"
              >
                <option value="">Select an account</option>
                {accounts.map((account, index) => {
                  const id = String(account.id ?? account.account_id ?? '')
                  return (
                    <option key={id || index} value={id}>
                      {String(account.name ?? account.account_name ?? account.type ?? `Account ${id}`)}
                    </option>
                  )
                })}
              </select>
              <button
                disabled={!statementAccount || statementLoading}
                onClick={() => void loadStatement(statementAccount)}
                className="inline-flex items-center gap-2 rounded-xl bg-[#0b4537] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
              >
                <FileText size={16} />
                {statementLoading ? 'Loading…' : 'Load statement'}
              </button>
              <button
                type="button"
                disabled={!statement || statementLoading}
                onClick={downloadStatementCsv}
                className="inline-flex items-center gap-2 rounded-xl border border-[#dfe8e2] bg-white px-4 py-2 text-sm font-semibold text-[#0b4537] disabled:opacity-50"
              >
                <Download size={16} />
                Download CSV statement
              </button>
            </div>
            {statementError && (
              <p role="alert" className="mt-4 text-sm text-red-600">
                {statementError}
              </p>
            )}
            {statement && (
              <div className="mt-5">
                <div className="grid gap-3 sm:grid-cols-2">
                  <StatementBalance label="Opening balance" value={statement.opening_balance ?? statement.openingBalance} />
                  <StatementBalance label="Closing balance" value={statement.closing_balance ?? statement.closingBalance} />
                </div>
                <div className="mt-4 divide-y divide-[#e7eee8]">
                  {statementRows.map((entry, index) => (
                    <div key={entry.id ?? entry.transaction_id ?? index} className="flex justify-between gap-4 py-3 text-sm">
                      <span className="text-[#60716b]">
                        {String(entry.date ?? entry.created_at ?? entry.posted_at ?? '—')} ·{' '}
                        {String(entry.description ?? entry.narration ?? entry.reference ?? 'Posting')}
                      </span>
                      <span className="font-medium text-[#0b4537]">{toMoney(fromMinorUnits(entry.amount ?? entry.value))}</span>
                    </div>
                  ))}
                  {!statementRows.length && <Empty text="No statement postings returned." />}
                </div>
              </div>
            )}
          </section>
        </div>
      </div>

      <InviteEarnPopup />
      <SettledWithdrawalPrompt transactions={transactions} />
      <ReferralPayoutPrompt transactions={transactions} />
      <MemberTabBar />
    </main>
  )
}

function transactionTotal(transactions: Row[], kind: 'deposit' | 'withdraw') {
  const depositTypes = new Set(['deposit', 'deposit_credit', 'deposit credit', 'credit'])
  const withdrawTypes = new Set(['withdraw', 'withdrawal', 'cashout', 'cash_out', 'cash out', 'payout'])
  return transactions.reduce((sum, transaction) => {
    const type = String(transaction.type ?? transaction.kind ?? '').trim().toLowerCase()
    const matches = kind === 'deposit'
      ? depositTypes.has(type) || type.startsWith('deposit')
      : withdrawTypes.has(type) || type.startsWith('withdraw')
    return matches ? sum + Math.abs(toNumeric(transaction.amount ?? transaction.value ?? transaction.total_amount)) : sum
  }, 0)
}

function QuickTile({
  href,
  label,
  icon,
  tone,
}: {
  href: string
  label: string
  icon: React.ReactNode
  tone: 'violet' | 'blue' | 'amber' | 'rose'
}) {
  const tones = {
    violet: 'bg-[#f0ebff] text-[#6b5cff]',
    blue: 'bg-[#e8f0ff] text-[#3b6dff]',
    amber: 'bg-[#eef7eb] text-[#2f7a4a]',
    rose: 'bg-[#fff0e8] text-[#c45c2a]',
  }
  return (
    <Link href={href} className="flex flex-col items-center gap-2 rounded-2xl border border-[#e7eee8] soft-3d p-3">
      <span className={`rounded-xl p-2.5 ${tones[tone]}`}>{icon}</span>
      <span className="text-[11px] font-medium text-[#0b4537]">{label}</span>
    </Link>
  )
}

function AccountRow({ account, onStatement }: { account: Row; onStatement: () => void }) {
  const name = String(account.name ?? account.account_name ?? account.type ?? account.code ?? 'Account')
  const amount = account.balance ?? account.current_balance ?? account.amount
  const status = String(account.status ?? 'active')
  return (
    <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#e7eee8] soft-3d-soft px-4 py-3">
      <div>
        <p className="text-sm font-semibold text-[#0b4537]">{name}</p>
        <p className="mt-1 text-xs text-[#708079]">
          USDT · {toTitleCase(status)}
        </p>
      </div>
      <div className="text-right">
        <p className="text-sm font-semibold text-[#0b4537]">{toMoney(amount)}</p>
        <button onClick={onStatement} className="mt-1 inline-flex items-center gap-1.5 text-xs font-medium text-[#2f7a4a]">
          <FileText size={14} />
          View statement
        </button>
      </div>
    </div>
  )
}

function transactionLabel(transaction: Row): string {
  const raw = String(transaction.description ?? transaction.narration ?? transaction.reference ?? transaction.type ?? 'Ledger transaction')
  const combined = [transaction.description, transaction.narration, transaction.reference, transaction.type, transaction.kind, transaction.category]
    .filter(Boolean)
    .join(' ')
  if (/referral|commission|invite bonus/i.test(combined)) return 'Referral payment'
  const gateway = String(transaction.metadata?.gateway ?? transaction.gateway ?? '').trim()
  if (gateway && /deposit/i.test(combined)) return `${toTitleCase(gateway)} deposit`
  if (gateway && /withdraw|cash.?out|payout/i.test(combined)) return `${toTitleCase(gateway)} withdrawal`
  return raw
}

function TransactionRow({ transaction }: { transaction: Row }) {
  const amount = toNumeric(transaction.amount ?? transaction.total_amount ?? transaction.value)
  const label = transactionLabel(transaction)
  const date = transaction.created_at ?? transaction.createdAt ?? transaction.date
  const pending = String(transaction.status ?? '').toLowerCase() === 'pending'
  return (
    <div className="py-3">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span
            className={`mt-0.5 shrink-0 rounded-full p-2 ${
              amount >= 0 ? 'bg-[#eef7eb] text-[#2f7a4a]' : 'bg-[#fff0e8] text-[#c45c2a]'
            }`}
          >
            {amount >= 0 ? <ArrowDownLeft size={15} /> : <ArrowUpRight size={15} />}
          </span>
          <div className="min-w-0">
            <p className="text-sm font-medium leading-5 text-[#0b4537]">{label}</p>
            <p className="mt-1 text-xs text-[#708079]">{date ? new Date(date).toLocaleDateString() : 'Recently recorded'}</p>
          </div>
        </div>
        <div className="shrink-0 text-right">
          <p className={`text-sm font-semibold ${amount >= 0 ? 'text-[#2f7a4a]' : 'text-[#c45c2a]'}`}>
            {amount >= 0 ? '+' : '-'}
            {toMoney(Math.abs(amount), '0 USDT')}
          </p>
          <p className="mt-1 flex items-center justify-end gap-1 text-xs text-[#708079]">
            {pending ? <Clock3 size={12} /> : <CircleCheck size={12} />}
            {pending ? 'Pending' : 'Posted'}
          </p>
        </div>
      </div>
    </div>
  )
}

function StatementBalance({ label, value }: { label: string; value: unknown }) {
  return (
    <div className="rounded-xl border border-[#e7eee8] soft-3d-soft p-4">
      <p className="text-xs text-[#708079]">{label}</p>
      <p className="mt-2 font-semibold text-[#0b4537]">{toMoney(fromMinorUnits(value))}</p>
    </div>
  )
}

function Empty({ text }: { text: string }) {
  return (
    <p className="rounded-2xl border border-dashed border-[#dfe8e2] px-4 py-8 text-center text-sm text-[#708079]">
      <FileText size={20} className="mx-auto mb-2 block text-[#a9b7b0]" />
      {text}
    </p>
  )
}

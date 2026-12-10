'use client'

import Link from 'next/link'
import useSWR from 'swr'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  Activity,
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  Bell,
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  Clock3,
  FileText,
  Layers,
  LogOut,
  Menu,
  Users,
} from 'lucide-react'
import { clearXanoSession, getXanoSession, xanoRequest } from '@/lib/xano-auth'
import { getLedgerProfile, getMemberTransactions } from '@/lib/xano-ledger'
import { normalizeLedgerAccount, normalizeLedgerTransaction, toMoney, toNumeric, toTitleCase } from '@/lib/xano-client'
import { getMyInvestments, getPlans, initializeDeposit, PLANS_KEY, requestWithdrawal, type Investment } from '@/lib/investment-api'
import { getDepositAddress } from '@/lib/deposit-address'
import type { AddressGuard } from '@/lib/address-book'
import { getReferralCredits, memberSafeError, type ReferralCredits } from '@/lib/member-routes'
import { investmentProjectedValue } from '@/lib/plan-tiers'
import { DEPOSIT_PRESETS, MAX_DEPOSIT_USDT, MIN_DEPOSIT_USDT, WITHDRAWAL_PRESETS } from '@/lib/program-limits'
import { calculateWithdrawal, formatFeePct, formatStable, hasPriorWithdrawal, withdrawalFeeBps, withdrawalMinimum } from '@/lib/fee-schedule'
import { useFeeSchedule } from '@/lib/use-fee-schedule'
import { referralRewardRange, referralRewardRangeLabel, referralRewardTiers } from '@/lib/referral-rewards'
import { ActivityTicker } from '@/components/activity-ticker'
import { MemberTabBar } from '@/components/member-tab-bar'
import { InviteEarnPopup } from '@/components/invite-earn-popup'
import { AutoRolloverToggle, InvestmentTopUpCard, LockBoostCard, MaturityProgressBar, PortfolioSummary, TierMigrationNotice } from '@/components/investment-widgets'
import { InvestmentCertificate } from '@/components/investment-certificate'
import { InvestmentCertificateCard } from '@/components/investment-certificate-card'
import { InvestmentShareDialog } from '@/components/investment-share-dialog'
import { PayoutDestinationCard } from '@/components/payout-destination-card'
import type { PayoutDestination } from '@/lib/payout-destination'
import { isNetworkAllowed, NETWORK_LABELS, networksForAsset, STABLECOINS, type CryptoNetwork, type Stablecoin } from '@/lib/stablecoins'
import { FeeBreakdown } from '@/components/fee-breakdown'
import { MaturityActions } from '@/components/maturity-actions'
import { MaturityNudges } from '@/components/maturity-nudges'
import { DepositProof } from '@/components/deposit-proof'
import { DepositNetworkPanel } from '@/components/deposit-network-panel'
import { PaymentProof } from '@/components/payment-proof'
import { WithdrawalShareDialog, type WithdrawalShareDetails } from '@/components/withdrawal-share-dialog'
import { WithdrawalCertificateCard } from '@/components/withdrawal-certificate-card'

type Section = 'investments' | 'wallet' | 'activity'
type Row = Record<string, any>

const navigation = [
  { href: '/dashboard', label: 'Overview' },
  { href: '/dashboard/investments', label: 'Investments' },
  { href: '/dashboard/wallet', label: 'Wallet' },
  { href: '/dashboard/activity', label: 'Activity' },
  { href: '/dashboard/notifications', label: 'Notifications' },
  { href: '/affiliate', label: 'Referrals' },
  { href: '/dashboard/account', label: 'Account' },
]

function referralTransactionRecorded(response: any): boolean {
  return rowsFrom(response, 'transactions', 'items', 'data.transactions', 'data.items', 'data').some((row) =>
    /referral|commission|invite bonus/i.test(
      [row.description, row.narration, row.reference, row.type, row.kind, row.category]
        .filter(Boolean)
        .join(' '),
    ),
  )
}

function rowsFrom(response: any, ...keys: string[]): Row[] {
  if (Array.isArray(response)) return response
  for (const key of keys) {
    const value = key.split('.').reduce<any>((current, part) => current?.[part], response)
    if (Array.isArray(value)) return value
  }
  return []
}

function profileNameFrom(response: any): string {
  const user = response?.user ?? response?.data?.user ?? response?.data ?? response
  return String(user?.name ?? user?.full_name ?? user?.display_name ?? '').trim()
}

function authFailure(message: string) {
  return /(?:^|\D)401(?:\D|$)|unauthenticated|not authenticated|invalid token|token expired/i.test(message)
}

export default function MemberWorkspacePage({ section }: { section: Section }) {
  const router = useRouter()
  const { data: catalogue } = useSWR(PLANS_KEY, getPlans)
  const referralRange = referralRewardRange(referralRewardTiers(catalogue?.plans))
  const [menuOpen, setMenuOpen] = useState(false)
  const [rows, setRows] = useState<Row[]>([])
  const [walletInvestments, setWalletInvestments] = useState<Investment[]>([])
  const [walletTransactions, setWalletTransactions] = useState<Row[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [mode, setMode] = useState<'deposit' | 'withdraw'>('deposit')
  const [amount, setAmount] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [actionMessage, setActionMessage] = useState('')
  const [payoutReady, setPayoutReady] = useState(false)
  const [payoutDestination, setPayoutDestination] = useState<PayoutDestination | null>(null)
  const [payoutGuard, setPayoutGuard] = useState<AddressGuard | null>(null)
  const [withdrawalConfirmOpen, setWithdrawalConfirmOpen] = useState(false)
  const [depositConfirmOpen, setDepositConfirmOpen] = useState(false)
  const [depositConfirmOpenedAt, setDepositConfirmOpenedAt] = useState<number | null>(null)
  const [withdrawalConfirmed, setWithdrawalConfirmed] = useState(false)
  const [asset, setAsset] = useState<Stablecoin>('USDT')
  const [network, setNetwork] = useState<CryptoNetwork | ''>('')
  const { schedule } = useFeeSchedule(
    mode === 'withdraw' ? payoutDestination?.asset : asset,
    mode === 'withdraw' ? payoutDestination?.network : network || undefined,
  )
  const [planContext, setPlanContext] = useState('')
  const [memberName, setMemberName] = useState('')
  const [depositReference, setDepositReference] = useState('')
  const [depositExpiresAt, setDepositExpiresAt] = useState('')
  const [withdrawalShare, setWithdrawalShare] = useState<WithdrawalShareDetails | null>(null)
  const [recentWithdrawal, setRecentWithdrawal] = useState<WithdrawalShareDetails | null>(null)
  const [investmentShare, setInvestmentShare] = useState<Investment | null>(null)
  const [referralCredits, setReferralCredits] = useState<ReferralCredits | null>(null)
  const [referralPosted, setReferralPosted] = useState(false)
  const handlePayoutReady = useCallback((ready: boolean) => setPayoutReady(ready), [])
  const handlePayoutDestination = useCallback((destination: PayoutDestination | null) => {
    setPayoutDestination(destination)
    if (destination) {
      setAsset(destination.asset)
      setNetwork(destination.network)
    }
  }, [])
  const handlePayoutGuard = useCallback((guard: AddressGuard | null) => setPayoutGuard(guard), [])

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const requestedMode = params.get('mode')
    if (requestedMode === 'deposit' || requestedMode === 'withdraw') setMode(requestedMode)
    const requestedAmount = Number((params.get('amount') ?? '').replace(/[^0-9.]/g, ''))
    if (Number.isFinite(requestedAmount) && requestedAmount > 0) setAmount(String(requestedAmount))
    const plan = params.get('plan')?.trim()
    if (plan) setPlanContext(plan)
  }, [])

  useEffect(() => {
    let mounted = true
    async function load() {
      if (!getXanoSession()?.authenticated) {
        clearXanoSession()
        const next = `/dashboard/${section}${window.location.search}`
        router.replace(`/login?next=${encodeURIComponent(next)}`)
        return
      }
      try {
        void getLedgerProfile()
          .then((profile) => { if (mounted) setMemberName(profileNameFrom(profile)) })
          .catch(() => undefined)
        if (section === 'investments') {
          const investments = await getMyInvestments()
          if (mounted) setRows(investments as Row[])
        } else {
          const path = section === 'wallet' ? '/api:ledger-api/accounts' : '/api:ledger-api/transactions'
          const response = await xanoRequest<any>(path, { method: 'GET' }, { auth: true })
          if (!mounted) return
          setRows(
            section === 'wallet'
              ? rowsFrom(response, 'accounts', 'items', 'data.accounts', 'data.items', 'data').map(normalizeLedgerAccount)
              : rowsFrom(response, 'transactions', 'items', 'data.transactions', 'data.items', 'data').map(normalizeLedgerTransaction),
          )
          if (section === 'wallet') {
            void getMyInvestments()
              .then((investments) => { if (mounted) setWalletInvestments(investments) })
              .catch(() => undefined)
            void (async () => {
              const [referral, ledger] = await Promise.all([
                getReferralCredits().catch(() => null),
                getMemberTransactions().catch(() => null),
              ])
              if (!mounted) return
              setReferralCredits(referral)
              setWalletTransactions(
                rowsFrom(ledger, 'transactions', 'items', 'data.transactions', 'data.items', 'data').map(normalizeLedgerTransaction),
              )
              if (referral && Number(referral.available) > 0) {
                setReferralPosted(referralTransactionRecorded(ledger))
              }
            })()
          }
        }
      } catch (cause) {
        if (!mounted) return
        const message = cause instanceof Error ? cause.message : 'Unable to load this workspace page.'
        if (authFailure(message)) {
          clearXanoSession()
          const next = `/dashboard/${section}${window.location.search}`
          router.replace(`/login?next=${encodeURIComponent(next)}`)
          return
        }
        setError(memberSafeError(cause, 'Unable to load this workspace page.'))
      } finally {
        if (mounted) setLoading(false)
      }
    }
    void load()
    return () => {
      mounted = false
    }
  }, [router, section])

  const title = section === 'wallet' ? 'Wallet' : section === 'activity' ? 'Activity' : 'Investments'
  const subtitle =
    section === 'wallet'
      ? 'Deposit, withdraw, and review your ledger balances.'
      : section === 'activity'
        ? 'Recent transactions recorded on your ledger.'
        : 'Your investment positions and maturity progress.'

  const investments = rows as Investment[]
  const referralAvailable = Math.max(0, toNumeric(referralCredits?.available))
  const referralAccountIncluded = rows.some((row) =>
    /referral|commission|bonus|reward/i.test(
      [row.name, row.account_name, row.account_number, row.type].filter(Boolean).join(' '),
    ),
  )
  const walletBalance = useMemo(
    () =>
      section === 'wallet'
        ? rows.reduce((sum, row) => sum + toNumeric(row.balance ?? row.current_balance ?? row.amount), 0) +
          (referralAccountIncluded || referralPosted ? 0 : referralAvailable)
        : 0,
    [rows, section, referralAccountIncluded, referralPosted, referralAvailable],
  )

  const activeInvestments = useMemo(
    () =>
      walletInvestments.filter((investment) => {
        const status = String(investment.status ?? 'active').toLowerCase()
        return !/settled|completed|closed|paid|matured|refunded|cancelled/.test(status)
      }),
    [walletInvestments],
  )

  /** Unsettled interest: only active positions; settled positions already sit in Available. */
  const investmentAccrued = useMemo(
    () =>
      activeInvestments.reduce(
        (sum, investment) => sum + toNumeric(investment.net_accrued_total ?? investment.accrued_total),
        0,
      ),
    [activeInvestments],
  )

  const accruedEarnings = investmentAccrued

  const accountEarnings = useMemo(
    () =>
      rows.reduce((sum, row) => {
        const text = [row.name, row.account_name, row.type].filter(Boolean).join(' ').toLowerCase()
        return /accru|interest|earning|yield/.test(text)
          ? sum + toNumeric(row.balance ?? row.current_balance ?? row.amount)
          : sum
      }, 0),
    [rows],
  )

  const settledEarnings = useMemo(
    () =>
      walletTransactions.reduce((sum, transaction) => {
        const text = [
          transaction.description,
          transaction.narration,
          transaction.reference,
          transaction.type,
          transaction.kind,
          transaction.category,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
        if (!/interest|earning|yield|accrual/.test(text) || /principal|capital|deposit|referral|commission/i.test(text)) return sum
        const amount = toNumeric(transaction.amount ?? transaction.value ?? transaction.total_amount)
        return amount > 0 ? sum + amount : sum
      }, 0),
    [walletTransactions],
  )

  /** Lifetime interest: explicit ledger field when present, otherwise settled payouts plus active accrual. */
  const totalEarned = useMemo(() => {
    const explicit = walletInvestments.reduce((sum, investment) => {
      const value = toNumeric(
        (investment as any).total_earned ??
          (investment as any).lifetime_earned ??
          (investment as any).earned_total,
      )
      return sum + (value > 0 ? value : 0)
    }, 0)
    if (explicit > 0) return explicit
    return Math.max(investmentAccrued + settledEarnings, accountEarnings)
  }, [walletInvestments, investmentAccrued, settledEarnings, accountEarnings])

  const projectedValue = useMemo(
    () => activeInvestments.reduce((sum, investment) => sum + investmentProjectedValue(investment), 0),
    [activeInvestments],
  )

  const projectedPrincipal = useMemo(
    () => activeInvestments.reduce((sum, investment) => sum + toNumeric(investment.principal), 0),
    [activeInvestments],
  )

  const projectedEarnings = Math.max(0, projectedValue - projectedPrincipal)

  const latestInvestment = useMemo(() => {
    return [...walletInvestments]
      .sort((a, b) => toNumeric(b.created_at ?? b.started_at) - toNumeric(a.created_at ?? a.started_at))
      .at(0) ?? null
  }, [walletInvestments])

  const latestWithdrawal = useMemo<WithdrawalShareDetails | null>(() => {
    const row = [...walletTransactions]
      .sort((a, b) => toNumeric(b.created_at ?? b.createdAt) - toNumeric(a.created_at ?? a.createdAt))
      .find((transaction) => {
        const amount = toNumeric(transaction.amount ?? transaction.total_amount ?? transaction.value)
        const text = [transaction.description, transaction.narration, transaction.reference, transaction.type, transaction.kind, transaction.category]
          .filter(Boolean)
          .join(' ')
        return amount < 0 || /withdraw|cash.?out|payout|disbur/i.test(text)
      })
    if (!row) return null
    return {
      id: row.withdrawal_id ?? row.withdrawalId ?? row.id,
      amount: Math.abs(toNumeric(row.amount ?? row.total_amount ?? row.value)),
      currency: String(row.currency ?? row.payout_asset ?? 'USDT'),
      network: row.payout_network ?? row.network,
      status: row.status != null ? String(row.status) : undefined,
      reference: row.reference != null ? String(row.reference) : undefined,
      createdAt: row.created_at ?? row.createdAt,
    }
  }, [walletTransactions])

  const certificateWithdrawal = recentWithdrawal ?? latestWithdrawal

  const depositPlan = useMemo(() => {
    if (!planContext) return null
    const needle = planContext.toLowerCase()
    return catalogue?.plans.find((plan) => String(plan.id) === planContext || plan.name.toLowerCase() === needle) ?? null
  }, [catalogue, planContext])

  const firstDeposit = useMemo(() => {
    if (section !== 'wallet') return false
    return !walletTransactions.some((row) => {
      const text = [row.description, row.narration, row.reference, row.type, row.kind, row.category]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
      return /deposit|fund|credit/.test(text) && !/withdraw|payout|interest|referral|commission/.test(text)
    })
  }, [section, walletTransactions])

  const depositSettlementDate = depositConfirmOpenedAt ? new Date(depositConfirmOpenedAt) : null
  const depositMaturityDate = depositSettlementDate && depositPlan
    ? new Date(depositSettlementDate.getTime() + Math.max(0, Number(depositPlan.duration_days ?? 0)) * 86_400_000)
    : null
  const formatConfirmDate = (date: Date | null) =>
    date ? date.toLocaleDateString('en-US', { dateStyle: 'long' }) : 'Not set'

  const amountNum = Number(String(amount).replace(/[^0-9.]/g, '')) || 0
  const firstWithdrawal = useMemo(() => !hasPriorWithdrawal(walletTransactions), [walletTransactions])
  const withdrawalMin = schedule ? withdrawalMinimum(firstWithdrawal, schedule) : 0
  const withdrawalQuote = schedule && mode === 'withdraw' && amountNum > 0 ? calculateWithdrawal(amountNum, firstWithdrawal, schedule) : null

  function switchMode(next: 'deposit' | 'withdraw') {
    setMode(next)
    setAmount('')
    setError('')
    setActionMessage('')
    setWithdrawalConfirmOpen(false)
    setWithdrawalConfirmed(false)
    setDepositConfirmOpen(false)
  }
  const displayAsset = mode === 'deposit' ? asset : payoutDestination?.asset ?? 'USDT'
  const networkError = !network
    ? 'Choose the network for this asset.'
    : !isNetworkAllowed(asset, network)
      ? `${asset} is not supported on ${NETWORK_LABELS[network]}.`
      : ''
  const amountError = mode === 'deposit'
    ? amountNum > 0 && amountNum < MIN_DEPOSIT_USDT
      ? `Minimum deposit is ${formatStable(MIN_DEPOSIT_USDT, displayAsset)}.`
      : amountNum > MAX_DEPOSIT_USDT
        ? `Maximum deposit is ${formatStable(MAX_DEPOSIT_USDT, displayAsset)}.`
        : ''
    : !schedule
      ? 'The live fee policy is unavailable. Withdrawals are paused.'
      : amountNum > 0 && amountNum < withdrawalMin
        ? `Minimum withdrawal is ${formatStable(withdrawalMin, displayAsset)}.`
        : amountNum > walletBalance
          ? 'Amount exceeds your available balance.'
          : ''

  async function submitWalletAction(confirmed = false) {
    setError('')
    setActionMessage('')
    if (!Number.isFinite(amountNum) || amountNum <= 0) {
      setError('Enter a valid amount greater than zero.')
      return
    }
    if (mode === 'deposit' && amountNum < MIN_DEPOSIT_USDT) {
      setError(`The minimum deposit is ${formatStable(MIN_DEPOSIT_USDT, displayAsset)}.`)
      return
    }
    if (mode === 'deposit' && amountNum > MAX_DEPOSIT_USDT) {
      setError(`The maximum deposit is ${formatStable(MAX_DEPOSIT_USDT, displayAsset)}.`)
      return
    }
    if (mode === 'deposit' && !network) {
      setError('Choose the network for this asset before continuing.')
      return
    }
    if (mode === 'deposit' && network && !isNetworkAllowed(asset, network)) {
      setError(`${asset} is not supported on ${NETWORK_LABELS[network]}. Choose another network.`)
      return
    }
    if (mode === 'withdraw' && !schedule) {
      setError('The live fee policy is unavailable. Withdrawals are paused.')
      return
    }
    if (mode === 'withdraw' && amountNum < withdrawalMin) {
      setError(`The minimum withdrawal is ${toMoney(withdrawalMin)}.`)
      return
    }
    if (mode === 'withdraw' && amountNum > walletBalance) {
      setError('The withdrawal amount is greater than your available balance.')
      return
    }
    if (mode === 'withdraw' && !payoutReady) {
      setError('Save a crypto payout wallet before requesting a withdrawal.')
      return
    }
    if (mode === 'withdraw' && payoutGuard && !payoutGuard.allowed) {
      setError(payoutGuard.message)
      return
    }
    if (mode === 'withdraw' && !confirmed) {
      setWithdrawalConfirmOpen(true)
      setWithdrawalConfirmed(false)
      return
    }
    if (mode === 'deposit' && network) {
      try {
        const deposit = await getDepositAddress(asset, network)
        if (!deposit.address) {
          setError(`The ${asset} deposit address on ${NETWORK_LABELS[network]} is not configured yet. Do not send funds.`)
          return
        }
        const minor = Math.round(amountNum * 100)
        if (deposit.min_amount && minor < deposit.min_amount) {
          setError(`The minimum ${asset} deposit on ${NETWORK_LABELS[network]} is ${(deposit.min_amount / 100).toLocaleString('en-US')} ${asset}.`)
          return
        }
        if (deposit.max_amount && minor > deposit.max_amount) {
          setError(`The maximum ${asset} deposit on ${NETWORK_LABELS[network]} is ${(deposit.max_amount / 100).toLocaleString('en-US')} ${asset}.`)
          return
        }
      } catch {
        setError('Unable to load the deposit address. Do not send funds until it is available.')
        return
      }
    }
    if (mode === 'deposit' && firstDeposit && !confirmed) {
      setDepositConfirmOpenedAt(Date.now())
      setDepositConfirmOpen(true)
      return
    }
    setSubmitting(true)
    try {
      const minorUnits = Math.round(amountNum * 100)
      const idempotencyKey = typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(16).slice(2)}`
      const result: any = mode === 'deposit'
        ? await initializeDeposit({ amount: minorUnits, currency: asset, network: network || undefined, idempotency_key: idempotencyKey })
        : await requestWithdrawal({
            amount: minorUnits,
            currency: payoutDestination?.asset ?? asset,
            network: payoutDestination?.network ?? (network || undefined),
            withdrawal_type: firstWithdrawal ? 'first' : 'on_demand',
            is_first_withdrawal: firstWithdrawal,
          })
      if (mode === 'deposit') {
        const reference = result?.reference ?? result?.data?.reference
        const expiresAt = result?.expires_at ?? result?.data?.expires_at
        if (reference) setDepositReference(String(reference))
        if (expiresAt) setDepositExpiresAt(String(expiresAt))
      }
      const redirect = result?.checkout_url ?? result?.payment_url ?? result?.authorization_url ?? result?.data?.checkout_url ?? result?.data?.payment_url
      if (mode === 'deposit' && typeof redirect === 'string' && /^https:\/\//i.test(redirect)) {
        window.location.assign(redirect)
        return
      }
      if (mode === 'withdraw') {
        const body = result?.withdrawal ?? result?.data?.withdrawal ?? result?.data ?? result ?? {}
        const id = body?.withdrawal_id ?? body?.withdrawalId ?? body?.id ?? result?.withdrawal_id ?? result?.id
        const reference = body?.reference ?? body?.payout_reference ?? result?.reference
        const status = body?.status ?? result?.status
        const shareDetails: WithdrawalShareDetails = {
          id: id != null ? String(id) : undefined,
          amount: amountNum,
          currency: payoutDestination?.asset ?? asset,
          network: payoutDestination?.network ?? (network || undefined),
          addressMasked: payoutDestination?.address_masked ?? undefined,
          status: status != null ? String(status) : undefined,
          reference: reference != null ? String(reference) : undefined,
          createdAt: body?.created_at ?? result?.created_at,
        }
        setRecentWithdrawal(shareDetails)
        setWithdrawalShare(shareDetails)
      }
      setActionMessage(mode === 'deposit'
        ? `Deposit intent ${depositReference || result?.reference || ''} created. Send ${asset} on ${network || 'the selected network'} and submit the transaction hash below.`
        : 'Withdrawal request submitted. You can follow its status in History.')
      setAmount('')
    } catch (cause) {
      setError(memberSafeError(cause, `Unable to submit your ${mode} request. Please try again.`))
    } finally {
      setSubmitting(false)
    }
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
          {navigation.map((item) => {
            const active =
              item.href === `/dashboard/${section}` || (section === 'wallet' && item.href === '/dashboard/wallet')
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMenuOpen(false)}
                aria-current={active ? 'page' : undefined}
                className={`flex items-center justify-between rounded-xl px-3 py-3 text-sm transition ${
                  active ? 'bg-white/10 text-white' : 'text-[#aac1b7] hover:bg-white/5 hover:text-white'
                }`}
              >
                {item.label}
                <ChevronRight size={15} />
              </Link>
            )
          })}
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
        <ActivityTicker variant="memberHeader" />
        {section === 'wallet' ? (
          <>
            <header className="rounded-b-[2rem] bg-[radial-gradient(ellipse_at_top_right,_rgba(185,244,127,.16),_transparent_52%),linear-gradient(145deg,#0b4537_0%,#071a18_70%,#0a2b23_100%)] px-5 pb-6 pt-5 text-white shadow-[0_22px_44px_rgba(4,24,20,.24)] sm:mx-4 sm:mt-4 sm:rounded-[2rem] sm:px-8">
              <div className="mx-auto max-w-5xl">
                <div className="flex items-center justify-between gap-3">
                  <button className="lg:hidden rounded-full bg-white/10 p-2" onClick={() => setMenuOpen(true)} aria-label="Open menu">
                    <Menu size={18} />
                  </button>
                  <div className="min-w-0 flex-1">
                    <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#8fbfa8]">Wallet</p>
                    <h1 className="mt-1 text-2xl font-semibold tracking-tight">Your money</h1>
                  </div>
                  <Link
                    href="/dashboard/activity"
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-xs text-[#dcebe4]"
                  >
                    <Clock3 size={14} />
                    History
                  </Link>
                </div>

                <div className="mt-5 grid gap-3 lg:grid-cols-[1.1fr_.9fr] lg:items-stretch">
                  <div className="rounded-3xl border border-white/10 bg-black/25 p-5">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-xs uppercase tracking-[0.16em] text-[#8eaea0]">Available</p>
                        <p className="mt-2 text-4xl font-semibold tracking-tight">{toMoney(walletBalance)}</p>
                        <p className="mt-2 text-xs text-[#8eaea0]">Settled stablecoins · ready to withdraw or reinvest</p>
                      </div>
                      <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[.12em] text-[#b9f47f]">
                        USDT / USDC
                      </span>
                    </div>
                    <div className="mt-4 grid grid-cols-2 gap-3">
                      <button
                        type="button"
                        aria-pressed={mode === 'deposit'}
                        onClick={() => switchMode('deposit')}
                        className={`inline-flex items-center justify-center gap-2 rounded-2xl px-4 py-3.5 text-sm font-semibold transition ${
                          mode === 'deposit' ? 'bg-[#b9f47f] text-[#071a18]' : 'border border-white/15 bg-white/5 text-[#dcebe4]'
                        }`}
                      >
                        <ArrowDownLeft size={16} />
                        Deposit
                      </button>
                      <button
                        type="button"
                        aria-pressed={mode === 'withdraw'}
                        onClick={() => switchMode('withdraw')}
                        className={`inline-flex items-center justify-center gap-2 rounded-2xl px-4 py-3.5 text-sm font-semibold transition ${
                          mode === 'withdraw' ? 'bg-[#b9f47f] text-[#071a18]' : 'border border-white/15 bg-white/5 text-[#dcebe4]'
                        }`}
                      >
                        <ArrowUpRight size={16} />
                        Withdraw
                      </button>
                    </div>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="rounded-2xl border border-white/10 bg-black/20 p-4">
                      <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#8fbfa8]">Accrued</p>
                      <p className="mt-2 text-lg font-semibold text-[#b9f47f]">{toMoney(accruedEarnings)}</p>
                      <p className="mt-1 text-[10px] leading-4 text-[#8eaea0]">Earned, not yet settled · moves to Available when paid</p>
                    </div>
                    <div className="rounded-2xl border border-white/10 bg-black/20 p-4">
                      <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#8fbfa8]">Total earned</p>
                      <p className="mt-2 text-lg font-semibold text-[#f0dfb0]">{toMoney(totalEarned)}</p>
                      <p className="mt-1 text-[10px] leading-4 text-[#8eaea0]">Lifetime investment interest · settled + accruing</p>
                    </div>

                    {activeInvestments.length > 0 && (
                      <div className="rounded-2xl border border-white/10 bg-white/5 p-4 sm:col-span-2">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#8fbfa8]">Projected at maturity</p>
                            <p className="mt-1 text-lg font-semibold text-[#f0dfb0]">{toMoney(projectedValue)}</p>
                          </div>
                          <Link
                            href="/dashboard/investments"
                            className="inline-flex shrink-0 items-center gap-1 text-[10px] font-semibold text-[#b9f47f] underline underline-offset-2"
                          >
                            Maturity tracker <ArrowRight size={12} />
                          </Link>
                        </div>
                        <p className="mt-1 text-[10px] leading-4 text-[#8eaea0]">
                          Includes about {toMoney(projectedEarnings)} in projected earnings across {activeInvestments.length}{' '}
                          active {activeInvestments.length === 1 ? 'position' : 'positions'}. This is an illustration, not the maturity tracker.
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </header>

            <div className="mx-auto max-w-5xl px-5 pb-8 sm:px-8">
              <div className="lg:grid lg:grid-cols-[minmax(0,1.1fr)_minmax(0,.9fr)] lg:items-start lg:gap-4">
                <div className="space-y-4">
                  {mode === 'withdraw' && (
                    <PayoutDestinationCard onReady={handlePayoutReady} onDestination={handlePayoutDestination} onGuard={handlePayoutGuard} />
                  )}
                  <section className="mt-4 rounded-3xl border border-[#dfe8e2] soft-3d p-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-[.16em] text-[#65a85c]">
                      {mode === 'deposit' ? 'Deposit' : 'Withdraw'}
                    </p>
                    <h2 className="mt-1 text-xl font-semibold text-[#0b4537]">
                      {mode === 'deposit' ? 'Add funds' : 'Cash out'}
                    </h2>
                    <p className="mt-1 text-xs leading-5 text-[#60716b]">
                      {mode === 'deposit'
                        ? 'Move money into your Madallion ledger.'
                        : 'Request a payout to your saved crypto wallet.'}
                    </p>
                  </div>
                  <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-white/10 text-[#b9f47f]">
                    {mode === 'deposit' ? <ArrowDownLeft size={18} /> : <ArrowUpRight size={18} />}
                  </span>
                </div>

                {planContext && mode === 'deposit' && (
                  <p className="mt-4 rounded-xl bg-white/10 px-3 py-2 text-[11px] leading-5 text-[#dcebe4]">
                    Funding plan #{planContext}. After the deposit clears, activate it from the plan table.
                  </p>
                )}

                {mode === 'deposit' && (
                  <div className="mt-4 grid grid-cols-2 gap-3">
                    <label className="flex flex-col gap-1 text-[11px] font-medium text-[#8eaea0]" htmlFor="wallet-asset">
                      Asset
                      <select
                        id="wallet-asset"
                        value={asset}
                        onChange={(event) => {
                          const next = event.target.value as Stablecoin
                          setAsset(next)
                          if (network && !isNetworkAllowed(next, network)) setNetwork('')
                        }}
                        className="rounded-xl border border-white/15 bg-[#071a18] px-3 py-2.5 text-sm text-white outline-none focus:border-[#b9f47f]"
                      >
                        {STABLECOINS.map((option) => <option key={option} value={option}>{option}</option>)}
                      </select>
                    </label>
                    <label className="flex flex-col gap-1 text-[11px] font-medium text-[#8eaea0]" htmlFor="wallet-network">
                      Network
                      <select
                        id="wallet-network"
                        value={network}
                        onChange={(event) => setNetwork(event.target.value as CryptoNetwork | '')}
                        className="rounded-xl border border-white/15 bg-[#071a18] px-3 py-2.5 text-sm text-white outline-none focus:border-[#b9f47f]"
                      >
                        <option value="">Select network</option>
                        {networksForAsset(asset).map((option) => <option key={option} value={option}>{NETWORK_LABELS[option]}</option>)}
                      </select>
                    </label>
                  </div>
                )}
                {mode === 'deposit' && network && <DepositNetworkPanel asset={asset} network={network} />}
                {mode === 'withdraw' && (
                  <div className="mt-4 rounded-xl bg-white/10 px-3 py-2 text-[11px] leading-5 text-[#dcebe4]">
                    <p>
                      {payoutDestination
                        ? `Payout wallet: ${payoutDestination.asset} on ${NETWORK_LABELS[payoutDestination.network]} · ${payoutDestination.address_masked ?? 'saved'}`
                        : 'Save a crypto payout wallet above before withdrawing.'}
                    </p>
                    {payoutGuard && !payoutGuard.allowed && <p className="mt-1 font-medium text-amber-200">{payoutGuard.message}</p>}
                  </div>
                )}
                <div className="mt-4 rounded-2xl border border-white/10 bg-white/5 p-4">
                  <p className="text-xs text-[#8eaea0]">Enter amount ({displayAsset})</p>
                  <div className="mt-2 flex items-baseline gap-2">
                    <span className="text-2xl font-semibold text-[#b9f47f]">{displayAsset}</span>
                    <input
                      type="number"
                      inputMode="decimal"
                      min={mode === 'deposit' ? MIN_DEPOSIT_USDT : withdrawalMin}
                      max={mode === 'deposit' ? MAX_DEPOSIT_USDT : walletBalance}
                      step="1"
                      placeholder="0.00"
                      value={amount}
                      onChange={(e) => {
                        setAmount(e.target.value)
                        setError('')
                      }}
                      className="w-full min-w-0 bg-transparent text-4xl font-semibold text-white outline-none placeholder:text-white/30"
                      aria-label="Amount"
                      aria-invalid={Boolean(amountError)}
                      aria-describedby={amountError ? 'amount-error' : undefined}
                    />
                  </div>
                  {mode === 'deposit' && amountNum > 0 && networkError && <p className="mt-2 text-xs font-medium text-amber-200">{networkError}</p>}
                  {amountError && <p id="amount-error" role="alert" className="mt-2 text-xs font-medium text-rose-300">{amountError}</p>}
                  <p className="mt-3 text-xs text-[#8eaea0]">Available: {formatStable(walletBalance, displayAsset)}</p>
                  {mode === 'withdraw' && amountNum > 0 && (
                    <p className="mt-1 text-xs text-[#8eaea0]">
                      {firstWithdrawal ? 'First withdrawal' : 'On-demand withdrawal'} · {formatFeePct(schedule ? withdrawalFeeBps(firstWithdrawal, schedule) : 0)} fee · You receive {formatStable(withdrawalQuote?.net ?? 0, displayAsset)}
                    </p>
                  )}
                </div>

                <div className="mt-3 flex flex-wrap gap-2">
                  {(mode === 'deposit' ? DEPOSIT_PRESETS : WITHDRAWAL_PRESETS.filter((preset) => preset <= walletBalance)).map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setAmount(String(preset))}
                      className="rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-[#dcebe4]"
                    >
                      {formatStable(preset, displayAsset)}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  disabled={amountNum <= 0 || Boolean(amountError) || submitting || (mode === 'withdraw' && (!payoutReady || !schedule || Boolean(payoutGuard && !payoutGuard.allowed))) || (mode === 'deposit' && Boolean(networkError))}
                  className="soft-3d-button mt-4 w-full rounded-2xl py-4 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-45"
                  onClick={() => void submitWalletAction()}
                >
                  {mode === 'deposit' ? <ArrowDownLeft size={16} /> : <ArrowUpRight size={16} />}
                  {submitting ? 'Submitting…' : mode === 'deposit' ? 'Continue deposit' : 'Withdraw'}
                </button>

                {actionMessage && (
                  <p role="status" className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
                    {actionMessage}
                  </p>
                )}

                {error && (
                  <div role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
                    {error}
                  </div>
                )}
              </section>

              {mode === 'withdraw' && (
                <section className="mt-3 rounded-3xl border border-[#dfe8e2] soft-3d p-4 shadow-sm">
                  <ul className="flex flex-col gap-2 text-xs text-[#60716b]">
                    <li className="flex items-center gap-2">
                      <Clock3 size={14} className="text-[#65a85c]" />
                      Processing follows ledger settlement windows
                    </li>
                    <li className="flex items-center gap-2">
                      <ArrowUpRight size={14} className="text-[#65a85c]" />
                      Amounts subject to available balance and programme limits
                    </li>
                  </ul>
                </section>
              )}

              {mode === 'deposit' && (
                <>
                  <section className="mt-4 rounded-3xl border border-[#dfe8e2] soft-3d p-4 shadow-sm">
                    <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#65a85c]">How deposits work</p>
                    <p className="mt-2 text-sm leading-6 text-[#60716b]">
                      Choose an amount, then complete funding through your configured payment channel. Credited balances
                      update your available balance above.
                    </p>
                  </section>
                  <DepositProof
                    amount={amountNum}
                    amountMinor={Number.isFinite(amountNum) && amountNum > 0 ? Math.round(amountNum * 100) : undefined}
                    reference={depositReference}
                    defaultAsset={asset}
                    defaultNetwork={network}
                    expiresAt={depositExpiresAt}
                  />
                </>
              )}
                </div>

                <div className="space-y-4">
                  <section className="space-y-3" aria-label="Your certificates">
                    <div className="flex items-end justify-between gap-3">
                      <div>
                        <p className="text-[10px] font-bold uppercase tracking-[.18em] text-[#C7A566]">Certificates</p>
                        <h2 className="mt-1 text-lg font-semibold text-white">Your proof of participation</h2>
                      </div>
                      <span className="text-[10px] text-[#94A69D]">Preview &amp; share</span>
                    </div>

                    <InvestmentCertificateCard
                      investment={latestInvestment}
                      memberName={memberName}
                      onPreview={latestInvestment ? () => setInvestmentShare(latestInvestment) : undefined}
                    />

                    <WithdrawalCertificateCard
                      withdrawal={certificateWithdrawal}
                      memberName={memberName}
                      onPreview={certificateWithdrawal ? () => setWithdrawalShare(certificateWithdrawal) : undefined}
                    />
                  </section>

                  <section className="relative mt-6 overflow-hidden rounded-3xl border border-[#d7e8c9] bg-[radial-gradient(circle_at_top_right,_rgba(199,165,102,.24),_transparent_46%),linear-gradient(145deg,#0b4537_0%,#071a18_72%,#0a2b23_100%)] p-5 text-white shadow-[0_18px_36px_rgba(4,24,20,.18)]">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-[.18em] text-[#b9f47f]">Referral earnings</p>
                    <p className="mt-2 text-3xl font-semibold tracking-tight">{toMoney(referralAvailable)}</p>
                    <p className="mt-1 text-xs text-[#a8c7b8]">Available to withdraw</p>
                  </div>
                  <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/10 text-[#b9f47f]">
                    <Users size={20} />
                  </span>
                </div>

                <div className="mt-4 grid grid-cols-2 gap-2">
                  <div className="rounded-xl border border-white/10 bg-white/5 px-3 py-2.5">
                    <p className="text-[9px] font-bold uppercase tracking-[.12em] text-[#8fbfa8]">Lifetime earned</p>
                    <p className="mt-1 text-sm font-semibold">{toMoney(referralCredits?.lifetime ?? 0)}</p>
                  </div>
                  <div className="rounded-xl border border-white/10 bg-white/5 px-3 py-2.5">
                    <p className="text-[9px] font-bold uppercase tracking-[.12em] text-[#8fbfa8]">Referrals</p>
                    <p className="mt-1 text-sm font-semibold">{toNumeric(referralCredits?.referrals ?? 0).toLocaleString('en-NG')}</p>
                  </div>
                </div>

                <p className="mt-3 text-xs leading-5 text-[#a8c7b8]">
                  Earn {referralRewardRangeLabel(referralRange)} for each qualified referral, set by the plan your invitee funds.
                  Referral payouts are added to your wallet and recorded as{' '}
                  <span className="font-semibold text-white">Referral payment</span> in transaction history.
                  {referralAvailable > 0 ? ' Your available referral balance is included in your wallet total.' : ''}
                  {referralAvailable >= withdrawalMin
                    ? ' You can withdraw them with your wallet balance.'
                    : ` Withdrawals open at ${toMoney(withdrawalMin)}.`}
                </p>

                <div className="mt-4 grid gap-2 sm:grid-cols-2">
                  <Link
                    href="/affiliate"
                    className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#b9f47f] px-4 text-sm font-semibold text-[#071a18] transition hover:brightness-105"
                  >
                    Invite &amp; earn <ArrowRight size={16} />
                  </Link>
                  <button
                    type="button"
                    onClick={() => switchMode('withdraw')}
                    className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 text-sm font-semibold text-[#eaf2ed] transition hover:bg-white/10"
                  >
                    Withdraw earnings
                  </button>
                </div>
                  </section>

                  <section className="rounded-3xl border border-white/10 bg-white/[.035] p-4">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <p className="text-[10px] font-bold uppercase tracking-[.16em] text-[#C7A566]">Ledger accounts</p>
                        <h2 className="mt-1 text-sm font-semibold text-white">Where your money sits</h2>
                      </div>
                      <span className="text-[10px] text-[#94A69D]">{rows.length} accounts</span>
                    </div>
                    <div className="mt-3 space-y-2">
                      {rows.slice(0, 6).map((account, index) => (
                        <WalletAccountRow key={account.id ?? index} account={account} />
                      ))}
                      {!rows.length && (
                        <p className="rounded-xl border border-dashed border-white/15 px-3 py-4 text-center text-xs text-[#94A69D]">
                          No ledger accounts returned yet.
                        </p>
                      )}
                    </div>
                  </section>

                  <section className="rounded-3xl border border-white/10 bg-white/[.035] p-4">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <p className="text-[10px] font-bold uppercase tracking-[.16em] text-[#C7A566]">Wallet activity</p>
                        <h2 className="mt-1 text-sm font-semibold text-white">Recent movements</h2>
                      </div>
                      <Link href="/dashboard/activity" className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#b9f47f]">
                        View all <ChevronRight size={12} aria-hidden="true" />
                      </Link>
                    </div>
                    <div className="mt-2 divide-y divide-white/10">
                      {walletTransactions.slice(0, 4).map((row, index) => (
                        <Transaction key={row.id ?? index} row={row} memberName={memberName} />
                      ))}
                      {!walletTransactions.length && (
                        <p className="px-3 py-4 text-center text-xs text-[#94A69D]">No wallet activity yet.</p>
                      )}
                    </div>
                  </section>
                </div>
              </div>
            </div>

            </>
        ) : (
          <>
            <header className="border-b border-[#dfe8e2] bg-white px-5 py-5 sm:px-8 lg:border-white/10 lg:bg-transparent">
              <div className="mx-auto flex max-w-7xl items-center gap-4">
                <button className="lg:hidden" onClick={() => setMenuOpen(true)} aria-label="Open menu">
                  <Menu size={20} />
                </button>
                <div>
                  <p className="text-xs uppercase tracking-[0.22em] text-[#65a85c] lg:text-[#719486]">Member workspace</p>
                  <h1 className="mt-1 flex items-center gap-2 text-xl font-semibold text-[#0b4537] lg:text-white">
                    {section === 'investments' ? (
                      <Layers size={20} className="text-[#2f7a4a] lg:text-[#b9f47f]" />
                    ) : (
                      <Activity size={20} className="text-[#2f7a4a] lg:text-[#b9f47f]" />
                    )}
                    {title}
                  </h1>
                </div>
                <Link href="/dashboard/notifications" aria-label="Notifications" className="ml-auto inline-flex size-10 shrink-0 items-center justify-center rounded-full border border-[#dfe8e2] text-[#0b4537] hover:bg-[#f4f8f3] lg:border-white/15 lg:text-[#b9f47f] lg:hover:bg-white/5">
                  <Bell size={18} aria-hidden="true" />
                </Link>
              </div>
            </header>
            <section className="mx-auto max-w-7xl p-5 sm:p-8">
              <p className="text-sm text-[#60716b] lg:text-[#8eaea0]">{subtitle}</p>
              {error && section !== 'investments' && (
                <div role="alert" className="mt-5 rounded-xl border border-red-300/20 bg-red-300/5 p-4 text-sm text-red-700 lg:text-red-200">
                  <p>{error}</p>
                </div>
              )}
              {loading && <p className="mt-6 text-sm text-[#708079]">Loading {section}…</p>}
              {!loading && section === 'investments' && (
                <div className="mt-6 space-y-6">
                  <PortfolioSummary investments={investments} />
                  <MaturityNudges investments={investments} />
                  {investments.length === 0 ? (
                    <div className="rounded-3xl border border-dashed border-[#dfe8e2] bg-white p-7 lg:border-white/10 lg:bg-transparent">
                      <Layers size={20} className="mb-2 block text-[#a9b7b0] lg:text-[#63897b]" />
                      <p className="font-medium text-[#0b4537] lg:text-white">No investments yet</p>
                      <p className="mt-2 text-sm text-[#708079]">
                        Your investments will appear here after you subscribe to a plan.
                        {error ? ' (Ledger is still syncing — try again shortly.)' : ''}
                      </p>
                      <Link
                        href="/plans"
                        className="soft-3d-button mt-5 inline-flex items-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold"
                      >
                        Explore plans <ArrowRight size={15} />
                      </Link>
                    </div>
                  ) : (
                    <div className="grid gap-4">
                      {investments.map((investment, index) => (
                        <div
                          key={investment.id ?? index}
                          id={investment.id != null ? `investment-${investment.id}` : undefined}
                          className="scroll-mt-24 space-y-3"
                        >
                          <MaturityProgressBar investment={investment} />
                          <TierMigrationNotice
                            investment={investment}
                            onMigrated={(target) =>
                              setRows((current) =>
                                current.map((row) =>
                                  row.id != null && row.id === investment.id
                                    ? { ...row, plan: target, plan_id: target.id, plan_name: target.name }
                                    : row,
                                ),
                              )
                            }
                          />
                          <MaturityActions investment={investment} />
                          <InvestmentTopUpCard
                            investment={investment}
                            onUpdated={(principal) =>
                              setRows((current) =>
                                current.map((row) =>
                                  row.id != null && row.id === investment.id ? { ...row, principal } : row,
                                ),
                              )
                            }
                          />
                          <LockBoostCard
                            investment={investment}
                            onExtended={(nextMaturityAt) =>
                              setRows((current) =>
                                current.map((row) =>
                                  row.id != null && row.id === investment.id
                                    ? {
                                        ...row,
                                        maturity_at: nextMaturityAt,
                                        ends_at: nextMaturityAt,
                                        matures_at: nextMaturityAt,
                                        maturity_date: nextMaturityAt,
                                      }
                                    : row,
                                ),
                              )
                            }
                          />
                          <AutoRolloverToggle
                            investment={investment}
                            onChange={(enabled) =>
                              setRows((current) =>
                                current.map((row) =>
                                  row.id != null && row.id === investment.id ? { ...row, rollover_enabled: enabled } : row,
                                ),
                              )
                            }
                          />
                          <FeeBreakdown investment={investment} />
                          <InvestmentCertificate investment={investment} memberName={memberName} />
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
              {!loading && !error && section === 'activity' && (
                <div className="mt-6 max-h-[70vh] divide-y divide-white/10 overflow-y-auto overscroll-contain rounded-2xl border border-white/10 soft-3d-dark px-5">
                  {rows.length ? (
                    rows.map((row, index) => <Transaction key={row.id ?? index} row={row} memberName={memberName} />)
                  ) : (
                    <Empty text="No transactions have been recorded yet." />
                  )}
                </div>
              )}
            </section>
          </>
        )}
      </div>

      {depositConfirmOpen && (
        <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/65 p-4 backdrop-blur-sm sm:items-center" role="dialog" aria-modal="true" aria-labelledby="deposit-confirm-title">
          <div className="w-full max-w-md rounded-3xl border border-[#dfe8e2] bg-[#f4f8f3] p-5 text-[#0b4537] shadow-2xl">
            <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[.16em] text-[#65a85c]">
              <CalendarDays size={13} aria-hidden="true" /> First deposit
            </p>
            <h2 id="deposit-confirm-title" className="mt-1 text-xl font-semibold">Confirm your first deposit</h2>
            <p className="mt-1 text-xs leading-5 text-[#60716b]">
              Check the amount, network, and dates before you continue. Your deposit is credited after the network confirms the transfer.
            </p>
            <dl className="mt-4 space-y-2 rounded-2xl border border-[#dfe8e2] bg-white p-4 text-sm">
              <div className="flex justify-between gap-3"><dt className="text-[#60716b]">Amount</dt><dd className="font-semibold">{formatStable(amountNum, displayAsset)}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-[#60716b]">Asset</dt><dd className="font-semibold">{asset}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-[#60716b]">Network</dt><dd className="text-right font-semibold">{network ? NETWORK_LABELS[network] : '—'}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-[#60716b]">Settlement date</dt><dd className="text-right font-semibold">{formatConfirmDate(depositSettlementDate)}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-[#60716b]">Maturity date</dt><dd className="text-right font-semibold">{depositPlan ? formatConfirmDate(depositMaturityDate) : 'Set when you activate a plan'}</dd></div>
              {depositPlan && (
                <div className="flex justify-between gap-3 border-t border-[#e7eee8] pt-2"><dt className="text-[#60716b]">Plan</dt><dd className="font-semibold">{depositPlan.name}</dd></div>
              )}
            </dl>
            <p className="mt-3 flex items-start gap-1.5 text-[11px] leading-5 text-[#60716b]">
              <CheckCircle2 size={13} className="mt-0.5 shrink-0 text-[#65a85c]" aria-hidden="true" />
              Dates are estimates. The plan term starts when the deposit clears and the plan is activated.
            </p>
            <div className="mt-4 flex gap-2">
              <button type="button" onClick={() => setDepositConfirmOpen(false)} className="flex-1 rounded-xl border border-[#dfe8e2] bg-white py-3 text-sm font-semibold text-[#0b4537]">
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setDepositConfirmOpen(false)
                  void submitWalletAction(true)
                }}
                className="flex-1 rounded-xl bg-[#0b4537] py-3 text-sm font-semibold text-white"
              >
                Confirm deposit
              </button>
            </div>
          </div>
        </div>
      )}

      {withdrawalConfirmOpen && (
        <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/65 p-4 backdrop-blur-sm sm:items-center" role="dialog" aria-modal="true" aria-labelledby="withdraw-confirm-title">
          <div className="w-full max-w-md rounded-3xl border border-[#dfe8e2] bg-[#f4f8f3] p-5 text-[#0b4537] shadow-2xl">
            <p className="text-[10px] font-bold uppercase tracking-[.16em] text-[#65a85c]">Final check</p>
            <h2 id="withdraw-confirm-title" className="mt-1 text-xl font-semibold">Confirm network and fee</h2>
            <p className="mt-1 text-xs leading-5 text-[#60716b]">
              Check the destination network before you submit. On-chain transfers cannot be reversed.
            </p>
            <dl className="mt-4 space-y-2 rounded-2xl border border-[#dfe8e2] bg-white p-4 text-sm">
              <div className="flex justify-between gap-3"><dt className="text-[#60716b]">Amount</dt><dd className="font-semibold">{formatStable(amountNum, displayAsset)}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-[#60716b]">Network</dt><dd className="text-right font-semibold">{payoutDestination ? NETWORK_LABELS[payoutDestination.network] : '—'}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-[#60716b]">Destination</dt><dd className="max-w-[60%] break-all text-right font-mono text-xs font-semibold">{payoutDestination?.address_masked ?? '—'}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-[#60716b]">Fee</dt><dd className="font-semibold">{formatFeePct(schedule ? withdrawalFeeBps(firstWithdrawal, schedule) : 0)}</dd></div>
              <div className="flex justify-between gap-3 border-t border-[#e7eee8] pt-2"><dt className="font-semibold">You receive</dt><dd className="font-semibold text-[#2f7a4a]">{formatStable(withdrawalQuote?.net ?? 0, displayAsset)}</dd></div>
            </dl>
            <label className="mt-4 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-900">
              <input type="checkbox" checked={withdrawalConfirmed} onChange={(event) => setWithdrawalConfirmed(event.target.checked)} className="mt-0.5 size-4 shrink-0 accent-[#0b4537]" />
              I checked the network, address, and fee. I understand this withdrawal cannot be reversed after broadcast.
            </label>
            <div className="mt-4 flex gap-2">
              <button type="button" onClick={() => setWithdrawalConfirmOpen(false)} className="flex-1 rounded-xl border border-[#dfe8e2] bg-white py-3 text-sm font-semibold text-[#0b4537]">
                Cancel
              </button>
              <button
                type="button"
                disabled={!withdrawalConfirmed || submitting}
                onClick={() => {
                  setWithdrawalConfirmOpen(false)
                  void submitWalletAction(true)
                }}
                className="flex-1 rounded-xl bg-[#0b4537] py-3 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-45"
              >
                {submitting ? 'Submitting…' : 'Confirm withdrawal'}
              </button>
            </div>
          </div>
        </div>
      )}

      <InviteEarnPopup />
      <MemberTabBar />
      <WithdrawalShareDialog
        withdrawal={withdrawalShare}
        memberName={memberName}
        onClose={() => setWithdrawalShare(null)}
      />
      <InvestmentShareDialog
        investment={investmentShare}
        memberName={memberName}
        onClose={() => setInvestmentShare(null)}
      />
    </main>
  )
}

function WalletAccountRow({ account }: { account: Row }) {
  const name = String(account.name ?? account.account_name ?? account.type ?? 'Ledger account')
  const balance = toNumeric(account.balance ?? account.current_balance ?? account.amount)
  return (
    <div className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/[.03] px-3 py-2.5">
      <div className="min-w-0">
        <p className="truncate text-xs font-semibold text-white">{toTitleCase(name)}</p>
        <p className="mt-0.5 text-[10px] uppercase tracking-[.12em] text-[#94A69D]">
          {String(account.type ?? account.account_type ?? 'ledger')}
        </p>
      </div>
      <p className="shrink-0 text-xs font-semibold text-[#b9f47f]">{toMoney(balance)}</p>
    </div>
  )
}

function transactionLabel(row: Row): string {
  const raw = String(row.description ?? row.narration ?? row.reference ?? row.type ?? 'Ledger transaction')
  const combined = [row.description, row.narration, row.reference, row.type, row.kind, row.category]
    .filter(Boolean)
    .join(' ')
  if (/referral|commission|invite bonus/i.test(combined)) return 'Referral payment'
  const gateway = String(row.metadata?.gateway ?? row.gateway ?? '').trim()
  if (gateway && /deposit/i.test(combined)) return `${toTitleCase(gateway)} deposit`
  if (gateway && /withdraw|cash.?out|payout/i.test(combined)) return `${toTitleCase(gateway)} withdrawal`
  return raw
}

function Transaction({ row, memberName }: { row: Row; memberName: string }) {
  const amount = toNumeric(row.amount ?? row.total_amount ?? row.value)
  const label = transactionLabel(row)
  const created = row.created_at ?? row.createdAt ?? row.date
  const timestamp = created ? (Number(created) < 1e12 ? Number(created) * 1000 : created) : null
  const kind = String(row.type ?? row.kind ?? row.description ?? '').toLowerCase()
  const shareableProof = /deposit|funding|top.?up|withdraw|cash.?out|payout|disburs/.test(kind)
  return (
    <article className="py-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span
            className={`mt-0.5 shrink-0 rounded-full p-2 ${
              amount >= 0
                ? 'bg-[#183e31] text-[#b9f47f]'
                : 'bg-[#3c2925] text-[#ffb19d]'
            }`}
          >
            {amount >= 0 ? <ArrowDownLeft size={16} /> : <ArrowUpRight size={16} />}
          </span>
          <div className="min-w-0">
            <p className="text-sm font-medium leading-5 text-white">{label}</p>
            <p className="mt-1 text-xs text-[#a8c7b8]">
              {timestamp ? new Date(timestamp).toLocaleString() : 'Date unavailable'} · {String(row.status ?? 'recorded')}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          <p className="whitespace-nowrap text-sm font-semibold text-white">{toMoney(Math.abs(amount), '0 USDT')}</p>
          {shareableProof && <PaymentProof transaction={row} memberName={memberName} />}
        </div>
      </div>
    </article>
  )
}

function Empty({ text }: { text: string }) {
  return (
    <p className="rounded-2xl border border-dashed border-[#dfe8e2] px-4 py-8 text-center text-sm text-[#708079] lg:border-white/10">
      <FileText size={20} className="mx-auto mb-2 block text-[#a9b7b0] lg:text-[#63897b]" />
      {text}
    </p>
  )
}

'use client'

import Link from 'next/link'
import useSWR, { useSWRConfig } from 'swr'
import { antiThrottleSwrConfig } from '@/lib/swr'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import {
  Activity,
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  Bell,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock3,
  FileText,
  Layers,
  Loader2,
  Lock,
  LogOut,
  Menu,
  Settings2,
  Users,
} from 'lucide-react'
import { clearXanoSession, getXanoSession } from '@/lib/xano-auth'
import { fromMinorUnits, normalizeLedgerAccount, normalizeLedgerTransaction, toMoney, toNumeric, toTitleCase } from '@/lib/xano-client'
import { createInvestment, getPlans, normalizeInvestment, PLANS_KEY, requestWithdrawal, type Investment, type Plan } from '@/lib/investment-api'
import type { AddressGuard } from '@/lib/address-book'
import { getReferralCredits, memberSafeError, type ReferralCredits } from '@/lib/member-routes'
import { WITHDRAWAL_PRESETS, WITHDRAWAL_RAIL_MINIMUMS } from '@/lib/program-limits'
import { calculateWithdrawal, formatFeePct, formatStable, hasPriorWithdrawal, withdrawalFeeBps, withdrawalMinimum } from '@/lib/fee-schedule'
import { useFeeSchedule } from '@/lib/use-fee-schedule'
import { ActivityTicker } from '@/components/activity-ticker'
import { MemberTabBar } from '@/components/member-tab-bar'
import { InviteEarnPopup } from '@/components/invite-earn-popup'
import { useDialogBehavior } from '@/lib/use-dialog-behavior'
import { AutoRolloverToggle, InvestmentTopUpCard, LockBoostCard, MaturityProgressBar, PortfolioSummary, SettlementCalendar, TierLadderCard, TierMigrationNotice } from '@/components/investment-widgets'
import { MemberPortfolioChart } from '@/components/member-portfolio-chart'
import { InvestmentCertificateCard } from '@/components/investment-certificate-card'
import { InvestmentShareDialog } from '@/components/investment-share-dialog'
import { DepositCertificateCard } from '@/components/deposit-certificate-card'
import { WithdrawalCertificateCard } from '@/components/withdrawal-certificate-card'
import type { PaymentCertificateDetails } from '@/components/payment-certificate-card'
import { MaturitySharePrompt, ReferralPayoutPrompt, SettledWithdrawalPrompt } from '@/components/share-prompts'
import { PayoutDestinationCard } from '@/components/payout-destination-card'
import type { PayoutDestination } from '@/lib/payout-destination'
import { NETWORK_LABELS, type CryptoNetwork, type Stablecoin } from '@/lib/stablecoins'
import { FeeBreakdown } from '@/components/fee-breakdown'
import { toTimestamp } from '@/lib/pending-route'
import { currentSettlementCycle, nextSettlementAt } from '@/lib/payout-cadence'
import { clearPendingPlan, getPendingPlan, planDepositHref, rememberPendingPlan, type PendingPlan } from '@/lib/plan-links'
import { forgetPendingDeposit, listPendingDeposits, updatePendingDeposit, type PendingDepositOrder } from '@/lib/pending-wallet-activity'
import { nextPlanForAmount, planMaximum, planMinimum } from '@/lib/plan-tiers'
import { MaturityActions } from '@/components/maturity-actions'
import { EarlyExitCard } from '@/components/early-exit-card'
import { MaturityNudges } from '@/components/maturity-nudges'
import { PaymentProof } from '@/components/payment-proof'
import { WithdrawalShareDialog, type WithdrawalShareDetails } from '@/components/withdrawal-share-dialog'
import { CryptoCheckout } from '@/components/crypto-checkout'

type Section = 'investments' | 'wallet' | 'activity'
type Row = Record<string, any>

const navigation = [
  { href: '/dashboard', label: 'Overview' },
  { href: '/dashboard/wallet', label: 'Wallet' },
  { href: '/dashboard/investments', label: 'Investments' },
  { href: '/dashboard/activity', label: 'Activity' },
  { href: '/affiliate', label: 'Referrals' },
  { href: '/dashboard/notifications', label: 'Notifications' },
  { href: '/dashboard/account', label: 'Account' },
]

const shortDate = (value: number | null): string =>
  value ? new Date(value).toLocaleDateString('en-US', { day: 'numeric', month: 'short' }) : '—'

const settlementDate = (value: number | null): string =>
  value ? new Date(value).toLocaleString('en-US', { weekday: 'short', hour: '2-digit', minute: '2-digit' }) : '—'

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

function investmentsFrom(response: any): Investment[] {
  return rowsFrom(response, 'investments', 'items', 'data.investments', 'data.items', 'data.rows', 'rows', 'inv_page.items').map(normalizeInvestment)
}


function activatedInvestment(result: unknown, plan: Plan | null, planName: string, amount: number): Investment {
  const payload = result as Record<string, any> | null | undefined
  const body = payload?.investment ?? payload?.data?.investment ?? payload?.data ?? payload
  const row = body && typeof body === 'object' ? body : {}
  return {
    ...row,
    id: row.id ?? row.investment_id ?? row.investmentId,
    plan: row.plan && typeof row.plan === 'object' ? row.plan : plan ?? undefined,
    plan_id: Number(row.plan_id ?? plan?.id) || undefined,
    plan_name: String(row.plan_name ?? plan?.name ?? planName),
    principal: amount,
    daily_rate_bps: Number(row.daily_rate_bps ?? plan?.daily_rate_bps ?? 0) || undefined,
    currency: String(row.currency ?? plan?.currency ?? 'USDT'),
    created_at: row.created_at ?? Date.now(),
  }
}

function profileNameFrom(response: any): string {
  const user = response?.user ?? response?.data?.user ?? response?.data ?? response
  return String(user?.name ?? user?.full_name ?? user?.display_name ?? '').trim()
}

function lockUntilFrom(response: any): number | null {
  const user = response?.user ?? response?.data?.user ?? response?.data ?? response
  const raw = user?.lock_until ?? user?.lockUntil
  if (raw == null || raw === '') return null
  const ms = new Date(raw).getTime()
  return Number.isFinite(ms) ? ms : null
}

function authFailure(message: string) {
  return /(?:^|\D)401(?:\D|$)|unauthenticated|not authenticated|invalid token|token expired/i.test(message)
}

function planForInvestment(investment: Investment, plans?: Plan[]): Plan | null {
  if (investment.plan) return investment.plan
  return (
    plans?.find(
      (plan) => String(plan.id) === String(investment.plan_id) || plan.name === investment.plan_name,
    ) ?? null
  )
}

export default function MemberWorkspacePage({ section }: { section: Section }) {
  const router = useRouter()
  const pathname = usePathname() || ''
  const { data: catalogue } = useSWR(PLANS_KEY, getPlans, antiThrottleSwrConfig)
  const { mutate } = useSWRConfig()
  const [menuOpen, setMenuOpen] = useState(false)
  const [rows, setRows] = useState<Row[]>([])
  const [walletInvestments, setWalletInvestments] = useState<Investment[]>([])
  const [walletTransactions, setWalletTransactions] = useState<Row[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshTick, setRefreshTick] = useState(0)
  const [error, setError] = useState('')
  const [mode, setMode] = useState<'deposit' | 'withdraw'>('deposit')
  const [amount, setAmount] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [actionMessage, setActionMessage] = useState('')
  const [payoutReady, setPayoutReady] = useState(false)
  const [payoutDestination, setPayoutDestination] = useState<PayoutDestination | null>(null)
  const [ledgerOpen, setLedgerOpen] = useState(false)
  const [payoutGuard, setPayoutGuard] = useState<AddressGuard | null>(null)
  const [withdrawalConfirmOpen, setWithdrawalConfirmOpen] = useState(false)
  const [withdrawalConfirmed, setWithdrawalConfirmed] = useState(false)
  const withdrawalRequestKey = useRef('')
  useDialogBehavior(withdrawalConfirmOpen, () => setWithdrawalConfirmOpen(false))
  useDialogBehavior(ledgerOpen, () => setLedgerOpen(false))
  useDialogBehavior(menuOpen, () => setMenuOpen(false))
  useEffect(() => {
    setMenuOpen(false)
  }, [pathname])
  const [asset, setAsset] = useState<Stablecoin>('USDT')
  const [network, setNetwork] = useState<CryptoNetwork | ''>('')
  const [depositNetwork, setDepositNetwork] = useState<CryptoNetwork>('BEP20')
  const { schedule } = useFeeSchedule(
    mode === 'withdraw' ? payoutDestination?.asset : asset,
    mode === 'withdraw' ? payoutDestination?.network : depositNetwork,
  )
  const [planContext, setPlanContext] = useState('')
  const [pendingPlan, setPendingPlan] = useState<PendingPlan | null>(null)
  const [pendingDeposits, setPendingDeposits] = useState<PendingDepositOrder[]>([])
  const [depositCredited, setDepositCredited] = useState<number | null>(null)
  const [checkoutPaid, setCheckoutPaid] = useState(false)
  const [activating, setActivating] = useState(false)
  const [activationError, setActivationError] = useState('')
  const [memberName, setMemberName] = useState('')
  const [lockUntil, setLockUntil] = useState<number | null>(null)
  const [memberId, setMemberId] = useState('')
  const [withdrawalShare, setWithdrawalShare] = useState<WithdrawalShareDetails | null>(null)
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
    setPendingPlan(getPendingPlan())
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
      const session = getXanoSession()
      if (!session?.authenticated) {
        clearXanoSession()
        const next = `/dashboard/${section}${window.location.search}`
        router.replace(`/login?next=${encodeURIComponent(next)}`)
        return
      }
      setMemberId(session.user_id ?? '')
      try {
        const response = await fetch('/api/member/bootstrap', { cache: 'no-store', credentials: 'same-origin' })
        if (response.status === 401) {
          clearXanoSession()
          const next = `/dashboard/${section}${window.location.search}`
          router.replace(`/login?next=${encodeURIComponent(next)}`)
          return
        }
        if (!response.ok) throw new Error(`${response.status}: Unable to load this workspace page.`)
        const payload = await response.json()
        if (!mounted) return
        setMemberName(profileNameFrom(payload.profile))
        setLockUntil(lockUntilFrom(payload.profile))
        const accountRows = rowsFrom(payload.accounts, 'accounts', 'items', 'data.accounts', 'data.items', 'data').map(normalizeLedgerAccount)
        const transactionRows = rowsFrom(payload.transactions, 'transactions', 'items', 'data.transactions', 'data.items', 'data').map(normalizeLedgerTransaction)
        const investments = investmentsFrom(payload.investments)
        const sectionError = String(payload.errors?.[section === 'wallet' ? 'accounts' : section === 'activity' ? 'transactions' : 'investments'] ?? '')
        if (sectionError) throw new Error(sectionError)
        if (section === 'investments') {
          setRows(investments as Row[])
        } else if (section === 'wallet') {
          setRows(accountRows)
          setWalletInvestments(investments)
          setWalletTransactions(transactionRows)
          void getReferralCredits()
            .then((referral) => {
              if (!mounted) return
              setReferralCredits(referral)
              if (referral && Number(referral.available) > 0) setReferralPosted(referralTransactionRecorded(payload.transactions))
            })
            .catch(() => undefined)
        } else {
          setRows(transactionRows)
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
  }, [refreshTick, router, section])

  const title = section === 'wallet' ? 'Wallet' : section === 'activity' ? 'Activity' : 'Investments'
  const subtitle =
    section === 'wallet'
      ? 'Deposit, withdraw, and see what’s available to use.'
      : section === 'activity'
        ? 'Recent transactions on your account.'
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
        ? rows.reduce((sum, row) => {
            const text = [row.name, row.account_name, row.account_number, row.type].filter(Boolean).join(' ').toLowerCase()
            if (/accru|interest|earning|yield/.test(text)) return sum
            return sum + toNumeric(row.balance ?? row.current_balance ?? row.amount)
          }, 0) + (referralAccountIncluded || referralPosted ? 0 : referralAvailable)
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

  const latestDeposit = useMemo<PaymentCertificateDetails | null>(() => {
    const rows = walletTransactions
      .filter((row) => {
        const text = [row.type, row.kind, row.description, row.narration, row.reference, row.category]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
        const amount = Number(row.amount ?? row.total_amount ?? row.value ?? 0)
        return /deposit|funding|top.?up/.test(text) && amount > 0
      })
      .map((row) => {
        const id = row.deposit_id ?? row.depositId ?? row.id
        return {
          id: id == null ? undefined : String(id),
          amount: Math.abs(Number(row.amount ?? row.total_amount ?? row.value ?? 0)),
          currency: row.currency,
          network: row.network ?? row.deposit_network ?? row.payout_network,
          addressMasked: row.deposit_address_masked ?? row.payout_address_masked,
          status: row.status,
          reference: row.reference ?? row.id,
          createdAt: row.credited_at ?? row.created_at ?? row.createdAt,
          txHash: row.tx_hash ?? row.txid ?? row.transaction_hash ?? row.hash,
        } satisfies PaymentCertificateDetails
      })
      .sort((a, b) => (toTimestamp(b.createdAt) ?? 0) - (toTimestamp(a.createdAt) ?? 0))
    return rows[0] ?? null
  }, [walletTransactions])

  const latestWithdrawal = useMemo<WithdrawalShareDetails | null>(() => {
    const rows = walletTransactions
      .filter((row) => {
        const text = [row.type, row.kind, row.description, row.narration, row.reference].filter(Boolean).join(' ').toLowerCase()
        return /withdraw|cash.?out|payout|disbur/.test(text) || Number(row.amount ?? row.total_amount ?? row.value ?? 0) < 0
      })
      .flatMap((row) => {
        const id = row.withdrawal_id ?? row.withdrawalId ?? row.id
        if (id == null) return []
        return [{
          id: String(id),
          amount: Math.abs(Number(row.amount ?? row.total_amount ?? row.value ?? 0)),
          currency: row.currency,
          network: row.payout_network ?? row.network,
          addressMasked: row.payout_address_masked,
          status: row.status,
          reference: row.reference ?? row.id,
          createdAt: row.settled_at ?? row.created_at ?? row.createdAt,
          txHash: row.tx_hash ?? row.txid ?? row.transaction_hash ?? row.hash,
        } satisfies WithdrawalShareDetails]
      })
      .sort((a, b) => (toTimestamp(b.createdAt) ?? 0) - (toTimestamp(a.createdAt) ?? 0))
    return rows[0] ?? null
  }, [walletTransactions])

  /** Unsettled interest: settled slices already sit in Available. */
  const investmentAccrued = useMemo(
    () =>
      activeInvestments.reduce(
        (sum, investment) =>
          sum +
          Math.max(
            0,
            toNumeric(
              investment.net_accrued_total ??
                toNumeric(investment.accrued_total) - toNumeric(investment.settled_interest_total),
            ),
          ),
        0,
      ),
    [activeInvestments],
  )

  const lifetimeAccrued = useMemo(
    () => activeInvestments.reduce((sum, investment) => sum + toNumeric(investment.accrued_total), 0),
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
    return Math.max(lifetimeAccrued, investmentAccrued + settledEarnings, accountEarnings)
  }, [walletInvestments, lifetimeAccrued, investmentAccrued, settledEarnings, accountEarnings])

  const lockedPrincipal = useMemo(
    () => activeInvestments.reduce((sum, investment) => sum + toNumeric(investment.principal), 0),
    [activeInvestments],
  )

  const earliestMaturity = useMemo(() => {
    const dates = activeInvestments
      .map((investment) => toTimestamp(investment.maturity_at ?? investment.ends_at ?? investment.matures_at ?? investment.maturity_date ?? investment.end_date))
      .filter((value): value is number => value != null)
      .sort((a, b) => a - b)
    return dates[0] ?? null
  }, [activeInvestments])

  const nextSettlement = useMemo(() => {
    const now = Date.now()
    const dates = activeInvestments
      .map((investment) => {
        const plan = planForInvestment(investment, catalogue?.plans)
        const startAt = toTimestamp(
          investment.started_at ?? investment.start_date ?? investment.created_at,
        )
        const maturityAt = toTimestamp(
          investment.maturity_at ??
            investment.ends_at ??
            investment.matures_at ??
            investment.maturity_date ??
            investment.end_date,
        )
        const lastSettlementAt = toTimestamp(investment.metadata?.last_settlement_at)
        const cycle = currentSettlementCycle(plan, {
          startAt,
          maturityAt,
          now,
          lastSettlementAt,
        })
        return cycle?.endAt ?? nextSettlementAt(plan, {
          startAt,
          maturityAt,
          now,
          nextPayoutAt: toTimestamp(investment.next_payout_at ?? investment.next_payout_date),
        })
      })
      .filter((value): value is number => value != null)
      .sort((a, b) => a - b)
    return dates[0] ?? earliestMaturity
  }, [activeInvestments, earliestMaturity, catalogue])

  const totalPortfolio = walletBalance + lockedPrincipal + accruedEarnings

  const settlementLabel = nextSettlement
    ? nextSettlement <= Date.now()
      ? 'interest settling now'
      : nextSettlement === earliestMaturity
        ? `interest settles at maturity ${shortDate(earliestMaturity)}`
        : `next interest ${settlementDate(nextSettlement)}`
    : 'no settlement scheduled'

  const amountNum = Number(String(amount).replace(/[^0-9.]/g, '')) || 0
  const firstWithdrawal = useMemo(() => !hasPriorWithdrawal(walletTransactions), [walletTransactions])
  const isEarly = lockUntil != null && Date.now() < lockUntil
  const policyWithdrawalMin = schedule ? withdrawalMinimum(firstWithdrawal, schedule, isEarly) : 0
  const railWithdrawalMin = payoutDestination?.network
    ? (WITHDRAWAL_RAIL_MINIMUMS[payoutDestination.network as keyof typeof WITHDRAWAL_RAIL_MINIMUMS] ?? 0)
    : 0
  const effectiveWithdrawalMin = Math.max(policyWithdrawalMin, railWithdrawalMin)
  const withdrawalQuote = schedule && mode === 'withdraw' && amountNum > 0 ? calculateWithdrawal(amountNum, firstWithdrawal, schedule, isEarly) : null

  const selectedPlan = useMemo<Plan | null>(() => {
    const planId = Number(planContext)
    if (!Number.isFinite(planId) || planId <= 0) return null
    return catalogue?.plans.find((plan) => Number(plan.id) === planId) ?? null
  }, [catalogue, planContext])
  const activationPlanId =
    selectedPlan?.id ?? (pendingPlan && pendingPlan.plan_id === Number(planContext) ? pendingPlan.plan_id : null)
  const planName =
    selectedPlan?.name ??
    (pendingPlan && pendingPlan.plan_id === Number(planContext) ? pendingPlan.plan_name : planContext ? `Plan #${planContext}` : '')
  const activationMinimum = planMinimum(selectedPlan)
  const activationMaximum = planMaximum(selectedPlan)
  const activationTarget = Math.max(
    activationMinimum,
    pendingPlan && pendingPlan.plan_id === Number(planContext) ? pendingPlan.principal : 0,
    depositCredited ?? 0,
  )
  const activationPrincipal = Math.min(walletBalance, activationTarget)
  const activationShortfall = Math.max(0, activationTarget - walletBalance)
  const activationSuggestedPlan =
    activationMaximum > 0 && activationTarget > activationMaximum && catalogue?.plans?.length
      ? nextPlanForAmount(catalogue.plans, activationTarget, selectedPlan ?? { id: Number(activationPlanId ?? 0) })
      : null
  const planUnavailable = Boolean(
    selectedPlan &&
      (selectedPlan.is_paused || ['paused', 'archived'].includes(String(selectedPlan.status ?? '').toLowerCase())),
  )
  const activationProblem = depositCredited == null
    ? ''
    : !activationPlanId
      ? 'Loading plan details…'
      : planUnavailable
        ? `${planName} is not accepting new investments right now.`
        : activationTarget <= 0
          ? 'Enter a principal amount to activate this plan.'
          : activationMinimum > 0 && activationTarget < activationMinimum
            ? `The minimum for ${planName} is ${toMoney(activationMinimum)}.`
            : activationSuggestedPlan
              ? `${toMoney(activationTarget)} is above ${planName}'s ${toMoney(activationMaximum)} cap. Move to ${activationSuggestedPlan.name}.`
              : activationMaximum > 0 && activationTarget > activationMaximum
                ? `The maximum for ${planName} is ${toMoney(activationMaximum)}.`
                : activationShortfall > 0
                  ? `Your available balance is ${toMoney(walletBalance)}. Add ${toMoney(activationShortfall)} to activate ${planName}.`
                  : ''

  function switchActivationPlan(next: Plan) {
    const nextMaximum = planMaximum(next)
    const nextMinimum = planMinimum(next)
    const target = nextMaximum > 0 ? Math.min(activationTarget, nextMaximum) : activationTarget
    if (target < nextMinimum || target <= 0) return
    rememberPendingPlan(next, target, {
      rollover_enabled: pendingPlan?.rollover_enabled,
      rollover_mode: pendingPlan?.rollover_mode,
    })
    setPendingPlan(getPendingPlan())
    setPlanContext(String(next.id))
    setActivationError('')
    setActionMessage(`${toMoney(target)} fits ${next.name}. Review and activate when ready.`)
    router.replace(planDepositHref(next, target))
  }

  const refreshWallet = useCallback(async () => {
    const response = await fetch('/api/member/bootstrap?fresh=1', { cache: 'no-store', credentials: 'same-origin' })
    if (!response.ok) throw new Error(`${response.status}: Unable to refresh your wallet.`)
    const payload = await response.json()
    if (payload.errors?.accounts) throw new Error(String(payload.errors.accounts))
    if (payload.accounts) {
      setRows(rowsFrom(payload.accounts, 'accounts', 'items', 'data.accounts', 'data.items', 'data').map(normalizeLedgerAccount))
    }
    if (payload.investments) setWalletInvestments(investmentsFrom(payload.investments))
    if (payload.transactions) {
      setWalletTransactions(
        rowsFrom(payload.transactions, 'transactions', 'items', 'data.transactions', 'data.items', 'data').map(normalizeLedgerTransaction),
      )
    }
  }, [])

  const handleDepositVerified = useCallback((creditedAmount: number | null) => {
    const nextAmount = creditedAmount ?? (amountNum > 0 ? amountNum : 0)
    setActivationError('')
    setActionMessage('Deposit verified. Your wallet balance is updating.')
    void refreshWallet()
      .catch(() => undefined)
      .finally(() => setDepositCredited(nextAmount))
  }, [amountNum, refreshWallet])

  const handleOrderCreated = useCallback((order: PendingDepositOrder) => {
    setPendingDeposits((current) => [order, ...current.filter((item) => item.order_id !== order.order_id)])
  }, [])

  const pendingWithdrawals = useMemo(
    () =>
      walletTransactions.filter((row) => {
        const text = [row.type, row.kind, row.description, row.narration, row.reference].filter(Boolean).join(' ').toLowerCase()
        const status = String(row.status ?? '').toLowerCase()
        return /withdraw|cash.?out|payout|disbur/.test(text) && /pending|processing|queued|await|review|requested/.test(status)
      }),
    [walletTransactions],
  )

  useEffect(() => {
    setPendingDeposits(listPendingDeposits(getXanoSession()?.user_id))
  }, [])

  useEffect(() => {
    if (!pendingDeposits.length) return
    let active = true
    async function poll() {
      const results = await Promise.all(
        pendingDeposits.map(async (order) => {
          if (order.provider === 'static') return order
          try {
            const response = await fetch(`/api/crypto/status?orderId=${encodeURIComponent(order.order_id)}`, { cache: 'no-store' })
            if (response.status === 404) return { ...order, status: 'expired' }
            if (!response.ok) return order
            const data = await response.json()
            const status = String(data.status ?? order.status)
            updatePendingDeposit(order.order_id, { status })
            return { ...order, status }
          } catch {
            return order
          }
        }),
      )
      if (!active) return
      const terminal = (status: string) => ['paid', 'credited', 'cancelled', 'failed', 'expired'].includes(status.toLowerCase())
      const settled = results.find((order) => ['paid', 'credited'].includes(order.status.toLowerCase()))
      const remaining = results.filter((order) => !terminal(order.status))
      for (const order of results) {
        if (terminal(order.status)) forgetPendingDeposit(order.order_id)
      }
      setPendingDeposits(remaining)
      if (settled) handleDepositVerified(settled.amount)
    }
    void poll()
    const timer = window.setInterval(() => void poll(), 15_000)
    return () => {
      active = false
      window.clearInterval(timer)
    }
  }, [pendingDeposits.length, handleDepositVerified])

  async function activatePlan() {
    if (!activationPlanId) {
      setActivationError('Plan details are still loading. Try again in a moment.')
      return
    }
    if (activationProblem) {
      setActivationError(activationProblem)
      return
    }
    setActivating(true)
    setActivationError('')
    setActionMessage('')
    try {
      const result = await createInvestment({
        plan_id: Number(activationPlanId),
        principal: Math.round(activationPrincipal * 100),
        ...(selectedPlan?.currency ? { currency: selectedPlan.currency } : {}),
        ...(selectedPlan?.cancel_before_days != null ? { cancel_before_days: selectedPlan.cancel_before_days } : {}),
        ...(pendingPlan?.plan_id === Number(activationPlanId) && pendingPlan.rollover_enabled
          ? {
              rollover_enabled: true,
              rollover_mode: pendingPlan.rollover_mode ?? 'both',
              growth: pendingPlan.rollover_mode === 'growth',
              rollover_terms: 'one_term',
            }
          : {}),
      })
      if (!result) throw new Error('Unable to activate this investment right now. Please verify your balance and try again.')
      clearPendingPlan()
      await mutate((key) => typeof key === 'string' && key.startsWith('member-investments-'))
      await refreshWallet()
      setDepositCredited(null)
      setActionMessage(`${planName} activated. Your investment is live.`)
      setInvestmentShare(activatedInvestment(result, selectedPlan, planName, activationPrincipal))
    } catch (cause) {
      setActivationError(memberSafeError(cause, 'Unable to activate the plan.'))
    } finally {
      setActivating(false)
    }
  }

  function switchMode(next: 'deposit' | 'withdraw') {
    setMode(next)
    setAmount('')
    setError('')
    setActionMessage('')
    setWithdrawalConfirmOpen(false)
    setWithdrawalConfirmed(false)
  }
  useEffect(() => {
    withdrawalRequestKey.current = ''
  }, [amount, mode, payoutDestination?.address_masked])

  const displayAsset = mode === 'deposit' ? asset : payoutDestination?.asset ?? 'USDT'
  const amountError = !schedule
    ? 'The live fee policy is unavailable. Withdrawals are paused.'
    : amountNum > 0 && amountNum < effectiveWithdrawalMin
      ? `Minimum withdrawal is ${formatStable(effectiveWithdrawalMin, displayAsset)}.`
      : amountNum > walletBalance
        ? 'Amount exceeds your available balance.'
        : ''

  async function submitWithdrawal(confirmed = false) {
    setError('')
    setActionMessage('')
    if (!Number.isFinite(amountNum) || amountNum <= 0) {
      setError('Enter a valid amount greater than zero.')
      return
    }
    if (!schedule) {
      setError('The live fee policy is unavailable. Withdrawals are paused.')
      return
    }
    if (amountNum < effectiveWithdrawalMin) {
      setError(`The minimum withdrawal is ${toMoney(effectiveWithdrawalMin)}.`)
      return
    }
    if (amountNum > walletBalance) {
      setError('The withdrawal amount is greater than your available balance.')
      return
    }
    if (!payoutReady) {
      setError('Save a crypto payout wallet before requesting a withdrawal.')
      return
    }
    if (payoutGuard && !payoutGuard.allowed) {
      setError(payoutGuard.message)
      return
    }
    if (!confirmed) {
      setWithdrawalConfirmOpen(true)
      setWithdrawalConfirmed(false)
      return
    }
    setSubmitting(true)
    try {
      const minorUnits = Math.round(amountNum * 100)
      const idempotencyKey =
        withdrawalRequestKey.current ||
        (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2)}`)
      withdrawalRequestKey.current = idempotencyKey
      await requestWithdrawal({
        amount: minorUnits,
        currency: payoutDestination?.asset ?? asset,
        network: payoutDestination?.network ?? (network || undefined),
        withdrawal_type: firstWithdrawal ? 'first' : 'on_demand',
        is_first_withdrawal: firstWithdrawal,
        idempotency_key: idempotencyKey,
      })
      withdrawalRequestKey.current = ''
      setRefreshTick((tick) => tick + 1)
      setActionMessage('Withdrawal request submitted. You can follow its status in History.')
      setAmount('')
    } catch (cause) {
      setError(memberSafeError(cause, 'Unable to submit your withdrawal request. Please try again.'))
    } finally {
      setSubmitting(false)
    }
  }

  const activationCard =
    depositCredited != null && planContext ? (
      <div className="wallet-success-in wallet-success-glow rounded-2xl border border-[#C7A566]/30 bg-[#0B2B23] p-4 text-white">
        <p className="text-[10px] font-bold uppercase tracking-[.16em] text-[#C7A566]">Deposit confirmed</p>
        <p className="mt-1 text-sm font-semibold">Activate {planName} now</p>
        <p className="mt-1 text-xs leading-5 text-[#9EB0A8]">
          Use {toMoney(activationTarget)} from your wallet to start this plan. No need to leave the wallet.
        </p>
        {activationMinimum > 0 && (
          <p className="mt-1 text-[11px] leading-5 text-[#829088]">
            Minimum to activate: {toMoney(activationMinimum)}. A smaller deposit stays in Available and does not start {planName}.
          </p>
        )}
        {(activationProblem || activationError) && (
          <p role="alert" className="mt-2 text-xs font-medium text-rose-600">
            {activationProblem || activationError}
          </p>
        )}
        {activationSuggestedPlan && (
          <div className="mt-2 rounded-xl border border-[#C7A566]/35 bg-[#C7A566]/10 p-3" role="status">
            <p className="text-[10px] font-bold uppercase tracking-[.14em] text-[#E7D3A1]">Next tier suggestion</p>
            <p className="mt-1 text-xs leading-5 text-[#DDE9E1]">
              {toMoney(activationTarget)} is above {planName}'s {toMoney(activationMaximum)} cap. {activationSuggestedPlan.name} accepts this amount.
            </p>
            <button
              type="button"
              onClick={() => switchActivationPlan(activationSuggestedPlan)}
              className="mt-2 inline-flex min-h-9 items-center rounded-lg bg-[#C7A566] px-3 text-[11px] font-semibold text-[#171208]"
            >
              Move to {activationSuggestedPlan.name}
            </button>
          </div>
        )}
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void activatePlan()}
            disabled={activating || Boolean(activationProblem)}
            className="inline-flex items-center justify-center rounded-xl bg-[#0b4537] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
          >
            {activating ? 'Activating…' : `Activate ${planName} now`}
          </button>
          <button
            type="button"
            onClick={() => { setDepositCredited(null); setActivationError('') }}
            className="rounded-xl border border-[#0b4537]/20 px-4 py-2.5 text-sm font-medium text-[#0b4537]"
          >
            Later
          </button>
        </div>
      </div>
    ) : null

  return (
    <main className="cinematic-page film-grain member-tab-page min-h-screen bg-[#06130F] text-[#eaf2ed]">
      {menuOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm lg:hidden"
          onClick={() => setMenuOpen(false)}
          aria-hidden="true"
        />
      )}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-72 flex-col overflow-y-auto border-r border-white/10 bg-[#0a211e] p-5 text-[#edf7f1] transition-transform lg:translate-x-0 ${
          menuOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="flex items-center justify-between">
          <Link href="/" className="font-semibold tracking-tight">
            Madallion <span className="text-[#b9f47f]">fund</span>
          </Link>
          <button type="button" className="lg:hidden" onClick={() => setMenuOpen(false)} aria-label="Close menu">
            ×
          </button>
        </div>
        <p className="mt-12 text-[10px] font-semibold uppercase tracking-[0.24em] text-[#6e9183]">Member workspace</p>
        <nav className="mt-4 flex-1 space-y-1" aria-label="Account navigation">
          {navigation.map((item) => {
            const active =
              item.href === '/dashboard'
                ? pathname === '/dashboard'
                : item.href === '/dashboard/investments'
                  ? pathname.startsWith('/dashboard/investments') || pathname.startsWith('/plans')
                  : pathname === item.href || pathname.startsWith(`${item.href}/`)
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMenuOpen(false)}
                aria-current={active ? 'page' : undefined}
                className={`flex items-center justify-between rounded-xl px-3 py-2.5 text-sm transition ${
                  active ? 'bg-white/10 text-white' : 'text-[#aac1b7] hover:bg-white/5 hover:text-white'
                }`}
              >
                {item.label}
                <ChevronRight size={15} />
              </Link>
            )
          })}
        </nav>
        <div className="mt-6 border-t border-white/10 pt-4">
          <button
            type="button"
            onClick={() => {
              setMenuOpen(false)
              clearXanoSession()
              router.replace('/login')
            }}
            className="flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-sm text-[#aac1b7] transition hover:bg-white/5 hover:text-white"
          >
            <LogOut size={16} aria-hidden="true" /> Log out
          </button>
        </div>
      </aside>

      <div className="lg:pl-72">
        <ActivityTicker variant="memberHeader" />
        {section === 'wallet' ? (
          <>
            <header className="relative overflow-hidden rounded-b-[2rem] bg-[radial-gradient(ellipse_at_top_right,_rgba(185,244,127,.16),_transparent_52%),linear-gradient(145deg,#0b4537_0%,#071a18_70%,#0a2b23_100%)] px-5 pb-6 pt-5 text-white shadow-[0_22px_44px_rgba(4,24,20,.24)] sm:mx-4 sm:mt-4 sm:rounded-[2rem] sm:px-8">
              <div className="wallet-aurora" aria-hidden="true" />
              <div className="relative z-10 mx-auto max-w-5xl">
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

                <div className="mt-5 rounded-3xl border border-white/10 bg-black/25 p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-xs uppercase tracking-[0.16em] text-[#8eaea0]">Available to withdraw</p>
                      <p className={`mt-2 text-4xl font-semibold tracking-tight ${depositCredited != null ? 'wallet-success-in' : ''}`}>{toMoney(walletBalance)}</p>
                    </div>
                    <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[.12em] text-[#b9f47f]">
                      USDT
                    </span>
                  </div>

                  {walletBalance === 0 && pendingDeposits.length === 0 && (
                    <p className="mt-3 text-sm leading-6 text-[#a8c7b8]">No balance yet. Deposit USDT to get started.</p>
                  )}

                  <div className="mt-4 border-t border-white/10 pt-3">
                    <div className="flex items-baseline justify-between gap-3">
                      <p className="text-[10px] font-semibold uppercase tracking-[.14em] text-[#8eaea0]">Total portfolio</p>
                      <p className="text-base font-semibold text-[#E7D3A1]">{toMoney(totalPortfolio)}</p>
                    </div>
                    <p className="mt-1 text-[10px] leading-4 text-[#6f8d80]">
                      Available + principal held + accrued interest. Only Available can be withdrawn.
                    </p>
                  </div>

                  <div className="mt-3 space-y-1.5 text-[11px] leading-5 text-[#a8c7b8]">
                    <p className="flex items-start gap-1.5">
                      <Lock size={11} className="mt-0.5 shrink-0 text-[#C7A566]" aria-hidden="true" />
                      <span>
                        <span className="font-semibold text-[#E7D3A1]">{toMoney(lockedPrincipal)}</span> principal held across{' '}
                        {activeInvestments.length} {activeInvestments.length === 1 ? 'plan' : 'plans'}
                        <span className="text-[#6f8d80]"> · </span>available when your plan finishes
                        {earliestMaturity ? ` (${shortDate(earliestMaturity)})` : ''}
                      </span>
                    </p>
                    <p>
                      <span className="font-semibold text-[#E7D3A1]">{toMoney(accruedEarnings)}</span> accrued and not yet paid
                      <span className="text-[#6f8d80]"> · </span>
                      {settlementLabel}
                      <span className="text-[#6f8d80]"> · </span>then withdrawable
                    </p>
                  </div>

                  <div className="mt-4 grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      aria-pressed={mode === 'deposit'}
                      onClick={() => switchMode('deposit')}
                      className={`inline-flex items-center justify-center gap-2 rounded-2xl px-4 py-3.5 text-sm font-semibold transition active:scale-[.98] ${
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
                      className={`inline-flex items-center justify-center gap-2 rounded-2xl px-4 py-3.5 text-sm font-semibold transition active:scale-[.98] ${
                        mode === 'withdraw' ? 'bg-[#b9f47f] text-[#071a18]' : 'border border-white/15 bg-white/5 text-[#dcebe4]'
                      }`}
                    >
                      <ArrowUpRight size={16} />
                      Withdraw
                    </button>
                  </div>
                </div>
              </div>
            </header>

            <div className="mx-auto max-w-5xl px-5 pb-8 sm:px-8">
              {(pendingDeposits.length > 0 || pendingWithdrawals.length > 0) && (
                <div className="wallet-panel-enter mt-4 rounded-2xl border border-[#e7d3a1]/40 bg-[#fbf5e8] p-4 text-[#0b4537]">
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-[10px] font-bold uppercase tracking-[.16em] text-[#a46b16]">Pending activity</p>
                    <span className="text-[10px] font-medium text-[#60716b]">Live status</span>
                  </div>
                  <div className="mt-3 space-y-2">
                    {pendingDeposits.map((order, index) => (
                      <div key={order.order_id} style={{ animationDelay: `${Math.min(index * 55, 220)}ms` }} className="wallet-row-in flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white/70 px-3 py-2 text-xs">
                        <div className="min-w-0">
                          <p className="font-semibold">
                            Deposit {order.amount != null ? `${order.amount.toLocaleString('en-US', { maximumFractionDigits: 2 })} ${order.asset}` : order.asset}
                          </p>
                          <p className="truncate text-[#60716b]">
                            {NETWORK_LABELS[order.network as CryptoNetwork] ?? order.network} · {order.order_id}
                          </p>
                        </div>
                        <span className="rounded-full bg-amber-100 px-2.5 py-1 text-[10px] font-semibold text-amber-800">{toTitleCase(order.status)}</span>
                      </div>
                    ))}
                    {pendingWithdrawals.map((row, index) => (
                      <div key={`withdrawal-${row.id ?? row.reference ?? index}`} style={{ animationDelay: `${Math.min(index * 55, 220)}ms` }} className="wallet-row-in flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white/70 px-3 py-2 text-xs">
                        <div className="min-w-0">
                          <p className="font-semibold">
                            Withdrawal {Math.abs(toNumeric(row.amount ?? row.total_amount ?? row.value)).toLocaleString('en-US', { maximumFractionDigits: 2 })} {String(row.currency ?? 'USDT')}
                          </p>
                          <p className="truncate text-[#60716b]">
                            {row.payout_network ?? row.network ?? 'Saved payout wallet'} · {String(row.reference ?? row.id ?? '')}
                          </p>
                        </div>
                        <span className="rounded-full bg-amber-100 px-2.5 py-1 text-[10px] font-semibold text-amber-800">{toTitleCase(String(row.status ?? 'pending'))}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              <div className="mt-4 grid grid-cols-3 gap-2 rounded-2xl border border-white/10 bg-white/[.035] p-3">
                <div>
                  <p className="text-[9px] font-bold uppercase tracking-[.12em] text-[#8fbfa8]">Total earned</p>
                  <p className="mt-1 text-sm font-semibold text-[#f0dfb0]">{toMoney(totalEarned)}</p>
                </div>
                <div>
                  <p className="text-[9px] font-bold uppercase tracking-[.12em] text-[#8fbfa8]">Referral earnings</p>
                  <p className="mt-1 text-sm font-semibold text-[#b9f47f]">{toMoney(referralAvailable)}</p>
                </div>
                <div>
                  <p className="text-[9px] font-bold uppercase tracking-[.12em] text-[#8fbfa8]">Referrals</p>
                  <p className="mt-1 text-sm font-semibold text-white">{toNumeric(referralCredits?.referrals ?? 0).toLocaleString('en-US')}</p>
                </div>
              </div>
              <div className="mt-4 lg:grid lg:grid-cols-[minmax(0,1.1fr)_minmax(0,.9fr)] lg:items-start lg:gap-4">
                <div className="space-y-4">
                  {mode === 'withdraw' && (
                    <PayoutDestinationCard onReady={handlePayoutReady} onDestination={handlePayoutDestination} onGuard={handlePayoutGuard} />
                  )}
              <div key={mode} className="wallet-panel-enter">
              {mode === 'deposit' ? (
                <section className="mt-4 rounded-3xl border border-white/10 bg-[#081c17]/80 p-5 text-[#EDF5F0] shadow-[0_24px_70px_rgba(0,0,0,.24)]">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-[10px] font-bold uppercase tracking-[.16em] text-[#C7A566]">Deposit</p>
                      <h2 className="mt-1 text-xl font-semibold text-white">Add funds</h2>
                      <p className="mt-1 text-xs leading-5 text-[#9EB0A8]">
                        Choose an asset, network, and amount. We will show the live order or the configured deposit address.
                      </p>
                    </div>
                    <span className="wallet-icon-float inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-white/10 text-[#b9f47f]">
                      <ArrowDownLeft size={18} />
                    </span>
                  </div>

                  {planContext && (
                    <p className="mt-4 rounded-xl border border-white/10 bg-white/[.04] px-3 py-2 text-[11px] leading-5 text-[#C8D8CF]">
                      Funding <Link href="/plans#catalogue" className="font-semibold text-[#E7D3A1] underline underline-offset-2">{planName}</Link>. After the deposit clears, activate it right here without leaving the wallet.
                    </p>
                  )}

                  {memberId ? (
                    <div className="mt-4">
                      <CryptoCheckout
                        userId={memberId}
                        asset={asset}
                        defaultNetwork="BEP20"
                        onAssetChange={setAsset}
                        onNetworkChange={setDepositNetwork}
                        onVerified={handleDepositVerified}
                        onCredited={() => { void refreshWallet() }}
                        planName={planName || undefined}
                        onOrderCreated={handleOrderCreated}
                        onPaidChange={setCheckoutPaid}
                        paidAction={activationCard}
                        initialAmount={mode === 'deposit' ? amountNum : undefined}
                      />
                      {activationCard && !checkoutPaid ? <div className="mt-4">{activationCard}</div> : null}
                      {depositCredited != null && !planContext && (
                        <div className="wallet-success-in wallet-success-glow mt-4 rounded-2xl border border-[#C7A566]/30 bg-[#0B2B23] p-4 text-white">
                          <p className="text-sm font-semibold">Deposit credited.</p>
                          <p className="mt-1 text-xs leading-5 text-[#9EB0A8]">
                            <Link href="/plans" className="font-semibold underline underline-offset-2">Choose a plan</Link> to start earning with this balance.
                          </p>
                        </div>
                      )}
                    </div>
                  ) : (
                    <p className="mt-4 rounded-xl border border-white/10 bg-white/5 p-4 text-sm text-[#a8c7b8]">
                      Sign in to load your deposit address.
                    </p>
                  )}
                </section>
              ) : (
                <section className="mt-4 rounded-3xl border border-white/10 bg-[#081c17]/80 p-5 text-[#EDF5F0] shadow-[0_24px_70px_rgba(0,0,0,.24)]">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-[10px] font-bold uppercase tracking-[.16em] text-[#C7A566]">Withdraw</p>
                      <h2 className="mt-1 text-xl font-semibold text-white">Cash out</h2>
                      <p className="mt-1 text-xs leading-5 text-[#9EB0A8]">Request a payout to your saved crypto wallet.</p>
                    </div>
                    <span className="wallet-icon-float inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-white/10 text-[#b9f47f]">
                      <ArrowUpRight size={18} />
                    </span>
                  </div>

                  <div className="mt-4 rounded-xl border border-white/10 bg-white/[.04] px-3 py-2 text-[11px] leading-5 text-[#C8D8CF]">
                    <p>
                      {payoutDestination
                        ? `Payout wallet: ${payoutDestination.asset} on ${NETWORK_LABELS[payoutDestination.network]} · ${payoutDestination.address_masked ?? 'saved'}`
                        : 'Save a crypto payout wallet above before withdrawing.'}
                    </p>
                    <p className="mt-1">
                      {isEarly && lockUntil != null
                        ? `Early withdrawal: ${formatFeePct(schedule ? withdrawalFeeBps(firstWithdrawal, schedule, true) : 0)} fee and ${formatStable(effectiveWithdrawalMin, displayAsset)} minimum until ${new Date(lockUntil).toLocaleDateString('en-US', { dateStyle: 'medium' })}.`
                        : `Withdrawals settle to your saved USDT wallet. First Polygon withdrawal is fee-free. Rail minimums: Polygon ${WITHDRAWAL_RAIL_MINIMUMS.POLYGON} USDT · BEP20 ${WITHDRAWAL_RAIL_MINIMUMS.BEP20} USDT · TRC20 ${WITHDRAWAL_RAIL_MINIMUMS.TRC20} USDT.`}
                    </p>
                    {payoutGuard && !payoutGuard.allowed && <p className="mt-1 font-medium text-amber-200">{payoutGuard.message}</p>}
                  </div>

                  <div className="mt-4 rounded-2xl border border-white/10 bg-white/5 p-4">
                    <p className="text-xs text-[#8eaea0]">Enter amount ({displayAsset})</p>
                    <div className="mt-2 flex items-baseline gap-2">
                      <span className="text-2xl font-semibold text-[#b9f47f]">{displayAsset}</span>
                      <input
                        type="number"
                        inputMode="decimal"
                        min={effectiveWithdrawalMin}
                        max={walletBalance}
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
                    {amountError && <p id="amount-error" role="alert" className="mt-2 text-xs font-medium text-rose-300">{amountError}</p>}
                    <p className="mt-3 text-xs text-[#8eaea0]">Available: {formatStable(walletBalance, displayAsset)}</p>
                    {amountNum > 0 && (
                      <p className="mt-1 text-xs text-[#8eaea0]">
                        {isEarly ? 'Early withdrawal' : firstWithdrawal ? 'First withdrawal' : 'On-demand withdrawal'} · {formatFeePct(schedule ? withdrawalFeeBps(firstWithdrawal, schedule, isEarly) : 0)} fee · Minimum {formatStable(effectiveWithdrawalMin, displayAsset)} · You receive {formatStable(withdrawalQuote?.net ?? 0, displayAsset)}
                      </p>
                    )}
                  </div>

                  <div className="mt-3 flex flex-wrap gap-2">
                    {WITHDRAWAL_PRESETS.filter((preset) => preset >= effectiveWithdrawalMin && preset <= walletBalance).map((preset) => (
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
                    disabled={amountNum <= 0 || Boolean(amountError) || submitting || !payoutReady || !schedule || Boolean(payoutGuard && !payoutGuard.allowed)}
                    className="soft-3d-button mt-4 w-full rounded-2xl py-4 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-45"
                    onClick={() => void submitWithdrawal()}
                  >
                    {submitting ? <Loader2 size={16} className="wallet-spinner" /> : <ArrowUpRight size={16} />}
                    {submitting ? 'Submitting…' : 'Withdraw'}
                  </button>

                  {actionMessage && (
                    <div role="status" className="wallet-success-in mt-4 flex items-start gap-2 rounded-xl border border-emerald-400/30 bg-emerald-400/10 p-4 text-sm text-emerald-100">
                      <CheckCircle2 size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
                      <span>{actionMessage}</span>
                    </div>
                  )}

                  {error && (
                    <div role="alert" className="mt-4 rounded-xl border border-rose-400/30 bg-rose-500/10 p-4 text-sm text-rose-100">
                      {error}
                    </div>
                  )}
                </section>
              )}

              {mode === 'withdraw' && (
                <section className="mt-3 rounded-3xl border border-white/10 bg-[#081c17]/70 p-4 text-[#EDF5F0] shadow-[0_18px_50px_rgba(0,0,0,.2)]">
                  <ul className="flex flex-col gap-2 text-xs text-[#9EB0A8]">
                    <li className="flex items-center gap-2">
                      <Clock3 size={14} className="text-[#C7A566]" />
                      Processing follows account settlement windows
                    </li>
                    <li className="flex items-center gap-2">
                      <ArrowUpRight size={14} className="text-[#C7A566]" />
                      Amounts subject to available balance and programme limits
                    </li>
                    <li className="flex items-start gap-2">
                      <Lock size={14} className="mt-0.5 shrink-0 text-[#C7A566]" />
                      Accrued interest joins Available on your plan cadence. Locked principal cannot be withdrawn here.
                    </li>
                  </ul>
                </section>
              )}
              </div>

                </div>

                  <div className="space-y-4">
                  <DepositCertificateCard deposit={latestDeposit} memberName={memberName} />
                  <WithdrawalCertificateCard
                    withdrawal={latestWithdrawal}
                    memberName={memberName}
                    onPreview={latestWithdrawal ? () => setWithdrawalShare(latestWithdrawal) : undefined}
                  />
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

                  <button
                    type="button"
                    onClick={() => setLedgerOpen(true)}
                    className="flex w-full items-center justify-between gap-3 rounded-3xl border border-white/10 bg-white/[.035] px-4 py-3.5 text-left transition hover:bg-white/[.06]"
                  >
                    <span>
                      <span className="block text-[10px] font-bold uppercase tracking-[.16em] text-[#C7A566]">Account breakdown</span>
                      <span className="mt-0.5 block text-sm font-semibold text-white">Principal held · Accrued · Available</span>
                    </span>
                    <ChevronRight size={16} className="shrink-0 text-[#94A69D]" aria-hidden="true" />
                  </button>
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
                <div role="alert" className="mt-5 rounded-xl border border-rose-400/30 bg-rose-500/10 p-4 text-sm text-rose-100">
                  <p>{error}</p>
                </div>
              )}
              {loading && <p className="mt-6 text-sm text-[#708079]">Loading {section}…</p>}
              {!loading && section === 'investments' && (
                <div className="mt-6 space-y-6">
                  <PortfolioSummary investments={investments} />
                  {investments.length > 0 && <MemberPortfolioChart investments={investments} />}
                  <MaturityNudges investments={investments} />
                  {investments.length === 0 ? (
                    <div className="rounded-3xl border border-dashed border-[#dfe8e2] bg-white p-7 lg:border-white/10 lg:bg-transparent">
                      <Layers size={20} className="mb-2 block text-[#a9b7b0] lg:text-[#63897b]" />
                      <p className="font-medium text-[#0b4537] lg:text-white">No investments yet</p>
                      <p className="mt-2 text-sm text-[#708079]">
                        Your investments will appear here after you subscribe to a plan.
                        {error ? ' (Account is still syncing — try again shortly.)' : ''}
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
                          <SettlementCalendar investment={investment} onSettled={refreshWallet} />
                          <TierLadderCard investment={investment} />
                          <details className="group rounded-2xl border border-white/10 bg-white/[.03]">
                            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-sm font-semibold text-[#F3F6F2] [&::-webkit-details-marker]:hidden">
                              <span className="inline-flex items-center gap-2">
                                <Settings2 size={15} className="text-[#C7A566]" aria-hidden="true" />
                                Manage position
                                <span className="text-[11px] font-normal text-[#8eaea0]">Top-up, early exit, rollover, certificate</span>
                              </span>
                              <ChevronDown size={16} className="shrink-0 text-[#8eaea0] transition group-open:rotate-180" aria-hidden="true" />
                            </summary>
                            <div className="space-y-3 border-t border-white/10 p-3 sm:p-4">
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
                            <EarlyExitCard
                              investment={investment}
                              plan={catalogue?.plans.find(
                                (item) =>
                                  String(item.id) === String(investment.plan_id) ||
                                  item.name === investment.plan_name,
                              )}
                              onExited={(result) =>
                                setRows((current) =>
                                  current.map((row) => {
                                    if (String(row.id) !== String(investment.id)) return row
                                    if (result.status === 'full_exit') return { ...row, status: 'cancelled', principal: 0 }
                                    return {
                                      ...row,
                                      principal:
                                        result.remaining_principal == null
                                          ? row.principal
                                          : fromMinorUnits(result.remaining_principal),
                                    }
                                  }),
                                )
                              }
                            />
                            <InvestmentTopUpCard
                              investment={investment}
                              onUpdated={(principal) =>
                                setRows((current) =>
                                  current.map((row) =>
                                    row.id != null && row.id === investment.id ? { ...row, principal } : row,
                                  ),
                                )
                              }
                              onCompounded={(principal, accrued) =>
                                setRows((current) =>
                                  current.map((row) =>
                                    row.id != null && row.id === investment.id
                                      ? { ...row, principal, accrued_total: accrued, net_accrued_total: accrued }
                                      : row,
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
                              <InvestmentCertificateCard investment={investment} memberName={memberName} onPreview={() => setInvestmentShare(investment)} />
                            </div>
                          </details>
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

      {withdrawalConfirmOpen && (
        <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/65 p-4 backdrop-blur-sm sm:items-center" role="dialog" aria-modal="true" aria-labelledby="withdraw-confirm-title" onClick={() => setWithdrawalConfirmOpen(false)}>
          <div className="wallet-dialog-in w-full max-w-md rounded-3xl border border-[#C7A566]/25 bg-[#0B2420] p-5 text-[#EDF5F0] shadow-2xl" onClick={(event) => event.stopPropagation()}>
            <p className="text-[10px] font-bold uppercase tracking-[.16em] text-[#C7A566]">Final check</p>
            <h2 id="withdraw-confirm-title" className="mt-1 text-xl font-semibold text-white">Confirm network and fee</h2>
            <p className="mt-1 text-xs leading-5 text-[#9EB0A8]">
              Check the destination network before you submit. On-chain transfers cannot be reversed.
            </p>
            <dl className="mt-4 space-y-2 rounded-2xl border border-white/10 bg-black/20 p-4 text-sm">
              <div className="flex justify-between gap-3"><dt className="text-[#9EB0A8]">Amount</dt><dd className="font-semibold text-white">{formatStable(amountNum, displayAsset)}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-[#9EB0A8]">Network</dt><dd className="text-right font-semibold text-white">{payoutDestination ? NETWORK_LABELS[payoutDestination.network] : '—'}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-[#9EB0A8]">Destination</dt><dd className="max-w-[60%] break-all text-right font-mono text-xs font-semibold text-white">{payoutDestination?.address_masked ?? '—'}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-[#9EB0A8]">Fee</dt><dd className="font-semibold text-white">{formatFeePct(schedule ? withdrawalFeeBps(firstWithdrawal, schedule, isEarly) : 0)}</dd></div>
              <div className="flex justify-between gap-3 border-t border-white/10 pt-2"><dt className="font-semibold text-white">You receive</dt><dd className="font-semibold text-[#b9f47f]">{formatStable(withdrawalQuote?.net ?? 0, displayAsset)}</dd></div>
            </dl>
            <p className="mt-3 text-[11px] leading-5 text-[#9EB0A8]">
              {isEarly && lockUntil != null
                ? `An early withdrawal fee of ${formatFeePct(schedule ? withdrawalFeeBps(firstWithdrawal, schedule, true) : 0)} applies because your lock period ends ${new Date(lockUntil).toLocaleDateString('en-US', { dateStyle: 'medium' })}.`
                : 'Newly deposited funds become withdrawable 24 hours after they are credited. First withdrawals are free on Polygon only.'}
            </p>
            <label className="mt-4 flex items-start gap-2 rounded-xl border border-amber-400/25 bg-amber-400/10 p-3 text-xs leading-5 text-amber-100">
              <input type="checkbox" checked={withdrawalConfirmed} onChange={(event) => setWithdrawalConfirmed(event.target.checked)} className="mt-0.5 size-4 shrink-0 accent-[#C7A566]" />
              I checked the network, address, and fee. I understand this withdrawal cannot be reversed after broadcast.
            </label>
            <div className="mt-4 flex gap-2">
              <button type="button" onClick={() => setWithdrawalConfirmOpen(false)} className="flex-1 rounded-xl border border-white/15 bg-white/5 py-3 text-sm font-semibold text-[#DCEBE4]">
                Cancel
              </button>
              <button
                type="button"
                disabled={!withdrawalConfirmed || submitting}
                onClick={() => {
                  setWithdrawalConfirmOpen(false)
                  void submitWithdrawal(true)
                }}
                className="flex-1 rounded-xl bg-[#C7A566] py-3 text-sm font-semibold text-[#171208] disabled:cursor-not-allowed disabled:opacity-45"
              >
                {submitting ? <span className="inline-flex items-center gap-2"><Loader2 size={15} className="wallet-spinner" />Submitting…</span> : 'Confirm withdrawal'}
              </button>
            </div>
          </div>
        </div>
      )}

      {ledgerOpen && (
        <div
          className="fixed inset-0 z-[60] flex items-end justify-center bg-black/60 p-4 backdrop-blur-sm sm:items-center"
          role="dialog"
          aria-modal="true"
          aria-labelledby="ledger-sheet-title"
          onClick={() => setLedgerOpen(false)}
        >
          <div
            className="wallet-dialog-in w-full max-w-md rounded-3xl border border-white/10 bg-[#0a211e] p-5 text-[#eaf2ed] shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[.16em] text-[#C7A566]">Account breakdown</p>
                <h2 id="ledger-sheet-title" className="mt-1 text-lg font-semibold text-white">Where your money sits</h2>
              </div>
              <button type="button" onClick={() => setLedgerOpen(false)} className="rounded-lg p-2 text-[#94A69D] hover:bg-white/5" aria-label="Close account breakdown">×</button>
            </div>
            <div className="mt-4 space-y-2">
              <LedgerViewRow
                tone="total"
                label="Total portfolio"
                detail="Available + principal held + accrued · not all withdrawable"
                value={toMoney(totalPortfolio)}
              />
              <LedgerViewRow
                tone="locked"
                label="Principal held"
                detail={`Locked · available when your plan finishes${earliestMaturity ? ` (${shortDate(earliestMaturity)})` : ''}`}
                value={toMoney(lockedPrincipal)}
              />
              <LedgerViewRow
                tone="accrued"
                label="Accrued interest"
                detail={`${settlementLabel} · paid into Available, then withdrawable`}
                value={toMoney(accruedEarnings)}
              />
              <LedgerViewRow
                tone="available"
                label="Available"
                detail="Ready to withdraw, subject to the programme minimum"
                value={toMoney(walletBalance)}
              />
            </div>
            <p className="mt-3 text-[10px] leading-4 text-[#829088]">
              Principal held is locked and cannot be withdrawn directly. It returns to Available when the plan finishes, or through an eligible early exit.
              Accrued interest is paid into Available on the plan cadence; only Available can be withdrawn.
            </p>
          </div>
        </div>
      )}

      <InviteEarnPopup />
      <MemberTabBar />
      {section === 'wallet' && <SettledWithdrawalPrompt transactions={walletTransactions} memberName={memberName} />}
      {section === 'investments' && <MaturitySharePrompt investments={investments} memberName={memberName} />}
      {section !== 'investments' && (
        <ReferralPayoutPrompt transactions={section === 'wallet' ? walletTransactions : rows} />
      )}
      <InvestmentShareDialog investment={investmentShare} memberName={memberName} onClose={() => setInvestmentShare(null)} />
      <WithdrawalShareDialog
        withdrawal={withdrawalShare}
        memberName={memberName}
        onClose={() => setWithdrawalShare(null)}
      />
    </main>
  )
}

function LedgerViewRow({
  label,
  detail,
  value,
  tone = 'available',
}: {
  label: string
  detail: string
  value: string
  tone?: 'available' | 'locked' | 'accrued' | 'total'
}) {
  const valueTone =
    tone === 'available'
      ? 'text-[#b9f47f]'
      : tone === 'total'
        ? 'text-white'
        : 'text-[#E7D3A1]'
  return (
    <div className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/[.03] px-3 py-2.5">
      <div className="min-w-0">
        <p className="flex items-center gap-1.5 text-xs font-semibold text-white">
          {tone === 'locked' && <Lock size={11} className="shrink-0 text-[#C7A566]" aria-hidden="true" />}
          {label}
        </p>
        <p className="mt-0.5 text-[10px] leading-4 text-[#94A69D]">{detail}</p>
      </div>
      <p className={`shrink-0 text-xs font-semibold ${valueTone}`}>{value}</p>
    </div>
  )
}

function transactionLabel(row: Row): string {
  const raw = String(row.description ?? row.narration ?? row.reference ?? row.type ?? 'Account transaction')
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
              {timestamp ? new Date(timestamp).toLocaleString('en-US') : 'Date unavailable'} · {String(row.status ?? 'recorded')}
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

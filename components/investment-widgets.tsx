'use client'

import Link from 'next/link'
import useSWR, { useSWRConfig } from 'swr'
import { useEffect, useMemo, useRef, useState } from 'react'
import { AlertTriangle, CalendarPlus, Check, Lock, PlusCircle, RotateCw } from 'lucide-react'
import { getXanoSession } from '@/lib/xano-auth'
import { clearPendingPlan, getPendingPlan, planDepositHref, rememberPendingPlan, type PendingPlan } from '@/lib/plan-links'
import { memberSafeError, qualifyReferral } from '@/lib/member-routes'
import { boostInvestmentLock, getAutoRollover, migrateInvestmentTier, setAutoRollover, topUpInvestment } from '@/lib/investment-controls-api'
import { settleInterestCycle } from '@/lib/investment-settlement-api'
import { planTheme, planThemeStyle } from '@/lib/plan-theme'
import { AUTO_ROLLOVER_DEFAULT_TERMS, LOCK_BOOST_EXTENSION_OPTIONS, cadenceLabel, currentSettlementCycle, growthModeRateBps, lockBoostRateBps, nextSettlementAt, payoutSummary, planPayoutMode, settlementIntervalDays, type SettlementCycle } from '@/lib/payout-cadence'
import { investmentCurrentValue, investmentProjectedValue, nextPlanForValue, nextPlanForAmount, nextRateTier, planFitsAmount, planMaximum, planMinimum, tierCapBoundary } from '@/lib/plan-tiers'
import { MIN_DEPOSIT_USDT } from '@/lib/program-limits'
import { antiThrottleSwrConfig } from '@/lib/swr'
import { isReferralSwrKey, referralPayoutFrom } from '@/lib/referral-sync'
import { AnimatedNumber } from '@/components/animated-number'
import { InvestmentShareDialog } from '@/components/investment-share-dialog'
import {
  createInvestment,
  getMyCashflow,
  getMyInvestments,
  getMyWallet,
  getPlans,
  planDailyRate,
  PLANS_KEY,
  unwrapList,
  type Investment,
  type Plan,
} from '@/lib/investment-api'

const money = (n: unknown) => `${Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 0 })} USDT`
const moneyExact = (n: unknown) => `${Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USDT`
const date = (v: any) => (v ? new Date(Number(v) < 1e12 ? Number(v) * 1000 : v).toLocaleDateString('en-US') : '—')
const toMs = (value: unknown, fallback: number) => {
  const numeric = Number(value)
  if (Number.isFinite(numeric) && numeric > 0) return numeric < 1e12 ? numeric * 1000 : numeric
  if (typeof value === 'string' && value.trim()) {
    const parsed = Date.parse(value)
    if (Number.isFinite(parsed)) return parsed
  }
  return fallback
}

const dayCountLabel = (days: number) => `${days} ${days === 1 ? 'day' : 'days'}`

function shareInvestmentFrom(result: unknown, plan: Plan, amount: number): Investment {
  const payload = result as Record<string, any> | null | undefined
  const body = payload?.investment ?? payload?.data?.investment ?? payload?.data ?? payload
  const row = body && typeof body === 'object' ? body : {}
  return {
    ...row,
    id: row.id ?? row.investment_id ?? row.investmentId,
    plan: row.plan && typeof row.plan === 'object' ? row.plan : plan,
    plan_id: Number(row.plan_id ?? plan.id) || undefined,
    plan_name: String(row.plan_name ?? plan.name),
    principal: amount,
    daily_rate_bps: Number(row.daily_rate_bps ?? plan.daily_rate_bps ?? 0) || undefined,
    currency: String(row.currency ?? plan.currency ?? ''),
    created_at: row.created_at ?? Date.now(),
  }
}

export function LiveMoneyCounters() {
  const { data: wallet } = useSWR('my-wallet', getMyWallet)
  const { data: cashflow } = useSWR('my-cashflow', getMyCashflow)
  const rows = unwrapList(cashflow)
  const deposits = rows
    .filter((r: any) => String(r.type ?? r.kind ?? '').toLowerCase().includes('deposit'))
    .reduce((s: number, r: any) => s + Number(r.amount ?? r.value ?? 0), 0)
  const withdrawals = rows
    .filter((r: any) => String(r.type ?? r.kind ?? '').toLowerCase().includes('withdraw'))
    .reduce((s: number, r: any) => s + Number(r.amount ?? r.value ?? 0), 0)
  const balance = (wallet as any)?.balance ?? (wallet as any)?.available_balance ?? 0
  return (
    <div className="grid gap-4 sm:grid-cols-3">
      <Counter label="Available balance" value={money(balance)} tone="lime" />
      <Counter label="Total deposits" value={money((wallet as any)?.total_deposits ?? deposits)} />
      <Counter label="Total withdrawals" value={money((wallet as any)?.total_withdrawals ?? withdrawals)} />
    </div>
  )
}

function Counter({ label, value, tone = 'default' }: { label: string; value: string; tone?: string }) {
  return (
    <div
      className={`rounded-2xl border p-4 ${
        tone === 'lime' ? 'border-[#b9f47f]/30 bg-[#b9f47f]/10' : 'border-white/10 bg-[#0b2420]'
      }`}
    >
      <p className="text-xs uppercase tracking-[.16em] text-[#8eaea0]">{label}</p>
      <p className="mt-3 text-2xl font-semibold text-white">{value}</p>
    </div>
  )
}

/** Dashboard maturity tracker — shows progress bars when the member has investments. */
export function MemberMaturityPreview({ walletBalance = 0 }: { walletBalance?: number }) {
  const { mutate: mutateGlobal } = useSWRConfig()
  const [session, setSession] = useState<{ authenticated: boolean; cacheKey: string } | null>(null)
  const [pendingPlan, setPendingPlan] = useState<PendingPlan | null>(null)
  const [activating, setActivating] = useState(false)
  const [activationError, setActivationError] = useState('')
  const [activationMessage, setActivationMessage] = useState('')
  const [rolloverOnActivation, setRolloverOnActivation] = useState(false)
  const [autoRetry, setAutoRetry] = useState(0)
  const [shareInvestment, setShareInvestment] = useState<Investment | null>(null)
  useEffect(() => {
    const current = getXanoSession()
    setSession(
      current?.authenticated
        ? { authenticated: true, cacheKey: `member-investments-${current.user_id || 'me'}` }
        : { authenticated: false, cacheKey: '' },
    )
    setPendingPlan(current?.authenticated ? getPendingPlan() : null)
  }, [])
  const { data: investments, error, isLoading, mutate, isValidating } = useSWR<Investment[]>(
    session?.authenticated ? session.cacheKey : null,
    getMyInvestments,
    { ...antiThrottleSwrConfig, revalidateOnFocus: false },
  )
  const { data: catalogue } = useSWR(pendingPlan ? PLANS_KEY : null, getPlans, { ...antiThrottleSwrConfig, revalidateOnFocus: false })

  const active = (investments ?? []).filter((inv) => {
    const status = String(inv.status ?? 'active').toLowerCase()
    return status !== 'cancelled' && status !== 'closed' && status !== 'refunded'
  })
  const dueSoon = active.filter((investment) => {
    const maturity = investment.ends_at ?? investment.maturity_at ?? investment.matures_at ?? investment.maturity_date ?? investment.end_date
    if (maturity == null) return false
    const remaining = toMs(maturity, 0) - Date.now()
    return remaining > 0 && remaining <= 14 * 86_400_000
  }).length
  const rateLimited = /(?:^|\D)429(?:\D|$)/.test(error instanceof Error ? error.message : '')
  const pendingConfig = pendingPlan
    ? catalogue?.plans.find((plan) => Number(plan.id) === pendingPlan.plan_id)
    : undefined
  const pendingMinimum = planMinimum(pendingConfig)
  const pendingMaximum = planMaximum(pendingConfig)
  const pendingTarget = pendingPlan ? Math.max(pendingPlan.principal, pendingMinimum) : 0
  const pendingSuggestedPlan =
    pendingPlan && pendingMaximum > 0 && pendingTarget > pendingMaximum && catalogue?.plans?.length
      ? nextPlanForAmount(catalogue.plans, pendingTarget, pendingConfig ?? pendingPlan)
      : null
  const canActivate = Boolean(pendingConfig) && !pendingSuggestedPlan && pendingTarget > 0 && walletBalance >= pendingTarget
  const pendingDepositProgress =
    pendingTarget > 0
      ? Math.min(100, Math.max(0, Math.round((walletBalance / pendingTarget) * 100)))
      : 0
  const pendingRemaining = Math.max(0, pendingTarget - walletBalance)

  // Seed the choice when the pending plan changes; the member's clicks own the state afterward.
  useEffect(() => {
    setRolloverOnActivation(pendingPlan?.rollover_enabled ?? false)
  }, [pendingPlan?.plan_id])

  useEffect(() => {
    if (!pendingPlan || !catalogue?.plans.length) return
    const config = catalogue.plans.find((plan) => Number(plan.id) === pendingPlan.plan_id)
    if (!config) return
    const minimum = planMinimum(config)
    const maximum = planMaximum(config)
    const target = maximum > 0
      ? Math.min(Math.max(pendingPlan.principal, minimum || 0), maximum)
      : Math.max(pendingPlan.principal, minimum || 0)
    if (target > 0 && target !== pendingPlan.principal) {
      setPendingPlan({ ...pendingPlan, principal: target })
      rememberPendingPlan(config, target, {
        rollover_enabled: pendingPlan.rollover_enabled,
        rollover_mode: pendingPlan.rollover_mode,
      })
    }
  }, [catalogue, pendingPlan])

  useEffect(() => {
    if (!rateLimited || autoRetry >= 3) return
    const timer = window.setTimeout(() => {
      setAutoRetry((count) => count + 1)
      void mutate()
    }, 70_000)
    return () => window.clearTimeout(timer)
  }, [rateLimited, autoRetry, mutate])

  useEffect(() => {
    if (!rateLimited) setAutoRetry(0)
  }, [rateLimited])

  async function activatePlan() {
    if (!pendingPlan || activating) return
    if (!pendingConfig) {
      setActivationError('Plan details are still loading. Try again in a moment.')
      return
    }
    if (pendingSuggestedPlan) {
      setActivationError(`This amount is above ${pendingPlan.plan_name}. Move to ${pendingSuggestedPlan.name} to activate.`)
      return
    }
    const target = Math.max(pendingPlan.principal, planMinimum(pendingConfig))
    if (target <= 0) {
      setActivationError('Enter a principal amount to activate this plan.')
      return
    }
    if (walletBalance < target) {
      setActivationError(`Your available balance is ${money(walletBalance)}. Add ${money(target - walletBalance)} to activate ${pendingPlan.plan_name}.`)
      return
    }
    setActivating(true)
    setActivationError('')
    setActivationMessage('')
    try {
      const principalMinor = Math.round(target * 100)
      const result = await createInvestment({
        plan_id: pendingPlan.plan_id,
        principal: principalMinor,
        ...(pendingPlan.currency ? { currency: pendingPlan.currency } : {}),
        rollover_enabled: rolloverOnActivation,
        ...(rolloverOnActivation ? { rollover_mode: pendingPlan.rollover_mode ?? 'both', rollover_terms: 'one_term' } : {}),
      })
      if (!result) throw new Error('Unable to activate this investment right now. Please verify your balance and try again.')
      clearPendingPlan()
      const referred = await qualifyReferral({ plan_id: pendingPlan.plan_id, amount_invested: principalMinor }).catch(() => null)
      if (referralPayoutFrom(result) || referred) await mutateGlobal(isReferralSwrKey)
      const plan = catalogue?.plans.find((item) => Number(item.id) === pendingPlan.plan_id) ?? {
        id: pendingPlan.plan_id,
        name: pendingPlan.plan_name,
        duration_days: 0,
      }
      setShareInvestment(shareInvestmentFrom(result, plan, target))
      setPendingPlan(null)
      await mutate()
      setActivationMessage(`${pendingPlan.plan_name} is active. Maturity progress is now tracking.`)
    } catch (cause) {
      setActivationError(memberSafeError(cause, 'Unable to activate this plan. Please try again.'))
    } finally {
      setActivating(false)
    }
  }

  function moveToSuggestedPlan(next: Plan) {
    const maximum = planMaximum(next)
    const target = maximum > 0 ? Math.min(pendingTarget, maximum) : pendingTarget
    if (target <= 0) return
    rememberPendingPlan(next, target, {
      rollover_enabled: rolloverOnActivation,
      ...(rolloverOnActivation ? { rollover_mode: pendingPlan?.rollover_mode ?? 'both' } : {}),
    })
    setPendingPlan(getPendingPlan())
    setActivationError('')
    setActivationMessage(`${money(target)} fits ${next.name}. Review and activate when ready.`)
  }

  return (
    <section
      className="mt-5 rounded-3xl border border-[#dfe8e2] soft-3d p-5 sm:p-6"
      aria-labelledby="maturity-preview-title"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#65a85c]">Investment tracking</p>
          <h2 id="maturity-preview-title" className="mt-1 text-lg font-semibold text-[#0b4537]">
            Progress to maturity
          </h2>
        </div>
        <Link href="/dashboard/investments" className="text-sm font-semibold text-[#0b4537]">
          View all
        </Link>
      </div>

      {session?.authenticated && !isLoading && !error && dueSoon > 0 && (
        <div className="mt-4 flex flex-col gap-3 rounded-2xl border border-[#d7e8c9] bg-[#f1f9ea] px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs leading-5 text-[#315b3d]">
            <span className="font-semibold">{dueSoon} {dueSoon === 1 ? 'investment matures' : 'investments mature'} within 14 days.</span>{' '}
            Decide whether to reinvest or receive the payout.
          </p>
          <div className="flex shrink-0 gap-2">
            <Link href="/plans" className="rounded-lg bg-[#0b4537] px-3 py-1.5 text-[11px] font-semibold text-white">Reinvest</Link>
            <Link href="/dashboard/notifications" className="rounded-lg border border-[#c9dfb8] bg-white px-3 py-1.5 text-[11px] font-semibold text-[#315b3d]">Reminders</Link>
          </div>
        </div>
      )}

      {session === null || isLoading ? (
        <div className="mt-5 rounded-2xl border border-[#e7eee8] bg-[#f7faf6] px-4 py-5 text-sm text-[#708079]" role="status">
          Loading investment progress…
        </div>
      ) : !session.authenticated ? (
        <p className="mt-5 text-sm text-[#708079]">Sign in to view your investment progress.</p>
      ) : error ? (
        <div role="alert" className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-4 text-sm text-rose-800">
          <p className="max-w-md">{rateLimited ? (autoRetry < 3 ? 'The ledger is busy. Retrying automatically…' : 'The ledger is receiving too many requests. Wait a moment, then retry.') : 'Investment progress is temporarily unavailable. Your progress has not been changed.'}</p>
          <button
            type="button"
            onClick={() => {
              setAutoRetry(0)
              void mutate()
            }}
            disabled={isValidating}
            className="rounded-xl bg-rose-600 px-4 py-2 font-semibold text-white transition hover:bg-rose-700 disabled:cursor-wait disabled:opacity-60"
          >
            {isValidating ? 'Retrying…' : 'Retry now'}
          </button>
        </div>
      ) : active.length ? (
        <div className="mt-5 grid gap-4">
          {active.slice(0, 3).map((investment, index) => (
            <div key={investment.id ?? index} className="space-y-3">
              <MaturityTracker investment={investment} />
              <TierMigrationNotice investment={investment} onMigrated={() => void mutate()} />
            </div>
          ))}
        </div>
      ) : pendingPlan ? (
        <div className="mt-5 rounded-2xl border border-[#d7e8c9] bg-[#f1f9ea] px-4 py-5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#2f7a4a]">Plan selected</p>
              <h3 className="mt-1 truncate text-base font-semibold text-[#0b4537]">{pendingPlan.plan_name}</h3>
            </div>
            <div className="shrink-0 text-right">
              <p className="text-2xl font-semibold leading-none text-[#0b4537]">{pendingDepositProgress}%</p>
              <p className="mt-1 text-[9px] font-bold uppercase tracking-[.14em] text-[#2f7a4a]">{canActivate ? 'ready' : 'funding'}</p>
            </div>
          </div>
          <div className="mt-4">
            <div
              className="h-3 overflow-hidden rounded-full bg-[#dbe8d2]"
              role="progressbar"
              aria-valuenow={pendingDepositProgress}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={`${pendingPlan.plan_name} deposit progress`}
            >
              <div
                className="h-full rounded-full bg-[#2f7a4a] transition-all duration-700"
                style={{ width: `${pendingDepositProgress}%` }}
              />
            </div>
            <div className="mt-1.5 flex items-center justify-between text-[10px] text-[#60716b]">
              <span>{money(walletBalance)} available</span>
              <span>{money(pendingTarget)} target</span>
            </div>
          </div>
          <p className="mt-4 text-sm leading-6 text-[#315b3d]">
            {pendingSuggestedPlan
              ? `${money(pendingTarget)} is above ${pendingPlan.plan_name}'s ${money(pendingMaximum)} cap. Move to ${pendingSuggestedPlan.name}, which accepts this amount.`
              : canActivate
                ? `Your wallet has the ${money(pendingTarget)} needed. Activate the plan to start the maturity clock.`
                : `You have ${money(walletBalance)} available. ${money(pendingTarget)} is needed to activate${pendingMinimum > 0 ? ` (minimum ${money(pendingMinimum)})` : ''}. Add ${money(pendingRemaining)}. Maturity tracking starts after activation.`}
          </p>
          {pendingSuggestedPlan && (
            <div className="mt-3 rounded-xl border border-[#C7A566]/40 bg-[#C7A566]/10 p-3" role="status">
              <p className="text-[10px] font-bold uppercase tracking-[.14em] text-[#2f7a4a]">Next tier suggestion</p>
              <p className="mt-1 text-xs leading-5 text-[#315b3d]">
                {pendingSuggestedPlan.name} accepts {money(pendingTarget)}. Switch now to keep the full amount in one position.
              </p>
              <button
                type="button"
                onClick={() => moveToSuggestedPlan(pendingSuggestedPlan)}
                className="mt-2 inline-flex min-h-9 items-center rounded-lg bg-[#0b4537] px-3 text-[11px] font-semibold text-white"
              >
                Move to {pendingSuggestedPlan.name}
              </button>
            </div>
          )}
          <div className="mt-4 grid grid-cols-2 gap-2" role="group" aria-label="Maturity preference">
            <button
              type="button"
              aria-pressed={!rolloverOnActivation}
              onClick={() => setRolloverOnActivation(false)}
              className={`rounded-xl border px-3 py-2 text-left text-[11px] font-semibold transition ${!rolloverOnActivation ? 'border-transparent bg-[#0b4537] text-white' : 'border-[#c9dfb8] bg-white text-[#315b3d]'}`}
            >
              Payout at maturity
              <span className={`mt-1 block text-[10px] font-normal ${!rolloverOnActivation ? 'text-white/75' : 'text-[#60716b]'}`}>Principal + settled earnings to your wallet.</span>
            </button>
            <button
              type="button"
              aria-pressed={rolloverOnActivation}
              onClick={() => setRolloverOnActivation(true)}
              className={`rounded-xl border px-3 py-2 text-left text-[11px] font-semibold transition ${rolloverOnActivation ? 'border-transparent bg-[#0b4537] text-white' : 'border-[#c9dfb8] bg-white text-[#315b3d]'}`}
            >
              Auto-rollover +bonus
              <span className={`mt-1 block text-[10px] font-normal ${rolloverOnActivation ? 'text-white/75' : 'text-[#60716b]'}`}>Renew at maturity. The live plan sets any bonus.</span>
            </button>
          </div>
          <p className="mt-2 text-[10px] leading-4 text-[#60716b]">Choose before activating. You can change this later from the investment.</p>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => void activatePlan()}
              disabled={!canActivate || activating}
              className="rounded-xl bg-[#0b4537] px-4 py-2.5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
            >
              {activating ? 'Activating…' : 'Activate plan'}
            </button>
            <Link href="/dashboard/wallet?mode=deposit" className="text-sm font-semibold text-[#2f7a4a] underline underline-offset-4">
              Add funds
            </Link>
            <Link href="/plans" className="text-sm font-semibold text-[#2f7a4a] underline underline-offset-4">
              Change plan
            </Link>
          </div>
          {activationError && (
            <div role="alert" className="mt-3 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
              <p>{activationError}</p>
            </div>
          )}
          {activationMessage && (
            <p role="status" className="mt-3 text-sm text-[#2f7a4a]">
              {activationMessage}{' '}
              <Link href="/dashboard/investments" className="font-semibold underline">Share your certificate</Link>
            </p>
          )}
        </div>
      ) : (
        <div className="mt-5 rounded-2xl border border-dashed border-[#dfe8e2] bg-[#f4f8f3] px-4 py-6 text-center">
          <p className="text-sm text-[#60716b]">
            Maturity progress bars appear here after you subscribe to a plan.
          </p>
          <Link
            href="/plans"
            className="mt-4 inline-flex rounded-xl bg-[#0b4537] px-4 py-2.5 text-sm font-semibold text-white"
          >
            Browse plans
          </Link>
        </div>
      )}

      {shareInvestment && <InvestmentShareDialog investment={shareInvestment} onClose={() => setShareInvestment(null)} />}
    </section>
  )
}

export function MaturityTracker({ investment }: { investment: Investment }) {
  const plan: Plan = investment.plan ?? { name: investment.plan_name ?? 'Investment', duration_days: 0 }
  const principal = Number(investment.principal ?? 0)
  const now = Date.now()
  const startValue =
    investment.scheduled_start_at ??
    investment.cohort_start_at ??
    investment.started_at ??
    investment.start_date ??
    investment.created_at
  const startMs = toMs(startValue, now)
  const maturityDate =
    investment.ends_at ?? investment.maturity_at ?? investment.matures_at ?? investment.maturity_date ?? investment.end_date
  const planDurationDays = Math.max(0, Number(plan.duration_days ?? 0))
  const derivedDurationDays = maturityDate
    ? Math.max(1, Math.round((toMs(maturityDate, startMs) - startMs) / 86_400_000))
    : 0
  const durationDays = planDurationDays || derivedDurationDays
  const hasTerm = durationDays > 0 || maturityDate != null
  const endMs = maturityDate ? toMs(maturityDate, startMs) : durationDays > 0 ? startMs + durationDays * 86_400_000 : startMs
  const totalMs = hasTerm ? Math.max(86_400_000, endMs - startMs) : 0
  const scheduled = startMs > now
  const elapsedMs = scheduled || !hasTerm ? 0 : Math.max(0, Math.min(totalMs, now - startMs))
  const computedPercent = hasTerm ? Math.min(100, Math.round((elapsedMs / totalMs) * 100)) : 0
  const apiProgress = Number(investment.progress)
  const percent = scheduled
    ? 0
    : Number.isFinite(apiProgress) && apiProgress >= 0
      ? Math.min(100, Math.round(apiProgress <= 1 ? apiProgress * 100 : apiProgress))
      : hasTerm
        ? computedPercent
        : 0
  const daysLeft = hasTerm ? Math.max(0, Math.ceil((endMs - now) / 86_400_000)) : 0
  const daysUntilStart = Math.max(0, Math.ceil((startMs - now) / 86_400_000))
  const daysElapsed = Math.floor(elapsedMs / 86_400_000)
  const dailyPercent = investment.daily_rate_bps != null ? Number(investment.daily_rate_bps) / 100 : planDailyRate(plan)
  const totalDays = hasTerm ? Math.max(1, Math.round(totalMs / 86_400_000)) : 0
  const accruedRaw = investment.net_accrued_total ?? investment.accrued_total
  const accruedSoFar =
    accruedRaw != null
      ? Number(accruedRaw)
      : hasTerm && Number.isFinite(dailyPercent)
        ? Number((principal * (dailyPercent / 100) * Math.max(0, scheduled ? 0 : daysElapsed)).toFixed(2))
        : 0
  const projectedAccrued =
    hasTerm && Number.isFinite(dailyPercent)
      ? Number((principal * (dailyPercent / 100) * totalDays).toFixed(2))
      : null
  const matured = hasTerm && !scheduled && (now >= endMs || percent >= 100)
  const stage = matured ? 2 : scheduled || !hasTerm ? 0 : 1
  const dueSoon = !matured && !scheduled && hasTerm && daysLeft <= 14
  const planLabel = investment.plan_name ?? plan.name ?? (investment.plan_id ? `Plan #${investment.plan_id}` : 'Investment')
  const steps = ['Active', 'Accruing', 'Matured']
  const statusLabel = matured ? 'Matured' : scheduled ? 'Scheduled' : !hasTerm ? 'Pending' : dueSoon ? 'Due soon' : 'Active'
  const statusClass = matured
    ? 'bg-emerald-200 text-emerald-950'
    : dueSoon
      ? 'bg-amber-200 text-amber-950'
      : 'bg-[#eef7eb] text-[#2f7a4a]'
  const fillClass = matured ? 'bg-emerald-400' : dueSoon ? 'bg-amber-400' : 'bg-[#b9f47f]'

  return (
    <article className="rounded-2xl border border-[#dfe8e2] bg-[#f7faf6] p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[10px] font-bold uppercase tracking-[.18em] text-[#65a85c]">Process to maturity</p>
          <p className="mt-1 truncate text-sm font-semibold text-[#0b4537]">{planLabel}</p>
          <p className="mt-0.5 text-[11px] text-[#708079]">{money(principal)} principal</p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          <span className={`rounded-full px-2.5 py-1 text-[9px] font-bold uppercase tracking-[.12em] ${statusClass}`}>
            {statusLabel}
          </span>
          <p className="text-xl font-semibold leading-none text-[#0b4537]">
            {percent}<span className="text-xs">%</span>
          </p>
        </div>
      </div>

      <ol className="mt-4 grid grid-cols-3 gap-2">
        {steps.map((step, index) => {
          const done = matured || index < stage
          const current = !matured && index === stage
          return (
            <li key={step} className="flex min-w-0 flex-col items-center text-center">
              <span
                className={`flex size-7 items-center justify-center rounded-full border text-[10px] font-bold ${
                  done
                    ? 'border-emerald-600 bg-emerald-600 text-white'
                    : current
                      ? 'border-[#b9f47f] bg-[#b9f47f] text-[#071a18]'
                      : 'border-[#cbdacf] bg-white text-[#94a69d]'
                }`}
              >
                {done ? <Check size={12} aria-hidden="true" /> : index + 1}
              </span>
              <span
                className={`mt-1.5 text-[10px] font-bold uppercase tracking-[.06em] ${
                  done || current ? 'text-[#0b4537]' : 'text-[#94a69d]'
                }`}
              >
                {step}
              </span>
            </li>
          )
        })}
      </ol>

      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/10" aria-hidden="true">
        <div className={`h-full rounded-full transition-all ${fillClass}`} style={{ width: `${matured ? 100 : percent}%` }} />
      </div>

      <div className="mt-2 flex items-center justify-between gap-2 text-[10px] text-[#708079]">
        <span>{date(startMs)}</span>
        <span>
          {matured
            ? 'Principal returning'
            : scheduled
              ? `Starts in ${dayCountLabel(daysUntilStart)}`
              : hasTerm
                ? `${dayCountLabel(daysLeft)} left`
                : 'Term pending'}
        </span>
        <span>{date(endMs)}</span>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2">
        <div className="rounded-xl border border-[#dfe8e2] bg-white/5 px-3 py-2">
          <p className="text-[9px] font-bold uppercase tracking-[.12em] text-[#708079]">
            {accruedRaw != null ? 'Accrued · ledger' : 'Accrued to date'}
          </p>
          <p className="mt-1 text-xs font-semibold text-[#0b4537]"><AnimatedNumber value={accruedSoFar} format={moneyExact} /></p>
        </div>
        <div className="rounded-xl border border-[#dfe8e2] bg-white/5 px-3 py-2">
          <p className="text-[9px] font-bold uppercase tracking-[.12em] text-[#708079]">Accrued at maturity</p>
          <p className="mt-1 text-xs font-semibold text-[#0b4537]">
            {projectedAccrued == null ? 'Pending' : <AnimatedNumber value={projectedAccrued} format={moneyExact} />}
          </p>
        </div>
      </div>

      {dueSoon && (
        <p className="mt-2 flex items-start gap-1.5 text-[10px] leading-4 text-amber-700">
          <AlertTriangle size={11} className="mt-0.5 shrink-0" aria-hidden="true" />
          Matures soon. Decide whether to reinvest or receive the payout.
        </p>
      )}

      <p className="mt-2 text-[11px] leading-5 text-[#40544d]">
        {matured
          ? 'Maturity reached. Principal and settled earnings return to your wallet automatically.'
          : scheduled
            ? 'Maturity tracking starts when the plan begins.'
            : 'Principal returns automatically at maturity. No claim step is needed.'}
      </p>
    </article>
  )
}

export function MaturityProgressBar({
  investment,
  variant = 'dark',
}: {
  investment: Investment
  variant?: 'dark' | 'light'
}) {
  const plan: Plan = investment.plan ?? { name: investment.plan_name ?? 'Investment', duration_days: 0 }
  const principal = Number(investment.principal ?? 0)
  const now = Date.now()
  const cohortStart = investment.scheduled_start_at ?? investment.cohort_start_at
  const startValue = cohortStart ?? investment.started_at ?? investment.start_date ?? investment.created_at
  const hasStart = startValue != null
  const startMs = toMs(startValue, now)
  const maturityDate =
    investment.ends_at ?? investment.maturity_at ?? investment.matures_at ?? investment.maturity_date ?? investment.end_date
  const planDurationDays = Math.max(0, Number(plan.duration_days ?? 0))
  const derivedDurationDays = maturityDate ? Math.max(1, Math.round((toMs(maturityDate, startMs) - startMs) / 86_400_000)) : 0
  const durationDays = planDurationDays || derivedDurationDays
  const hasTerm = durationDays > 0 || maturityDate != null
  const endMs = maturityDate ? toMs(maturityDate, startMs) : durationDays > 0 ? startMs + durationDays * 86_400_000 : startMs
  const totalMs = hasTerm ? Math.max(86_400_000, endMs - startMs) : 0
  const scheduled = startMs > now
  const elapsedMs = scheduled || !hasTerm ? 0 : Math.max(0, Math.min(totalMs, now - startMs))
  const computedPercent = hasTerm ? Math.min(100, Math.round((elapsedMs / totalMs) * 100)) : 0
  const apiProgress = Number(investment.progress)
  const percent = scheduled
    ? 0
    : Number.isFinite(apiProgress) && apiProgress >= 0
      ? Math.min(100, Math.round(apiProgress <= 1 ? apiProgress * 100 : apiProgress))
      : hasStart ? computedPercent : 0
  const daysLeft = hasTerm ? Math.max(0, Math.ceil((endMs - now) / 86_400_000)) : 0
  const daysUntilStart = Math.max(0, Math.ceil((startMs - now) / 86_400_000))
  const daysElapsed = Math.floor(elapsedMs / 86_400_000)
  const dailyPercent = investment.daily_rate_bps != null
    ? Number(investment.daily_rate_bps) / 100
    : planDailyRate(plan)
  const totalDays = hasTerm ? Math.max(1, Math.round(totalMs / 86_400_000)) : 0
  const accrued = investment.net_accrued_total ?? investment.accrued_total
  const earnedToday = investment.earned_today
  const projected = hasTerm && Number.isFinite(dailyPercent) ? Math.round(principal * (dailyPercent / 100) * totalDays) : null
  const matured = hasTerm && !scheduled && (now >= endMs || percent >= 100)
  const planLabel = investment.plan_name ?? plan.name ?? (investment.plan_id ? `Plan #${investment.plan_id}` : 'Investment')
  const theme = planTheme(plan)
  const milestone = !hasTerm ? 'Term pending' : matured ? 'Maturity reached' : percent >= 75 ? 'Final quarter' : percent >= 50 ? 'Halfway' : percent >= 25 ? 'Building momentum' : 'Early stage'
  const statusText = !hasTerm
    ? 'Term pending'
    : scheduled
      ? `Starts in ${daysUntilStart} ${daysUntilStart === 1 ? 'day' : 'days'}`
      : !hasStart
        ? 'Start pending'
        : matured
          ? 'Ready to settle'
          : `${daysLeft} ${daysLeft === 1 ? 'day' : 'days'} left`

  return (
    <article
      className="plan-card relative overflow-hidden rounded-[1.6rem] border p-5"
      style={planThemeStyle(theme)}
      data-variant={variant}
    >
      <div className="plan-glow pointer-events-none absolute -right-14 -top-16 size-44 rounded-full blur-3xl" aria-hidden="true" />

      <div className="relative flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <p className="plan-accent text-[9px] font-bold uppercase tracking-[.2em]">
            {matured ? 'Matured investment' : scheduled ? 'Scheduled investment' : 'Active investment'}
          </p>
          <p className="mt-1 truncate text-lg font-semibold tracking-[-.02em]">{planLabel}</p>
          <p className="plan-muted mt-1 text-xs">
            {money(principal)} principal · {scheduled ? `Starts ${date(startMs)} · ` : ''}Matures {date(endMs)}
          </p>
        </div>
        <div className="flex items-center justify-between gap-4 sm:justify-end">
          <div className="text-right">
            <p className="cinematic-display text-4xl font-semibold leading-none tracking-[-.05em]">
              {percent}<span className="text-lg">%</span>
            </p>
            <p className="plan-muted mt-1 text-[9px] font-bold uppercase tracking-[.16em]">to maturity</p>
          </div>
          <span className="plan-inset rounded-full border px-2.5 py-1 text-[10px] font-semibold plan-accent">
            {statusText}
          </span>
        </div>
      </div>

      <div className="relative mt-6">
        <div
          className="relative h-3 overflow-hidden rounded-full bg-white/10"
          role="progressbar"
          aria-valuenow={percent}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={`${planLabel} progress to maturity`}
        >
          <div className="plan-progress h-full rounded-full transition-all duration-700" style={{ width: `${percent}%` }} />
          {[25, 50, 75].map((mark) => (
            <span
              key={mark}
              className="absolute top-0 h-full w-px bg-black/20"
              style={{ left: `${mark}%` }}
              aria-hidden="true"
            />
          ))}
        </div>
        <div className="plan-muted mt-2 flex items-center justify-between text-[10px]">
          <span>{date(startMs)}</span>
          <span>{milestone}</span>
          <span>{date(endMs)}</span>
        </div>
      </div>

      <div className="relative mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <div className="plan-inset rounded-xl border px-3 py-2.5">
          <p className="plan-muted text-[9px] font-bold uppercase tracking-[.12em]">Elapsed</p>
          <p className="mt-1 text-xs font-semibold">{hasTerm ? `${daysElapsed} of ${totalDays} days` : 'Term pending'}</p>
        </div>
        <div className="plan-inset rounded-xl border px-3 py-2.5">
          <p className="plan-muted text-[9px] font-bold uppercase tracking-[.12em]">{matured ? 'Matured' : scheduled ? 'Starts in' : 'Remaining'}</p>
          <p className="mt-1 text-xs font-semibold">{matured ? 'Now' : scheduled ? dayCountLabel(daysUntilStart) : hasTerm ? dayCountLabel(daysLeft) : '—'}</p>
        </div>
        <div className="plan-inset rounded-xl border px-3 py-2.5">
          <p className="plan-muted text-[9px] font-bold uppercase tracking-[.12em]">{scheduled ? 'Daily earnings' : earnedToday == null ? 'Illustrative / day' : 'Today · ledger'}</p>
          <p className="mt-1 text-xs font-semibold">
            {scheduled ? 'At cohort start' : earnedToday == null ? money(Math.round(principal * (dailyPercent / 100))) : money(Number(earnedToday))}
          </p>
        </div>
        <div className="plan-inset rounded-xl border px-3 py-2.5">
          <p className="plan-muted text-[9px] font-bold uppercase tracking-[.12em]">Accrued · unpaid</p>
          <p className="plan-accent mt-1 text-xs font-semibold">{accrued == null ? 'Pending' : money(Number(accrued))}</p>
        </div>
      </div>

      <div className="plan-rule relative mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-t pt-3 text-[10px] plan-muted">
        <span>{milestone}</span>
        <span>Illustrative at maturity: {projected == null ? 'Pending' : money(principal + projected)}</span>
        {investment.withdrawal_window_ends_at != null && <span>Withdrawal window ends {date(investment.withdrawal_window_ends_at)}</span>}
        {investment.fee_total != null && <span>Fees {money(Number(investment.fee_total))}</span>}
      </div>

      <div className="relative mt-3">
        <AutoReinvestQuickToggle investment={investment} />
      </div>
    </article>
  )
}

function investmentIsActive(investment: Investment): boolean {
  const status = String(investment.status ?? 'active').toLowerCase()
  if (['cancelled', 'closed', 'refunded', 'matured', 'paid', 'settled'].includes(status)) return false
  const maturity = toMs(
    investment.ends_at ?? investment.maturity_at ?? investment.matures_at ?? investment.maturity_date ?? investment.end_date,
    0,
  )
  return maturity === 0 || maturity > Date.now()
}

function cycleFill(investment: Investment, plan: Plan, cycle: SettlementCycle | null) {
  if (!cycle) return { percent: 0, complete: false, accrued: 0, expected: 0 }
  const principal = Math.max(0, Number(investment.principal ?? 0))
  const dailyPercent = investment.daily_rate_bps != null ? Number(investment.daily_rate_bps) / 100 : planDailyRate(plan)
  const expected = Math.max(0, principal * (dailyPercent / 100) * cycle.days)
  const accrued = Math.max(
    0,
    Number(
      investment.net_accrued_total ??
        Number(investment.accrued_total ?? 0) - Number(investment.settled_interest_total ?? 0),
    ),
  )
  const totalMs = Math.max(1, cycle.endAt - cycle.startAt)
  const timeRatio = Math.max(0, Math.min(1, (Date.now() - cycle.startAt) / totalMs))
  const amountRatio = expected > 0 ? accrued / expected : 0
  const ratio = cycle.mode === 'daily' ? timeRatio : amountRatio > 0 ? Math.min(1, amountRatio) : timeRatio
  return {
    percent: Math.max(0, Math.min(100, Math.round(ratio * 100))),
    complete: ratio >= 0.995,
    accrued,
    expected,
  }
}

export function AccrualCycleMeter({
  investment,
  plan,
  onSettled,
}: {
  investment: Investment
  plan: Plan
  onSettled?: () => void | Promise<void>
}) {
  const [, setTick] = useState(0)
  const [filled, setFilled] = useState(false)
  const [settling, setSettling] = useState(false)
  const [settleNotice, setSettleNotice] = useState('')
  const [settleError, setSettleError] = useState('')
  const [retry, setRetry] = useState(0)
  const settleAttempt = useRef<string | null>(null)
  const settleInFlight = useRef(false)

  useEffect(() => {
    const timer = window.setInterval(() => setTick((value) => value + 1), 5 * 60_000)
    return () => window.clearInterval(timer)
  }, [])

  const now = Date.now()
  const startAt = toMs(investment.started_at ?? investment.start_date ?? investment.created_at, now)
  const maturityAt = toMs(
    investment.ends_at ?? investment.maturity_at ?? investment.matures_at ?? investment.maturity_date ?? investment.end_date,
    0,
  )
  const lastSettlementAt = toMs(investment.metadata?.last_settlement_at, 0) || null
  const cycle = currentSettlementCycle(plan, {
    startAt,
    maturityAt: maturityAt || null,
    now,
    lastSettlementAt,
  })

  useEffect(() => {
    if (!cycle) return
    const frame = window.requestAnimationFrame(() => setFilled(true))
    return () => window.cancelAnimationFrame(frame)
  }, [cycle?.startAt, cycle?.endAt])

  const fill = cycleFill(investment, plan, cycle)
  const settleKey = cycle && investment.id != null ? `${investment.id}:${cycle.startAt}:${cycle.endAt}:${retry}` : ''

  useEffect(() => {
    if (!fill.complete || !settleKey || settleInFlight.current) return
    if (settleAttempt.current === settleKey) return
    settleAttempt.current = settleKey
    settleInFlight.current = true
    setSettling(true)
    setSettleError('')
    settleInterestCycle(investment.id as number)
      .then((result) => {
        if ((result?.settled_amount ?? 0) > 0) {
          setSettleNotice(`${moneyExact(result?.settled_amount ?? 0)} settled into Available.`)
          void onSettled?.()
        } else if (result?.status === 'not_due') {
          setSettleNotice(result.message ?? 'This cycle is not ready yet.')
          void onSettled?.()
        } else {
          setSettleNotice(result?.message ?? 'Settlement checked.')
          void onSettled?.()
        }
      })
      .catch((cause) => {
        setSettleError(memberSafeError(cause, 'Unable to settle this cycle.'))
        settleAttempt.current = null
      })
      .finally(() => {
        settleInFlight.current = false
        setSettling(false)
      })
  }, [fill.complete, settleKey, investment.id, onSettled])

  if (!cycle) return null

  const { percent, complete, accrued, expected } = fill
  const daysLeft = Math.max(0, Math.ceil((cycle.endAt - now) / 86_400_000))
  const hoursLeft = Math.max(0, Math.ceil((cycle.endAt - now) / 3_600_000))
  const timeLeft = complete
    ? 'Cycle complete'
    : hoursLeft <= 48
      ? `${hoursLeft}h left`
      : `${daysLeft}d left`
  const cycleLabel =
    cycle.mode === 'daily'
      ? "Today's cycle"
      : cycle.mode === 'weekly'
        ? "This week's cycle"
        : cycle.mode === 'biweekly'
          ? "This fortnight's cycle"
          : cycle.mode === 'monthly'
            ? "This month's cycle"
            : cycle.mode === 'semiannual'
              ? 'This 90-day cycle'
              : 'Full-term cycle'
  const milestone = complete
    ? 'Ready to settle'
    : percent >= 75
      ? 'Almost there'
      : percent >= 50
        ? 'Halfway'
        : percent >= 25
          ? 'Building'
          : 'Warming up'
  const accruedLabel =
    cycle.mode === 'daily'
      ? "Today's interest"
      : cycle.mode === 'weekly'
        ? 'Accrued this week'
        : cycle.mode === 'biweekly'
          ? 'Accrued this fortnight'
          : cycle.mode === 'monthly'
            ? 'Accrued this month'
            : cycle.mode === 'semiannual'
              ? 'Accrued this 90-day cycle'
              : 'Accrued this term'
  const targetLabel = cycle.mode === 'at_maturity' ? 'Term target' : 'Cycle target'
  const detail = complete
    ? cycle.mode === 'at_maturity'
      ? 'Maturity reached. Principal and this term’s interest settle into Available.'
      : 'Cycle complete. The ledger credits this cycle’s interest into Available at the next run, then you can withdraw it subject to the minimum.'
    : cycle.mode === 'daily'
      ? "Fills through today. At 100%, today’s interest credits to Available and becomes withdrawable."
      : cycle.mode === 'at_maturity'
        ? 'Fills as interest accrues. At 100%, principal and interest unlock together.'
        : 'Fills as unpaid interest accrues. At 100%, this cycle’s interest credits to Available and becomes withdrawable.'

  return (
    <div className="mt-3 rounded-2xl border border-white/10 bg-black/25 p-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[9px] font-bold uppercase tracking-[.16em] text-[#94A69D]">{cycleLabel}</p>
          <p className="mt-0.5 text-xs font-semibold text-[#EAF2ED]">
            {complete ? 'Cycle complete' : `${percent}% filled`} <span className="text-[#94A69D]">· {milestone}</span>
          </p>
        </div>
        <span
          className={`w-fit rounded-full border px-2.5 py-1 text-[10px] font-semibold ${
            complete
              ? 'border-[#B9F47F]/50 bg-[#B9F47F]/15 text-[#B9F47F]'
              : 'border-[#C7A566]/30 bg-[#C7A566]/10 text-[#E7D3A1]'
          }`}
        >
          {settling ? 'Settling…' : timeLeft}
        </span>
      </div>

      <div
        className="relative mt-2.5 h-4 overflow-hidden rounded-full bg-white/10 shadow-[inset_0_1px_2px_rgba(0,0,0,.35)]"
        role="progressbar"
        aria-label={`${cycleLabel} accrual progress`}
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuetext={`${percent}% of the ${cycleLabel.toLowerCase()} filled. ${moneyExact(accrued)} accrued of ${moneyExact(expected)} cycle target.`}
      >
        <div
          className={`accrual-meter-fill h-full rounded-full ${complete ? 'accrual-meter-ready' : ''}`}
          style={{ width: filled ? `${percent}%` : '0%' }}
        />
        {[25, 50, 75].map((mark) => (
          <span
            key={mark}
            className="absolute top-0 h-full w-px bg-black/25"
            style={{ left: `${mark}%` }}
            aria-hidden="true"
          />
        ))}
      </div>

      <div className="mt-2 flex items-center justify-between gap-2 text-[10px] text-[#94A69D]">
        <span>{moneyExact(accrued)} {accruedLabel.toLowerCase()}</span>
        <span>{moneyExact(expected)} {targetLabel.toLowerCase()}</span>
      </div>
      <p className="mt-1.5 text-[10px] leading-4 text-[#94A69D]">{detail}</p>
      {settling && (
        <p className="mt-1.5 text-[10px] font-semibold text-[#B9F47F]">Settling this cycle into Available…</p>
      )}
      {!settling && settleNotice && (
        <p className="mt-1.5 text-[10px] font-semibold text-[#B9F47F]">{settleNotice}</p>
      )}
      {settleError && (
        <div className="mt-1.5 flex items-center gap-2">
          <p className="text-[10px] text-[#ffb19d]">{settleError}</p>
          <button
            type="button"
            className="rounded-full border border-[#C7A566]/40 px-2 py-0.5 text-[10px] font-semibold text-[#E7D3A1]"
            onClick={() => {
              settleAttempt.current = null
              setSettleError('')
              setRetry((value) => value + 1)
            }}
          >
            Retry
          </button>
        </div>
      )}
    </div>
  )
}

export function SettlementCalendar({ investment, onSettled }: { investment: Investment; onSettled?: () => void | Promise<void> }) {
  if (!investmentIsActive(investment)) return null
  const plan = investmentPlan(investment)
  const mode = planPayoutMode(plan)
  if (mode === 'upfront' || investment.metadata?.growth === true || investment.metadata?.growth_mode === true) return null

  const now = Date.now()
  const startAt = toMs(investment.started_at ?? investment.start_date ?? investment.created_at, now)
  const maturityAt = toMs(
    investment.ends_at ?? investment.maturity_at ?? investment.matures_at ?? investment.maturity_date ?? investment.end_date,
    0,
  )
  const lastSettlementAt = toMs(investment.metadata?.last_settlement_at, 0) || null
  const cycle = currentSettlementCycle(plan, {
    startAt,
    maturityAt: maturityAt || null,
    now,
    lastSettlementAt,
  })
  const next = cycle?.endAt ?? nextSettlementAt(plan, {
    startAt,
    maturityAt: maturityAt || null,
    now,
    nextPayoutAt: toMs(investment.next_payout_at ?? investment.next_payout_date, 0) || null,
  })
  const days = next == null ? null : Math.max(0, Math.ceil((next - now) / 86_400_000))
  const dailyPercent = investment.daily_rate_bps != null ? Number(investment.daily_rate_bps) / 100 : planDailyRate(plan)
  const interval =
    mode === 'at_maturity'
      ? Math.max(1, Number(plan.duration_days ?? 0))
      : Math.max(1, settlementIntervalDays(plan))
  const cycleDays = cycle?.days ?? interval
  const estimatedInterest = Math.max(0, Number(investment.principal ?? 0) * (dailyPercent / 100) * cycleDays)
  const countdown = next == null
    ? 'Awaiting settlement date'
    : next <= now
      ? 'Settling now'
      : days === 0
        ? 'Settles today'
        : days === 1
          ? 'Settles tomorrow'
          : `${days} days to settlement`

  return (
    <section className="rounded-2xl border border-[#C7A566]/30 bg-[#0B2B23] p-4 text-[#EAF2ED]" aria-live="polite">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-[9px] font-bold uppercase tracking-[.18em] text-[#C7A566]">Accrued yield &amp; settlement</p>
          <h3 className="mt-1 text-sm font-semibold">{countdown}</h3>
          <p className="mt-1 text-[10px] text-[#94A69D]">{payoutSummary(plan)}</p>
        </div>
        <span className="w-fit rounded-full border border-[#C7A566]/30 bg-[#C7A566]/10 px-2.5 py-1 text-[10px] font-semibold text-[#E7D3A1]">
          {cadenceLabel(plan)} payout
        </span>
      </div>
      <AccrualCycleMeter investment={investment} plan={plan} onSettled={onSettled} />
      <div className="mt-3 grid gap-2 sm:grid-cols-3">
        <div className="rounded-xl border border-white/10 bg-white/[.04] px-3 py-2">
          <p className="text-[9px] font-bold uppercase tracking-[.12em] text-[#94A69D]">Next payout date</p>
          <p className="mt-1 text-xs font-semibold">{next == null ? '—' : date(next)}</p>
        </div>
        <div className="rounded-xl border border-white/10 bg-white/[.04] px-3 py-2">
          <p className="text-[9px] font-bold uppercase tracking-[.12em] text-[#94A69D]">Estimated interest</p>
          <p className="mt-1 text-xs font-semibold">{moneyExact(estimatedInterest)}</p>
        </div>
        <div className="rounded-xl border border-white/10 bg-white/[.04] px-3 py-2">
          <p className="text-[9px] font-bold uppercase tracking-[.12em] text-[#94A69D]">Cadence</p>
          <p className="mt-1 text-xs font-semibold">{cadenceLabel(plan)}</p>
        </div>
      </div>
      <p className="mt-3 text-[10px] leading-4 text-[#94A69D]">
        Interest accrues daily and is paid into Available on the plan cadence. Once there, it can be withdrawn subject to the programme minimum.
        Principal stays locked until the plan finishes.
      </p>
    </section>
  )
}

export function TierLadderCard({ investment }: { investment: Investment }) {
  const { data: catalogue, isLoading } = useSWR(PLANS_KEY, getPlans, antiThrottleSwrConfig)
  if (!investmentIsActive(investment)) return null
  const plan = investmentPlan(investment)
  const plans = catalogue?.plans ?? []
  const currentValue = investmentCurrentValue(investment)
  const cap = planMaximum(plan)
  const next = cap > 0 && currentValue > cap
    ? nextPlanForValue(plans, plan, currentValue)
    : nextRateTier(plans, plan)
  if (!next) return null

  const nextMinimum = planMinimum(next)
  const nextMaximum = planMaximum(next)
  const gap = Math.max(0, nextMinimum - currentValue)
  const fits = planFitsAmount(next, currentValue)
  const overflow = !fits && gap === 0 && nextMaximum > 0 ? Math.max(0, currentValue - nextMaximum) : 0
  const rollAmount = fits ? currentValue : nextMinimum
  const currentRate = planDailyRate(plan)
  const nextRate = planDailyRate(next)
  const actionAmount = gap > 0 ? gap : rollAmount

  return (
    <section className="rounded-2xl border border-white/10 bg-white/[.035] p-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-[9px] font-bold uppercase tracking-[.18em] text-[#C7A566]">Tier ladder</p>
          <h3 className="mt-1 text-sm font-semibold text-[#F3F6F2]">
            {plan.name} → {next.name}
          </h3>
          <p className="mt-1 text-xs text-[#A8C7B8]">
            Daily rate {currentRate.toFixed(2)}% → {nextRate.toFixed(2)}% · next tier from {money(nextMinimum)}
          </p>
        </div>
        <span className="w-fit rounded-full border border-[#b9f47f]/30 bg-[#b9f47f]/10 px-2.5 py-1 text-[10px] font-semibold text-[#b9f47f]">
          {gap > 0 ? `${moneyExact(gap)} to next tier` : overflow > 0 ? 'Higher tier needed' : 'Ready to roll'}
        </span>
      </div>
      <div className="mt-3 grid gap-2 sm:grid-cols-3">
        <div className="rounded-xl border border-white/10 bg-white/[.04] px-3 py-2">
          <p className="text-[9px] font-bold uppercase tracking-[.12em] text-[#94A69D]">Current value</p>
          <p className="mt-1 text-xs font-semibold">{moneyExact(currentValue)}</p>
        </div>
        <div className="rounded-xl border border-white/10 bg-white/[.04] px-3 py-2">
          <p className="text-[9px] font-bold uppercase tracking-[.12em] text-[#94A69D]">Next tier starts</p>
          <p className="mt-1 text-xs font-semibold">{money(nextMinimum)}</p>
        </div>
        <div className="rounded-xl border border-white/10 bg-white/[.04] px-3 py-2">
          <p className="text-[9px] font-bold uppercase tracking-[.12em] text-[#94A69D]">
            {gap > 0 ? 'Top-up needed' : 'Roll amount'}
          </p>
          <p className="mt-1 text-xs font-semibold">{moneyExact(actionAmount)}</p>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {overflow > 0 ? (
          <p className="text-[11px] leading-5 text-amber-200">
            {next.name} caps at {money(nextMaximum)}. The extra {moneyExact(overflow)} needs a higher tier or support review.
          </p>
        ) : (
          <Link
            href={planDepositHref(next, actionAmount)}
            onClick={() => rememberPendingPlan(next, actionAmount)}
            className="inline-flex min-h-9 items-center rounded-lg bg-[#b9f47f] px-3 text-[11px] font-semibold text-[#06130F]"
          >
            {gap > 0 ? `Add ${moneyExact(gap)} to reach ${next.name}` : `Roll ${moneyExact(rollAmount)} into ${next.name}`}
          </Link>
        )}
        <Link
          href="/plans"
          className="inline-flex min-h-9 items-center rounded-lg border border-white/15 px-3 text-[11px] font-semibold text-[#DCEBE4]"
        >
          Compare tiers
        </Link>
      </div>
      {isLoading && <p className="mt-2 text-[10px] text-[#8eaea0]">Refreshing the live plan catalogue…</p>}
    </section>
  )
}

type ReinvestMode = 'both' | 'principal_only' | 'growth'

function investmentPlan(investment: Investment): Plan {
  return investment.plan ?? { name: investment.plan_name ?? 'this investment', duration_days: 0 }
}

function reinvestProjection(investment: Investment, mode: ReinvestMode) {
  const plan = investmentPlan(investment)
  const principal = Number(investment.principal ?? 0)
  const baseBps =
    investment.daily_rate_bps != null ? Number(investment.daily_rate_bps) : planDailyRate(plan) * 100
  const effectiveBps = mode === 'growth' ? growthModeRateBps(baseBps, plan.growth_bonus_bps) : baseBps
  const dailyPercent = effectiveBps / 100
  const termDays = Math.max(0, Number(plan.duration_days ?? 0))
  if (!(principal > 0) || !(dailyPercent > 0) || !(termDays > 0) || !Number.isFinite(dailyPercent)) return null
  const dailyRate = dailyPercent / 100
  const value =
    mode === 'growth'
      ? principal * Math.pow(1 + dailyRate, 365)
      : mode === 'principal_only'
        ? principal * (1 + dailyRate * 365)
        : principal * Math.pow(1 + dailyRate * termDays, 365 / termDays)
  return { value, dailyPercent, termDays, principal }
}

function useAutoReinvest(investment: Investment, onChange?: (enabled: boolean) => void) {
  const investmentId = investment.id
  const planLabel = investment.plan_name ?? investment.plan?.name ?? 'this investment'
  const growthBonusBps = investment.plan?.growth_bonus_bps
  const cancelDays = investment.plan?.cancel_before_days
  const initial = typeof investment.rollover_enabled === 'boolean' ? investment.rollover_enabled : null
  const [enabled, setEnabled] = useState<boolean | null>(initial)
  const [mode, setMode] = useState<ReinvestMode>(investment.rollover_mode ?? 'both')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const { data: remote, mutate } = useSWR(
    investmentId != null ? `rollover-${investmentId}` : null,
    () => getAutoRollover(investmentId!),
    { revalidateOnFocus: false },
  )

  useEffect(() => {
    if (typeof remote?.rollover_enabled === 'boolean') setEnabled(remote.rollover_enabled)
    if (remote?.rollover_mode === 'both' || remote?.rollover_mode === 'principal_only' || remote?.rollover_mode === 'growth') {
      setMode(remote.rollover_mode)
    }
  }, [remote?.rollover_enabled, remote?.rollover_mode])

  async function persist(nextEnabled: boolean, nextMode: ReinvestMode) {
    if (investmentId == null) return
    setBusy(true)
    setError('')
    setMessage('')
    try {
      const saved = await setAutoRollover(investmentId, nextEnabled, nextMode, {
        terms: AUTO_ROLLOVER_DEFAULT_TERMS,
        cancelBeforeDays: cancelDays,
      })
      if (!saved) {
        setError('Unable to save the auto-reinvest preference right now.')
        return
      }
      if (saved.success === false) {
        setError('The ledger did not accept the auto-reinvest preference.')
        return
      }
      const savedValue = saved.rollover_enabled ?? nextEnabled
      const savedMode =
        saved.rollover_mode === 'both' || saved.rollover_mode === 'principal_only' || saved.rollover_mode === 'growth'
          ? saved.rollover_mode
          : nextMode
      setEnabled(savedValue)
      setMode(savedMode)
      onChange?.(savedValue)
      await mutate(
        { success: true, investment_id: String(investmentId), rollover_enabled: savedValue, rollover_mode: savedMode },
        { revalidate: false },
      )
      setMessage(
        savedValue
          ? savedMode === 'growth'
            ? growthBonusBps != null
              ? `Growth mode is on for ${planLabel}. 100% compounds daily at +${(growthBonusBps / 100).toFixed(2)}%/day with no settlements until maturity.`
              : `Growth mode is on for ${planLabel}. 100% compounds daily with no settlements until maturity; the live plan sets the bonus rate.`
            : savedMode === 'principal_only'
              ? `Auto-reinvest is on for ${planLabel}. Principal will renew at maturity; earnings return to your wallet.`
              : `Auto-reinvest is on for ${planLabel}. Future payouts will be reinvested into this plan at maturity.`
          : `Auto-reinvest is off for ${planLabel}. Principal and earnings return to your wallet at maturity.`,
      )
    } catch (cause) {
      setError(memberSafeError(cause, 'Unable to save the auto-reinvest preference.'))
    } finally {
      setBusy(false)
    }
  }

  return {
    enabled,
    mode,
    busy,
    cancelDays,
    growthBonusBps,
    message,
    error,
    toggle: () => persist(!(enabled ?? false), mode),
    changeMode: (nextMode: ReinvestMode) => {
      setMode(nextMode)
      return persist(nextMode === 'growth' ? true : enabled ?? false, nextMode)
    },
  }
}

export function AutoReinvestQuickToggle({ investment }: { investment: Investment }) {
  const reinvest = useAutoReinvest(investment)
  if (investment.id == null) return null
  const on = reinvest.enabled === true
  return (
    <div className="plan-inset relative flex items-center justify-between gap-3 rounded-xl border px-3 py-2.5">
      <div className="min-w-0">
        <p className="text-[10px] font-bold uppercase tracking-[.12em] plan-muted">Auto-reinvest earnings</p>
        <p className="mt-0.5 truncate text-[11px] font-semibold">
          {reinvest.enabled == null
            ? 'Preference pending'
            : on
              ? `On · ${
                  reinvest.mode === 'growth'
                    ? 'growth mode'
                    : reinvest.mode === 'principal_only'
                      ? 'principal renews'
                      : 'principal + earnings'
                }`
              : 'Off · paid to wallet'}
        </p>
      </div>
      <div className="flex flex-col items-end gap-1">
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-label={`Auto-reinvest earnings is ${reinvest.enabled == null ? 'not set' : on ? 'on' : 'off'}. Turn ${on ? 'off' : 'on'}.`}
          disabled={reinvest.busy}
          onClick={() => void reinvest.toggle()}
          className={`inline-flex min-h-9 shrink-0 items-center gap-2 rounded-lg border px-2.5 text-[10px] font-bold transition disabled:cursor-wait disabled:opacity-60 ${on ? 'plan-cta border-transparent' : 'plan-inset plan-muted'}`}
        >
          <span className={`relative inline-flex h-4 w-7 rounded-full transition ${on ? 'bg-black/20' : 'bg-white/15'}`} aria-hidden="true">
            <span className={`absolute top-0.5 size-3 rounded-full bg-current transition-transform ${on ? 'translate-x-3' : 'translate-x-0.5'}`} />
          </span>
          {reinvest.busy ? 'Saving…' : on ? 'On' : 'Off'}
        </button>
        {reinvest.error && <span role="alert" className="max-w-[10rem] text-right text-[9px] leading-3 text-rose-300">{reinvest.error}</span>}
      </div>
    </div>
  )
}

export function AutoRolloverToggle({
  investment,
  onChange,
}: {
  investment: Investment
  onChange?: (enabled: boolean) => void
}) {
  const reinvest = useAutoReinvest(investment, onChange)
  const plan = investmentPlan(investment)
  const projection = reinvestProjection(investment, reinvest.mode)
  const on = reinvest.enabled === true
  const growthBonusBps = reinvest.growthBonusBps
  const cancelLabel = reinvest.cancelDays != null ? `T-${reinvest.cancelDays}` : 'the plan cut-off'

  if (investment.id == null) return null

  return (
    <section
      className="plan-card relative rounded-[1.6rem] border p-4 sm:p-5"
      style={planThemeStyle(planTheme(plan))}
      aria-labelledby={`auto-reinvest-${investment.id}`}
    >
      <div className="relative flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3">
          <span className="plan-inset flex size-10 shrink-0 items-center justify-center rounded-xl border plan-accent">
            <RotateCw size={17} aria-hidden="true" />
          </span>
          <div>
            <p className="plan-accent text-[9px] font-bold uppercase tracking-[.18em]">Investment preference</p>
            <h3 id={`auto-reinvest-${investment.id}`} className="mt-1 text-sm font-semibold">Auto-reinvest & growth</h3>
            <p className="plan-muted mt-1 max-w-md text-xs leading-5">
              Opt in to renew this plan at maturity at the same rate. One term by default; cancel any time before {cancelLabel}. {growthBonusBps != null ? `Growth mode compounds 100% daily at +${(growthBonusBps / 100).toFixed(2)}%/day with no settlements for the fixed term.` : 'Growth mode compounds 100% daily with no settlements for the fixed term; the live plan sets the bonus rate.'}
            </p>
            <p className="plan-muted mt-2 text-[11px] leading-5">
              Currently <span className="plan-accent font-semibold">{reinvest.enabled == null ? 'pending' : on ? 'On' : 'Off'}</span>
              {reinvest.enabled == null
                ? ' — waiting for the ledger.'
                : on
                  ? ` · ${
                      reinvest.mode === 'growth'
                        ? 'growth mode compounds 100% with no settlements'
                        : reinvest.mode === 'principal_only'
                          ? 'principal renews; earnings go to your wallet'
                          : 'principal + earnings renew into this plan'
                    }.`
                  : ' · nothing is reinvested; funds return to your wallet.'}
            </p>
          </div>
        </div>

        <div className="flex flex-col items-stretch gap-2 sm:items-end">
          <button
            type="button"
            role="switch"
            aria-checked={on}
            aria-label={`Auto-reinvest earnings is ${reinvest.enabled == null ? 'not set' : on ? 'on' : 'off'}. Turn ${on ? 'off' : 'on'}.`}
            disabled={reinvest.busy}
            onClick={() => void reinvest.toggle()}
            className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-xs font-semibold transition disabled:cursor-wait disabled:opacity-60 ${on ? 'plan-cta' : 'plan-inset plan-muted border'}`}
          >
            <span className={`relative inline-flex h-5 w-9 rounded-full transition ${on ? 'bg-black/20' : 'bg-white/15'}`} aria-hidden="true">
              <span className={`absolute top-0.5 size-4 rounded-full bg-current transition-transform ${on ? 'translate-x-4' : 'translate-x-0.5'}`} />
            </span>
            {reinvest.busy ? 'Saving…' : on ? 'On' : 'Off'}
          </button>
          <p className="plan-muted text-right text-[10px]">One term default · cancel before {cancelLabel}</p>
        </div>
      </div>

      <div className="relative mt-4 grid gap-3 sm:grid-cols-2">
        <div className="plan-inset rounded-xl border px-3 py-3">
          <label className="block">
            <span className="plan-muted text-[9px] font-bold uppercase tracking-[.12em]">What gets reinvested</span>
            <select
              value={reinvest.mode}
              disabled={reinvest.busy}
              onChange={(event) => void reinvest.changeMode(event.target.value as ReinvestMode)}
              className="mt-1.5 w-full rounded-lg border border-white/10 bg-white/[.055] px-2.5 py-2 text-xs font-semibold text-[#F3F6F2] outline-none focus:border-[#C7A566]"
            >
              <option value="both">Principal + earnings</option>
              <option value="principal_only">Principal only · earnings to wallet</option>
              <option value="growth">Growth · 100% compounds, no settlements</option>
            </select>
          </label>
          <div className="plan-muted mt-3 flex items-center justify-between gap-2 text-[10px]">
            <span>Frequency</span>
            <span className="font-semibold">{reinvest.mode === 'growth' ? 'Daily compounding' : 'At maturity'}</span>
          </div>
          <div className="plan-muted mt-1 flex items-center justify-between gap-2 text-[10px]">
            <span>Destination</span>
            <span className="font-semibold">{reinvest.mode === 'growth' ? 'Same plan · fixed term' : 'Same plan'}</span>
          </div>
          <div className="plan-muted mt-1 flex items-center justify-between gap-2 text-[10px]">
            <span>Term</span>
            <span className="font-semibold">{AUTO_ROLLOVER_DEFAULT_TERMS} term</span>
          </div>
          <div className="plan-muted mt-1 flex items-center justify-between gap-2 text-[10px]">
            <span>Cancel</span>
            <span className="font-semibold">Before {cancelLabel}</span>
          </div>
        </div>

        <div className="plan-inset rounded-xl border px-3 py-3">
          <p className="plan-muted text-[9px] font-bold uppercase tracking-[.12em]">
            {reinvest.mode === 'growth'
              ? 'Estimated value after 12 months in growth mode'
              : reinvest.mode === 'principal_only'
                ? 'Estimated total after 12 months'
                : 'Estimated value after 12 months if reinvested'}
          </p>
          <p className="plan-accent mt-1 text-xl font-semibold tabular-nums">
            {projection ? money(Math.round(projection.value)) : 'Rate pending'}
          </p>
          <p className="plan-muted mt-1 text-[10px] leading-4">
            {projection
              ? reinvest.mode === 'growth'
                ? `Assumes ${projection.dailyPercent.toFixed(2)}% daily compounding on ${money(projection.principal)} for 365 days; no settlements.`
                : reinvest.mode === 'principal_only'
                  ? `Assumes ${projection.dailyPercent.toFixed(2)}% daily on ${money(projection.principal)} for 365 days; earnings go to your wallet.`
                  : `Assumes ${projection.dailyPercent.toFixed(2)}% daily, compounded at each ${projection.termDays}-day maturity for 365 days.`
              : 'The live plan rate is needed before we can estimate a value.'}
          </p>
        </div>
      </div>

      <div className="relative mt-3 min-h-5" aria-live="polite">
        {reinvest.message && <p role="status" className="plan-accent text-[11px] leading-5">{reinvest.message}</p>}
        {reinvest.error && <p role="alert" className="text-[11px] leading-5 text-rose-300">{reinvest.error}</p>}
      </div>
      <p className="plan-muted relative mt-1 text-[10px] leading-4">
        Illustrative only, before fees and tax. Rates can change, and investments carry risk. Auto-rollover is a one-term opt-in by default and can be cancelled before {cancelLabel}. Growth mode compounds daily with no settlements until the fixed term ends. The ledger applies the saved preference when the plan matures.
      </p>
    </section>
  )
}

export function InvestmentTopUpCard({
  investment,
  onUpdated,
  onCompounded,
}: {
  investment: Investment
  onUpdated?: (principal: number) => void
  onCompounded?: (principal: number, accrued: number) => void
}) {
  const plan = investmentPlan(investment)
  const theme = planTheme(plan)
  const cap = planMaximum(plan)
  const principal = Math.max(0, Number(investment.principal ?? 0))
  const room = cap > 0 ? Math.max(0, cap - principal) : null
  const accrued = Math.max(0, Number(investment.net_accrued_total ?? investment.accrued_total ?? 0))
  const compoundAmount = room == null ? accrued : Math.min(accrued, room)
  const dailyPercent =
    investment.daily_rate_bps != null ? Number(investment.daily_rate_bps) / 100 : planDailyRate(plan)
  const status = String(investment.status ?? 'active').toLowerCase()
  const maturityValue =
    investment.ends_at ?? investment.maturity_at ?? investment.matures_at ?? investment.maturity_date ?? investment.end_date
  const matured = maturityValue != null && toMs(maturityValue, 0) <= Date.now()
  const live = !matured && status !== 'cancelled' && status !== 'closed' && status !== 'refunded' && status !== 'matured'
  const [amount, setAmount] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [busyCompound, setBusyCompound] = useState(false)
  const [compoundMessage, setCompoundMessage] = useState('')
  const [compoundError, setCompoundError] = useState('')
  const { data: catalogue } = useSWR(PLANS_KEY, getPlans, antiThrottleSwrConfig)
  const parsed = Number(amount)
  const boundary = room != null && parsed > room ? tierCapBoundary(plan, principal + parsed, catalogue?.plans ?? []) : null
  const atCapTarget = room === 0 ? nextPlanForValue(catalogue?.plans ?? [], plan, principal + accrued) : null
  const amountError =
    amount === ''
      ? ''
      : !Number.isFinite(parsed) || parsed <= 0
        ? 'Enter a valid amount.'
        : parsed < MIN_DEPOSIT_USDT
          ? `Minimum top-up is ${money(MIN_DEPOSIT_USDT)}.`
          : room != null && parsed > room
            ? `This position has ${money(room)} of room left under the ${money(cap)} tier cap.`
            : ''
  const canSubmit = !busy && !busyCompound && parsed >= MIN_DEPOSIT_USDT && (room == null || parsed <= room)
  const canCompound = !busy && !busyCompound && compoundAmount >= 1

  if (!live || investment.id == null) return null

  if (room === 0) {
    return (
      <section className="plan-card relative rounded-[1.6rem] border p-4 sm:p-5" style={planThemeStyle(theme)}>
        <div className="relative flex items-start gap-3">
          <span className="plan-inset flex size-10 shrink-0 items-center justify-center rounded-xl border plan-accent">
            <PlusCircle size={17} aria-hidden="true" />
          </span>
          <div>
            <p className="plan-accent text-[9px] font-bold uppercase tracking-[.18em]">Position funding</p>
            <h3 className="mt-1 text-sm font-semibold">At the tier cap</h3>
            <p className="plan-muted mt-1 text-xs leading-5">
              This position is at the {plan.name} cap of {money(cap)}. Choose a higher tier to add more principal.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {atCapTarget ? (
                <Link
                  href={planDepositHref(atCapTarget)}
                  onClick={() => rememberPendingPlan(atCapTarget)}
                  className="plan-cta inline-flex min-h-9 items-center rounded-lg px-3 text-[11px] font-semibold"
                >
                  Open {atCapTarget.name}
                </Link>
              ) : (
                <Link href="/plans" className="plan-inset plan-muted inline-flex min-h-9 items-center rounded-lg border px-3 text-[11px] font-semibold">
                  See all tiers
                </Link>
              )}
            </div>
          </div>
        </div>
      </section>
    )
  }

  async function submit() {
    if (!canSubmit || investment.id == null) return
    setBusy(true)
    setError('')
    setMessage('')
    try {
      const result = await topUpInvestment(investment.id, Math.round(parsed * 100))
      if (!result) {
        setError('Top-ups are not enabled on this ledger yet.')
        return
      }
      if (result.success === false) {
        setError(result.message ?? 'The ledger did not accept this top-up.')
        return
      }
      const nextPrincipal = principal + parsed
      setMessage(result.message ?? `Top-up accepted. New principal ${money(nextPrincipal)}.`)
      setAmount('')
      onUpdated?.(nextPrincipal)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to top up this position.')
    } finally {
      setBusy(false)
    }
  }

  async function compound() {
    if (!canCompound || investment.id == null) return
    setBusyCompound(true)
    setCompoundError('')
    setCompoundMessage('')
    try {
      const result = await topUpInvestment(investment.id, Math.round(compoundAmount * 100), 'accrued')
      if (!result) {
        setCompoundError('Compounding is not enabled on this ledger yet.')
        return
      }
      if (result.success === false) {
        setCompoundError(result.message ?? 'The ledger did not accept this compound.')
        return
      }
      const nextPrincipal = principal + compoundAmount
      const nextAccrued = Math.max(0, accrued - compoundAmount)
      setCompoundMessage(result.message ?? `Compounded ${money(compoundAmount)}. New principal ${money(nextPrincipal)}.`)
      onCompounded?.(nextPrincipal, nextAccrued)
    } catch (cause) {
      setCompoundError(cause instanceof Error ? cause.message : 'Unable to compound accrued yield.')
    } finally {
      setBusyCompound(false)
    }
  }

  return (
    <section className="plan-card relative rounded-[1.6rem] border p-4 sm:p-5" style={planThemeStyle(theme)} aria-labelledby={`top-up-${investment.id}`}>
      <div className="relative flex items-start gap-3">
        <span className="plan-inset flex size-10 shrink-0 items-center justify-center rounded-xl border plan-accent">
          <PlusCircle size={17} aria-hidden="true" />
        </span>
        <div>
          <p className="plan-accent text-[9px] font-bold uppercase tracking-[.18em]">Position funding</p>
          <h3 id={`top-up-${investment.id}`} className="mt-1 text-sm font-semibold">Top up this position</h3>
          <p className="plan-muted mt-1 max-w-md text-xs leading-5">
            Add principal to the active position at the same {dailyPercent.toFixed(2)}%/day rate. No second deposit or new plan needed.
          </p>
        </div>
      </div>

      {accrued > 0 && (
        <div className="plan-inset relative mt-4 rounded-xl border px-3 py-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="plan-muted text-[9px] font-bold uppercase tracking-[.12em]">Compound accrued yield</p>
              <p className="plan-accent mt-1 text-xl font-semibold tabular-nums">{compoundAmount >= 1 ? money(compoundAmount) : '—'}</p>
              <p className="plan-muted mt-1 max-w-md text-[10px] leading-4">
                {compoundAmount >= 1
                  ? `Roll ${money(compoundAmount)} of ${money(accrued)} accrued interest into principal. Same rate, same maturity.`
                  : `You have ${money(accrued)} in accrued interest.`}
                {room != null && accrued > room ? ` Capped by ${money(room)} of tier room.` : ''}
              </p>
            </div>
            <button
              type="button"
              disabled={!canCompound}
              onClick={() => void compound()}
              className="plan-cta inline-flex min-h-10 items-center justify-center rounded-xl px-4 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-60"
            >
              {busyCompound ? 'Compounding…' : compoundAmount >= 1 ? `Compound ${money(compoundAmount)}` : 'Compound'}
            </button>
          </div>
          {compoundAmount < 1 && (
            <p className="plan-muted mt-2 text-[10px]">
              {room != null && room < 1 ? 'This position is at its tier cap. Open a new position to keep earning.' : 'Accrued yield is below the 1 USDT minimum.'}
            </p>
          )}
        </div>
      )}

      <div className="relative mt-4 grid gap-3 sm:grid-cols-2">
        <div className="plan-inset rounded-xl border px-3 py-3">
          <label className="block">
            <span className="plan-muted text-[9px] font-bold uppercase tracking-[.12em]">Amount to add</span>
            <div className="mt-1.5 flex gap-2">
              <input
                type="number"
                inputMode="decimal"
                min={MIN_DEPOSIT_USDT}
                max={room ?? undefined}
                step="1"
                value={amount}
                disabled={busy}
                onChange={(event) => setAmount(event.target.value)}
                placeholder={`${MIN_DEPOSIT_USDT}`}
                className="min-w-0 flex-1 rounded-lg border border-white/10 bg-white/[.055] px-2.5 py-2 text-xs font-semibold text-[#F3F6F2] outline-none focus:border-[#C7A566]"
              />
              <button
                type="button"
                disabled={busy || room == null}
                onClick={() => setAmount(room != null ? String(room) : '')}
                className="plan-inset plan-muted rounded-lg border px-2.5 py-2 text-[10px] font-semibold disabled:opacity-50"
              >
                Max
              </button>
            </div>
          </label>
          <div className="plan-muted mt-3 flex items-center justify-between gap-2 text-[10px]">
            <span>Current principal</span>
            <span className="font-semibold">{money(principal)}</span>
          </div>
          <div className="plan-muted mt-1 flex items-center justify-between gap-2 text-[10px]">
            <span>Tier cap</span>
            <span className="font-semibold">{cap > 0 ? money(cap) : 'No cap'}</span>
          </div>
          <div className="plan-muted mt-1 flex items-center justify-between gap-2 text-[10px]">
            <span>Room left</span>
            <span className="font-semibold">{room == null ? 'No cap' : money(room)}</span>
          </div>
        </div>

        <div className="plan-inset rounded-xl border px-3 py-3">
          <p className="plan-muted text-[9px] font-bold uppercase tracking-[.12em]">After top-up</p>
          <p className="plan-accent mt-1 text-xl font-semibold tabular-nums">{money(principal + (Number.isFinite(parsed) ? parsed : 0))}</p>
          <p className="plan-muted mt-1 text-[10px] leading-4">
            Same rate: {dailyPercent.toFixed(2)}%/day. Adds about {money((Number.isFinite(parsed) ? parsed : 0) * (dailyPercent / 100))} in daily interest.
          </p>
          <button
            type="button"
            disabled={!canSubmit}
            onClick={() => void submit()}
            className="plan-cta mt-3 inline-flex min-h-10 w-full items-center justify-center rounded-xl px-3 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-60"
          >
            {busy ? 'Adding…' : 'Add to position'}
          </button>
        </div>
      </div>

      {boundary && (
        <div className="plan-inset relative mt-3 rounded-xl border border-[#C7A566]/40 bg-[#C7A566]/10 px-3 py-3" role="alert">
          <p className="text-[11px] leading-5 text-[#F3E4BE]">{boundary.message}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setAmount(String(room ?? 0))}
              className="plan-inset plan-muted inline-flex min-h-9 items-center rounded-lg border px-3 text-[11px] font-semibold"
            >
              Top up {money(room ?? 0)}
            </button>
            {boundary.nextPlan && (
              <Link
                href={planDepositHref(boundary.nextPlan, boundary.nextPlanAmount)}
                onClick={() => rememberPendingPlan(boundary.nextPlan!, boundary.nextPlanAmount)}
                className="plan-cta inline-flex min-h-9 items-center rounded-lg px-3 text-[11px] font-semibold"
              >
                Open {boundary.nextPlan.name} with {money(boundary.nextPlanAmount)}
              </Link>
            )}
          </div>
          {boundary.leftover > 0 && (
            <p className="mt-2 text-[10px] leading-4 text-[#F3E4BE]">
              {money(boundary.leftover)} will remain after that tier. The deposit page will suggest the next active tier for it.
            </p>
          )}
        </div>
      )}

      <div className="relative mt-3 min-h-5" aria-live="polite">
        {amountError && !boundary && <p role="alert" className="text-[11px] leading-5 text-rose-300">{amountError}</p>}
        {message && <p role="status" className="plan-accent text-[11px] leading-5">{message}</p>}
        {compoundMessage && <p role="status" className="plan-accent text-[11px] leading-5">{compoundMessage}</p>}
        {error && <p role="alert" className="text-[11px] leading-5 text-rose-300">{error}</p>}
        {compoundError && <p role="alert" className="text-[11px] leading-5 text-rose-300">{compoundError}</p>}
      </div>
    </section>
  )
}

export function LockBoostCard({
  investment,
  onExtended,
}: {
  investment: Investment
  onExtended?: (nextMaturityAt: string) => void
}) {
  const plan = investmentPlan(investment)
  const theme = planTheme(plan)
  const status = String(investment.status ?? 'active').toLowerCase()
  const maturityValue =
    investment.ends_at ?? investment.maturity_at ?? investment.matures_at ?? investment.maturity_date ?? investment.end_date
  const maturityMs = maturityValue ? toMs(maturityValue, 0) : 0
  const live =
    maturityMs > Date.now() &&
    status !== 'cancelled' &&
    status !== 'closed' &&
    status !== 'refunded' &&
    status !== 'matured'
  const [days, setDays] = useState<number>(LOCK_BOOST_EXTENSION_OPTIONS[LOCK_BOOST_EXTENSION_OPTIONS.length - 1])
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  if (!live || investment.id == null || plan.lock_boost_bps == null || Number(plan.lock_boost_bps) <= 0) return null

  const baseBps =
    investment.daily_rate_bps != null ? Number(investment.daily_rate_bps) : planDailyRate(plan) * 100
  const lockBonusBps = Number(plan.lock_boost_bps)
  const baseDailyPercent = baseBps / 100
  const boostedDailyPercent = lockBoostRateBps(baseBps, lockBonusBps) / 100
  const nextMaturity = maturityMs + days * 86_400_000
  const extensionInterest = Number(investment.principal ?? 0) * (boostedDailyPercent / 100) * days

  async function submit() {
    if (investment.id == null || busy) return
    setBusy(true)
    setError('')
    setMessage('')
    try {
      const result = await boostInvestmentLock(investment.id, days)
      if (!result) {
        setError('Lock boost is not enabled on this ledger yet.')
        return
      }
      if (result.success === false) {
        setError(result.message ?? 'The ledger did not accept the lock boost.')
        return
      }
      const next = result.new_maturity_at ?? new Date(nextMaturity).toISOString()
      setMessage(result.message ?? `Term extended by ${days} days. New maturity ${date(nextMaturity)}.`)
      onExtended?.(next)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to extend this term.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="plan-card relative rounded-[1.6rem] border p-4 sm:p-5" style={planThemeStyle(theme)} aria-labelledby={`lock-boost-${investment.id}`}>
      <div className="relative flex items-start gap-3">
        <span className="plan-inset flex size-10 shrink-0 items-center justify-center rounded-xl border plan-accent">
          <Lock size={17} aria-hidden="true" />
        </span>
        <div>
          <p className="plan-accent text-[9px] font-bold uppercase tracking-[.18em]">Commitment boost</p>
          <h3 id={`lock-boost-${investment.id}`} className="mt-1 text-sm font-semibold">Lock boost</h3>
          <p className="plan-muted mt-1 max-w-md text-xs leading-5">
            Voluntarily extend this term mid-flight. The extension earns +{(lockBonusBps / 100).toFixed(2)}%/day; your current term stays unchanged.
          </p>
        </div>
      </div>

      <div className="relative mt-4 grid gap-3 sm:grid-cols-2">
        <div className="plan-inset rounded-xl border px-3 py-3">
          <label className="block">
            <span className="plan-muted text-[9px] font-bold uppercase tracking-[.12em]">Extension</span>
            <select
              value={days}
              disabled={busy}
              onChange={(event) => setDays(Number(event.target.value))}
              className="mt-1.5 w-full rounded-lg border border-white/10 bg-white/[.055] px-2.5 py-2 text-xs font-semibold text-[#F3F6F2] outline-none focus:border-[#C7A566]"
            >
              {LOCK_BOOST_EXTENSION_OPTIONS.map((option) => (
                <option key={option} value={option}>{option} days</option>
              ))}
            </select>
          </label>
          <div className="plan-muted mt-3 flex items-center justify-between gap-2 text-[10px]">
            <span>Current rate</span>
            <span className="font-semibold">{baseDailyPercent.toFixed(2)}%/day</span>
          </div>
          <div className="plan-muted mt-1 flex items-center justify-between gap-2 text-[10px]">
            <span>Extension rate</span>
            <span className="plan-accent font-semibold">{boostedDailyPercent.toFixed(2)}%/day</span>
          </div>
        </div>

        <div className="plan-inset rounded-xl border px-3 py-3">
          <p className="plan-muted text-[9px] font-bold uppercase tracking-[.12em]">New maturity</p>
          <p className="plan-accent mt-1 text-sm font-semibold">{date(nextMaturity)}</p>
          <p className="plan-muted mt-2 text-[10px] leading-4">
            Estimated extra interest: {money(extensionInterest)} over {days} days.
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={() => void submit()}
            className="plan-cta mt-3 inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-semibold disabled:cursor-wait disabled:opacity-60"
          >
            <CalendarPlus size={13} aria-hidden="true" />
            {busy ? 'Extending…' : `Extend by ${days} days`}
          </button>
        </div>
      </div>

      <div className="relative mt-3 min-h-5" aria-live="polite">
        {message && <p role="status" className="plan-accent text-[11px] leading-5">{message}</p>}
        {error && <p role="alert" className="text-[11px] leading-5 text-rose-300">{error}</p>}
      </div>
    </section>
  )
}

export function TierMigrationNotice({
  investment,
  onMigrated,
}: {
  investment: Investment
  onMigrated?: (target: Plan) => void
}) {
  const investmentId = investment.id
  const plan = investmentPlan(investment)
  const cap = planMaximum(plan)
  const currentValue = investmentCurrentValue(investment)
  const projectedValue = investmentProjectedValue(investment)
  const crossed = cap > 0 && currentValue > cap
  const projectedCross = cap > 0 && !crossed && projectedValue > cap
  const { data: catalogue, isLoading: plansLoading } = useSWR(PLANS_KEY, getPlans, antiThrottleSwrConfig)
  const targetValue = crossed ? currentValue : projectedValue
  const target = cap > 0 ? nextPlanForValue(catalogue?.plans ?? [], plan, targetValue) : null
  const targetFits = target ? planFitsAmount(target, targetValue) : false
  const targetMinimum = target ? planMinimum(target) : 0
  const targetMaximum = target ? planMaximum(target) : 0
  const topUpGap = target && !targetFits && targetMinimum > targetValue ? targetMinimum - targetValue : 0
  const capOverflow = target && !targetFits && targetMaximum > 0 && targetValue > targetMaximum ? targetValue - targetMaximum : 0
  const targetCanMigrate = Boolean(target && Number(target.id) > 0 && targetFits)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [autoStarted, setAutoStarted] = useState(false)
  const [migrated, setMigrated] = useState(false)
  const autoKey = investmentId != null && target?.id != null ? `madallion-tier-migration-${investmentId}-${target.id}` : ''

  async function migrate(automatic = false) {
    if (investmentId == null || target?.id == null || Number(target.id) <= 0) return
    setBusy(true)
    setError('')
    setMessage('')
    try {
      const result = await migrateInvestmentTier(investmentId, target.id)
      if (!result) {
        setError('Unable to migrate this tier right now. The position may not be eligible yet.')
        return
      }
      if (result.success === false || result.status === 'failed') {
        setError(result.message ?? 'The ledger did not accept the tier migration.')
        return
      }
      setMigrated(true)
      setMessage(
        automatic
          ? `Your ${plan.name} position crossed its ${money(cap)} cap. It is now queued for ${target.name}.`
          : result.message ?? `Migration recorded. This investment now sits in ${target.name}.`,
      )
      onMigrated?.(target)
    } catch (cause) {
      setError(memberSafeError(cause, 'Unable to migrate this investment.'))
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    if (!crossed || !targetCanMigrate || !autoKey || autoStarted) return
    try {
      if (window.sessionStorage.getItem(autoKey)) return
      window.sessionStorage.setItem(autoKey, '1')
    } catch {}
    setAutoStarted(true)
    void migrate(true)
  }, [crossed, targetCanMigrate, autoKey, autoStarted])

  if (!crossed && !projectedCross) return null

  return (
    <section className="relative overflow-hidden rounded-[1.4rem] border border-[#C7A566]/35 bg-[#0B2B23] p-4 text-[#EAF2ED]" aria-live="polite">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-[9px] font-bold uppercase tracking-[.18em] text-[#C7A566]">
            {crossed ? 'Tier cap crossed' : 'Tier cap projected'}
          </p>
          <h3 className="mt-1 text-sm font-semibold">
            {crossed ? `Moving this position beyond ${plan.name}` : `${plan.name} may need a higher tier at maturity`}
          </h3>
          <p className="mt-1 max-w-2xl text-xs leading-5 text-[#A8C7B8]">
            {crossed
              ? `This position is now ${money(currentValue)}, above the ${money(cap)} ${plan.name} cap.`
              : `At maturity this position is projected to reach ${money(projectedValue)}, above the ${money(cap)} ${plan.name} cap.`}
            {target
              ? targetFits
                ? ` ${target.name} is the next tier that can hold it (${money(targetMinimum)}${targetMaximum ? `–${money(targetMaximum)}` : '+'}).`
                : topUpGap > 0
                  ? ` ${target.name} is the next tier, but it starts at ${money(targetMinimum)}. Top up ${money(topUpGap)} to reach it, or keep this position under review.`
                  : capOverflow > 0
                    ? ` ${target.name} caps at ${money(targetMaximum)}. The extra ${money(capOverflow)} needs a higher tier or support review.`
                    : ` ${target.name} cannot absorb this value yet, so support will review it.`
              : plansLoading
                ? ' Loading the next active tier…'
                : ' No higher active tier can hold this value yet, so support will review it.'}
          </p>
        </div>
        <span className="shrink-0 rounded-full border border-[#C7A566]/30 bg-[#C7A566]/10 px-2.5 py-1 text-[10px] font-semibold text-[#E7D3A1]">
          {crossed ? (migrated ? 'Migrated' : busy ? 'Migrating' : targetCanMigrate ? 'Auto-migrating' : 'Review needed') : 'Monitor'}
        </span>
      </div>

      <div className="mt-3 grid gap-2 sm:grid-cols-3">
        <div className="rounded-xl border border-white/10 bg-white/[.04] px-3 py-2">
          <p className="text-[9px] font-bold uppercase tracking-[.12em] text-[#94A69D]">Current value</p>
          <p className="mt-1 text-xs font-semibold">{money(currentValue)}</p>
        </div>
        <div className="rounded-xl border border-white/10 bg-white/[.04] px-3 py-2">
          <p className="text-[9px] font-bold uppercase tracking-[.12em] text-[#94A69D]">Tier cap</p>
          <p className="mt-1 text-xs font-semibold">{money(cap)}</p>
        </div>
        <div className="rounded-xl border border-white/10 bg-white/[.04] px-3 py-2">
          <p className="text-[9px] font-bold uppercase tracking-[.12em] text-[#94A69D]">Next tier</p>
          <p className="mt-1 text-xs font-semibold">{target?.name ?? (plansLoading ? 'Loading…' : 'Support review')}</p>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        {crossed && target && targetCanMigrate && !migrated && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void migrate(false)}
            className="inline-flex min-h-9 items-center gap-2 rounded-lg bg-[#C7A566] px-3 text-[11px] font-bold text-[#171208] disabled:cursor-wait disabled:opacity-60"
          >
            {busy ? 'Migrating…' : error ? 'Retry migration' : `Queue ${target.name} migration`}
          </button>
        )}
        {crossed && topUpGap > 0 && target && (
          <Link
            href={`/dashboard/investments#investment-${investmentId}`}
            className="inline-flex min-h-9 items-center rounded-lg border border-[#C7A566]/40 px-3 text-[11px] font-semibold text-[#E7D3A1]"
          >
            Top up {money(topUpGap)} to reach {target.name}
          </Link>
        )}
        {(capOverflow > 0 || !target) && !plansLoading && (
          <Link
            href="/plans"
            className="inline-flex min-h-9 items-center rounded-lg border border-white/15 px-3 text-[11px] font-semibold text-[#EAF2ED]"
          >
            See all tiers
          </Link>
        )}
      </div>
      {message && <p role="status" className="mt-2 text-[11px] leading-5 text-[#E7D3A1]">{message}</p>}
      {error && <p role="alert" className="mt-2 text-[11px] leading-5 text-rose-300">{error}</p>}
    </section>
  )
}

export function PortfolioSummary({ investments }: { investments: Investment[] }) {
  const live = investments.filter(
    (item) => !/settled|completed|closed|paid|matured|refunded|cancelled/.test(String(item.status ?? '').toLowerCase()),
  )
  const principal = live.reduce((sum, item) => sum + Number(item.principal ?? 0), 0)
  const accrued = live.reduce((sum, item) => sum + Number(item.net_accrued_total ?? item.accrued_total ?? 0), 0)
  const dates = live.map((item) => item.maturity_at ?? item.ends_at ?? item.matures_at ?? item.maturity_date ?? item.end_date).filter(Boolean)
  const nextMaturity = dates.map((value) => toMs(value, 0)).filter((value) => value > 0).sort((a, b) => a - b)[0]
  const nextPayouts = live.map((item) => (item as any).next_payout_at ?? (item as any).next_payout_date).filter(Boolean)
  const nextPayout = nextPayouts.map((value) => toMs(value, 0)).filter((value) => value > 0).sort((a, b) => a - b)[0]
  const weightedApy = live.reduce((sum, item) => {
    const itemPrincipal = Number(item.principal ?? 0)
    const dailyPercent = item.daily_rate_bps != null ? Number(item.daily_rate_bps) / 100 : planDailyRate(item.plan)
    if (itemPrincipal <= 0 || dailyPercent <= 0 || !Number.isFinite(dailyPercent)) return sum
    const dailyRate = dailyPercent / 100
    const growthMode = item.rollover_mode === 'growth' && item.rollover_enabled !== false
    const compounds = growthMode || Boolean(item.auto_compound_enabled ?? item.auto_compound ?? false)
    const apy = (compounds ? Math.pow(1 + dailyRate, 365) - 1 : dailyRate * 365) * 100
    return Number.isFinite(apy) ? sum + apy * itemPrincipal : sum
  }, 0)
  const rateWeightedPrincipal = live.reduce((sum, item) => {
    const dailyPercent = item.daily_rate_bps != null ? Number(item.daily_rate_bps) / 100 : planDailyRate(item.plan)
    return Number.isFinite(dailyPercent) && dailyPercent > 0 ? sum + Number(item.principal ?? 0) : sum
  }, 0)
  const effectiveApy = rateWeightedPrincipal > 0 ? weightedApy / rateWeightedPrincipal : null
  return (
    <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5" aria-label="Portfolio summary">
      <SummaryMetric label="Principal held" numeric={principal} format={money} />
      <SummaryMetric label="Accrued · unpaid" numeric={accrued} format={money} />
      <SummaryMetric label="Next payout" value={nextPayout ? date(nextPayout) : 'Not scheduled'} />
      <SummaryMetric label="Next maturity" value={nextMaturity ? date(nextMaturity) : 'Not scheduled'} />
      <SummaryMetric
        label="Illustrative effective APY"
        numeric={effectiveApy ?? undefined}
        value={effectiveApy == null ? 'Rate unavailable' : undefined}
        format={(n) => `${n.toLocaleString('en-US', { maximumFractionDigits: 2 })}%`}
      />
    </section>
  )
}

function SummaryMetric({ label, value, numeric, format }: { label: string; value?: string; numeric?: number; format?: (value: number) => string }) {
  return <div className="rounded-2xl border border-white/10 soft-3d-dark p-4"><p className="text-xs text-[#8eaea0]">{label}</p><p className="mt-2 text-lg font-semibold text-white">{numeric != null ? <AnimatedNumber value={numeric} format={format ?? money} /> : value}</p></div>
}

export function InvestmentProgress() {
  const { data, error, isLoading } = useSWR('my-investments', getMyInvestments)
  if (isLoading) return <p className="text-sm text-[#789589]">Loading active plans…</p>
  if (error) return <p className="text-sm text-[#ffb19d]">Investment data is temporarily unavailable.</p>
  const items = data ?? []
  if (!items.length)
    return (
      <p className="rounded-2xl border border-dashed border-white/10 p-6 text-sm text-[#789589]">
        Your subscribed plans will appear here after you fund one.
      </p>
    )
  return (
    <div className="space-y-4">
      {items.map((investment, index) => (
        <MaturityProgressBar key={investment.id ?? index} investment={investment} />
      ))}
    </div>
  )
}

export { PlanCalculator } from './plan-calculator'

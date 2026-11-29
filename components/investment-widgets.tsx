'use client'

import Link from 'next/link'
import useSWR from 'swr'
import { useEffect, useMemo, useState } from 'react'
import { RotateCw } from 'lucide-react'
import { getXanoSession } from '@/lib/xano-auth'
import { clearPendingPlan, getPendingPlan, planDepositHref, type PendingPlan } from '@/lib/plan-links'
import { memberSafeError } from '@/lib/member-routes'
import { getAutoRollover, setAutoRollover } from '@/lib/investment-controls-api'
import { planTheme, planThemeStyle } from '@/lib/plan-theme'
import { antiThrottleSwrConfig } from '@/lib/swr'
import { markCurrentInvestorReferralQualified } from '@/lib/referral-local'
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

const money = (n: unknown) => `₦${Number(n || 0).toLocaleString('en-NG', { maximumFractionDigits: 0 })}`
const date = (v: any) => (v ? new Date(Number(v) < 1e12 ? Number(v) * 1000 : v).toLocaleDateString('en-NG') : '—')
const toMs = (value: unknown, fallback: number) => {
  const numeric = Number(value)
  if (Number.isFinite(numeric) && numeric > 0) return numeric < 1e12 ? numeric * 1000 : numeric
  if (typeof value === 'string' && value.trim()) {
    const parsed = Date.parse(value)
    if (Number.isFinite(parsed)) return parsed
  }
  return fallback
}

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
    currency: String(row.currency ?? plan.currency ?? 'NGN'),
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
  const [session, setSession] = useState<{ authenticated: boolean; cacheKey: string } | null>(null)
  const [pendingPlan, setPendingPlan] = useState<PendingPlan | null>(null)
  const [activating, setActivating] = useState(false)
  const [activationError, setActivationError] = useState('')
  const [activationMessage, setActivationMessage] = useState('')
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
  const { data: catalogue } = useSWR(PLANS_KEY, getPlans, { ...antiThrottleSwrConfig, revalidateOnFocus: false })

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
  const canActivate = pendingPlan != null && walletBalance >= pendingPlan.principal

  async function activatePlan() {
    if (!pendingPlan || activating) return
    setActivating(true)
    setActivationError('')
    setActivationMessage('')
    try {
      const result = await createInvestment({
        plan_id: pendingPlan.plan_id,
        principal: Math.round(pendingPlan.principal * 100),
        currency: pendingPlan.currency,
        rollover_enabled: true,
        rollover_mode: 'both',
      })
      if (!result) throw new Error('The investment route is not available yet.')
      clearPendingPlan()
      markCurrentInvestorReferralQualified()
      const plan = catalogue?.plans.find((item) => Number(item.id) === pendingPlan.plan_id) ?? {
        id: pendingPlan.plan_id,
        name: pendingPlan.plan_name,
        duration_days: 0,
      }
      setShareInvestment(shareInvestmentFrom(result, plan, pendingPlan.principal))
      setPendingPlan(null)
      await mutate()
      setActivationMessage(`${pendingPlan.plan_name} is active. Maturity progress is now tracking.`)
    } catch (cause) {
      setActivationError(memberSafeError(cause, 'Unable to activate this plan. Please try again.'))
    } finally {
      setActivating(false)
    }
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
          <p className="max-w-md">{rateLimited ? 'The ledger is receiving too many requests. Wait a moment, then retry.' : 'Investment progress is temporarily unavailable. Your progress has not been changed.'}</p>
          <button
            type="button"
            onClick={() => void mutate()}
            disabled={isValidating}
            className="rounded-xl border border-rose-200 bg-white px-4 py-2 font-semibold text-rose-800 transition hover:bg-rose-100 disabled:cursor-wait disabled:opacity-60"
          >
            {isValidating ? 'Retrying…' : 'Retry'}
          </button>
        </div>
      ) : active.length ? (
        <div className="mt-5 grid gap-4">
          {active.slice(0, 3).map((investment, index) => (
            <MaturityProgressBar key={investment.id ?? index} investment={investment} variant="light" />
          ))}
        </div>
      ) : pendingPlan ? (
        <div className="mt-5 rounded-2xl border border-[#d7e8c9] bg-[#f1f9ea] px-4 py-5">
          <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#2f7a4a]">Plan selected</p>
          <h3 className="mt-1 text-base font-semibold text-[#0b4537]">{pendingPlan.plan_name}</h3>
          <p className="mt-2 text-sm leading-6 text-[#315b3d]">
            {canActivate
              ? `Your wallet has the ${money(pendingPlan.principal)} needed. Activate the plan to start the maturity clock.`
              : `We are waiting for your ${money(pendingPlan.principal)} deposit to clear. Once your wallet balance covers it, activate the plan here.`}
          </p>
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
          {activationError && <p role="alert" className="mt-3 text-sm text-rose-700">{activationError}</p>}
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

export function MaturityProgressBar({
  investment,
  variant = 'dark',
}: {
  investment: Investment
  variant?: 'dark' | 'light'
}) {
  const plan: Plan = investment.plan ?? { name: investment.plan_name ?? 'Investment', duration_days: 30 }
  const principal = Number(investment.principal ?? 0)
  const now = Date.now()
  const cohortStart = investment.scheduled_start_at ?? investment.cohort_start_at
  const startValue = cohortStart ?? investment.started_at ?? investment.start_date ?? investment.created_at
  const hasStart = startValue != null
  const startMs = toMs(startValue, now)
  const durationDays = Math.max(1, Number(plan.duration_days ?? 30) || 30)
  const maturityDate =
    investment.ends_at ?? investment.maturity_at ?? investment.matures_at ?? investment.maturity_date ?? investment.end_date
  const endMs = maturityDate ? toMs(maturityDate, startMs + durationDays * 86_400_000) : startMs + durationDays * 86_400_000
  const totalMs = Math.max(86_400_000, endMs - startMs)
  const scheduled = startMs > now
  const elapsedMs = scheduled ? 0 : Math.max(0, Math.min(totalMs, now - startMs))
  const computedPercent = Math.min(100, Math.round((elapsedMs / totalMs) * 100))
  const apiProgress = Number(investment.progress)
  const percent = scheduled
    ? 0
    : Number.isFinite(apiProgress) && apiProgress >= 0
      ? Math.min(100, Math.round(apiProgress <= 1 ? apiProgress * 100 : apiProgress))
      : hasStart ? computedPercent : 0
  const daysLeft = Math.max(0, Math.ceil((endMs - now) / 86_400_000))
  const daysUntilStart = Math.max(0, Math.ceil((startMs - now) / 86_400_000))
  const daysElapsed = Math.floor(elapsedMs / 86_400_000)
  const dailyPercent = investment.daily_rate_bps != null
    ? Number(investment.daily_rate_bps) / 100
    : planDailyRate(plan)
  const totalDays = Math.max(1, Math.round(totalMs / 86_400_000))
  const accrued = investment.net_accrued_total ?? investment.accrued_total
  const earnedToday = investment.earned_today
  const projected = Number.isFinite(dailyPercent) ? Math.round(principal * (dailyPercent / 100) * totalDays) : null
  const matured = !scheduled && (now >= endMs || percent >= 100)
  const planLabel = investment.plan_name ?? plan.name ?? (investment.plan_id ? `Plan #${investment.plan_id}` : 'Investment')
  const theme = planTheme(plan)
  const rollover = investment.rollover_enabled
  const milestone = matured ? 'Maturity reached' : percent >= 75 ? 'Final quarter' : percent >= 50 ? 'Halfway' : percent >= 25 ? 'Building momentum' : 'Early stage'
  const statusText = scheduled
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
          <p className="mt-1 text-xs font-semibold">{daysElapsed} of {totalDays} days</p>
        </div>
        <div className="plan-inset rounded-xl border px-3 py-2.5">
          <p className="plan-muted text-[9px] font-bold uppercase tracking-[.12em]">{matured ? 'Matured' : scheduled ? 'Starts in' : 'Remaining'}</p>
          <p className="mt-1 text-xs font-semibold">{matured ? 'Now' : scheduled ? `${daysUntilStart} days` : `${daysLeft} days`}</p>
        </div>
        <div className="plan-inset rounded-xl border px-3 py-2.5">
          <p className="plan-muted text-[9px] font-bold uppercase tracking-[.12em]">{scheduled ? 'Daily earnings' : earnedToday == null ? 'Illustrative / day' : 'Today · ledger'}</p>
          <p className="mt-1 text-xs font-semibold">
            {scheduled ? 'At cohort start' : earnedToday == null ? money(Math.round(principal * (dailyPercent / 100))) : money(Number(earnedToday))}
          </p>
        </div>
        <div className="plan-inset rounded-xl border px-3 py-2.5">
          <p className="plan-muted text-[9px] font-bold uppercase tracking-[.12em]">Accrued · ledger</p>
          <p className="plan-accent mt-1 text-xs font-semibold">{accrued == null ? 'Pending' : money(Number(accrued))}</p>
        </div>
      </div>

      <div className="plan-rule relative mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-t pt-3 text-[10px] plan-muted">
        <span className="plan-accent font-semibold">
          {rollover == null ? 'Auto-roll preference pending' : `Auto-roll ${rollover ? 'on' : 'off'}`}
        </span>
        <span>{milestone}</span>
        <span>Illustrative at maturity: {projected == null ? 'Pending' : money(principal + projected)}</span>
        {investment.withdrawal_window_ends_at != null && <span>Withdrawal window ends {date(investment.withdrawal_window_ends_at)}</span>}
        {investment.fee_total != null && <span>Fees {money(Number(investment.fee_total))}</span>}
      </div>
    </article>
  )
}

export function AutoRolloverToggle({
  investment,
  onChange,
}: {
  investment: Investment
  onChange?: (enabled: boolean) => void
}) {
  const investmentId = investment.id
  const initial = typeof investment.rollover_enabled === 'boolean' ? investment.rollover_enabled : null
  const [enabled, setEnabled] = useState<boolean | null>(initial)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const theme = planTheme(investment.plan ?? { name: investment.plan_name ?? 'Investment', duration_days: 30 })
  const { data: remote } = useSWR(
    investmentId != null ? `rollover-${investmentId}` : null,
    () => getAutoRollover(investmentId!),
    { revalidateOnFocus: false },
  )

  useEffect(() => {
    if (typeof remote?.rollover_enabled === 'boolean') setEnabled(remote.rollover_enabled)
  }, [remote?.rollover_enabled])

  if (investmentId == null) return null

  async function toggleRollover() {
    const next = !(enabled ?? false)
    setBusy(true)
    setError('')
    setMessage('')
    try {
      const saved = await setAutoRollover(investmentId!, next)
      if (!saved) {
        setError('The ledger could not save the auto-roll preference. Nothing was changed.')
        return
      }
      if (saved.success === false) {
        setError('The ledger did not accept the auto-roll preference.')
        return
      }
      const savedValue = saved.rollover_enabled ?? next
      setEnabled(savedValue)
      onChange?.(savedValue)
      const mode = saved.rollover_mode ?? remote?.rollover_mode
      setMessage(
        savedValue
          ? mode === 'principal_only'
            ? 'Auto-roll is on. Principal renews and interest returns to your wallet.'
            : 'Auto-roll is on. Principal and interest renew at maturity.'
          : 'Auto-roll is off. Funds return to your wallet at maturity.',
      )
    } catch (cause) {
      setError(memberSafeError(cause, 'Unable to save the auto-roll preference.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="plan-card relative flex flex-col gap-4 rounded-[1.6rem] border p-4 sm:flex-row sm:items-center sm:justify-between" style={planThemeStyle(theme)}>
      <div className="relative flex items-start gap-3">
        <span className="plan-inset flex size-10 shrink-0 items-center justify-center rounded-xl border plan-accent">
          <RotateCw size={17} aria-hidden="true" />
        </span>
        <div>
          <p className="plan-accent text-[9px] font-bold uppercase tracking-[.18em]">Maturity instruction</p>
          <p className="mt-1 text-sm font-semibold">Auto-rollover</p>
          <p className="plan-muted mt-1 max-w-md text-xs leading-5">
            {enabled == null
              ? 'The ledger has not reported your rollover preference yet.'
              : enabled
                ? remote?.rollover_mode === 'principal_only'
                  ? 'On — principal renews into the same plan; interest returns to your wallet.'
                  : 'On — principal and interest renew into the same plan at maturity.'
                : 'Off — principal and interest return to your wallet at maturity.'}
          </p>
        </div>
      </div>

      <div className="relative flex flex-col items-stretch gap-2 sm:items-end">
        <button
          type="button"
          role="switch"
          aria-checked={Boolean(enabled)}
          aria-label={`Auto-rollover is ${enabled ? 'on' : 'off'}. Turn ${enabled ? 'off' : 'on'}.`}
          disabled={busy}
          onClick={() => void toggleRollover()}
          className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-xs font-semibold transition disabled:cursor-wait disabled:opacity-60 ${enabled ? 'plan-cta' : 'plan-inset plan-muted border'}`}
        >
          <span className={`relative inline-flex h-5 w-9 rounded-full transition ${enabled ? 'bg-black/20' : 'bg-white/15'}`} aria-hidden="true">
            <span className={`absolute top-0.5 size-4 rounded-full bg-current transition-transform ${enabled ? 'translate-x-4' : 'translate-x-0.5'}`} />
          </span>
          {busy ? 'Saving…' : enabled ? 'Auto-roll on' : 'Auto-roll off'}
        </button>
        {message && <p role="status" className="text-[10px] plan-accent">{message}</p>}
        {error && <p role="alert" className="max-w-xs text-[10px] text-rose-300">{error}</p>}
      </div>
    </div>
  )
}

export function PortfolioSummary({ investments }: { investments: Investment[] }) {
  const principal = investments.reduce((sum, item) => sum + Number(item.principal ?? 0), 0)
  const accrued = investments.reduce((sum, item) => sum + Number(item.net_accrued_total ?? item.accrued_total ?? 0), 0)
  const dates = investments.map((item) => item.maturity_at ?? item.ends_at ?? item.matures_at ?? item.maturity_date ?? item.end_date).filter(Boolean)
  const nextMaturity = dates.map((value) => toMs(value, 0)).filter((value) => value > 0).sort((a, b) => a - b)[0]
  const nextPayouts = investments.map((item) => (item as any).next_payout_at ?? (item as any).next_payout_date).filter(Boolean)
  const nextPayout = nextPayouts.map((value) => toMs(value, 0)).filter((value) => value > 0).sort((a, b) => a - b)[0]
  const weightedApy = investments.reduce((sum, item) => {
    const itemPrincipal = Number(item.principal ?? 0)
    const dailyPercent = item.daily_rate_bps != null ? Number(item.daily_rate_bps) / 100 : planDailyRate(item.plan)
    if (itemPrincipal <= 0 || dailyPercent <= 0 || !Number.isFinite(dailyPercent)) return sum
    const dailyRate = dailyPercent / 100
    const compounds = Boolean(item.auto_compound_enabled ?? item.auto_compound ?? false)
    const apy = (compounds ? Math.pow(1 + dailyRate, 365) - 1 : dailyRate * 365) * 100
    return Number.isFinite(apy) ? sum + apy * itemPrincipal : sum
  }, 0)
  const rateWeightedPrincipal = investments.reduce((sum, item) => {
    const dailyPercent = item.daily_rate_bps != null ? Number(item.daily_rate_bps) / 100 : planDailyRate(item.plan)
    return Number.isFinite(dailyPercent) && dailyPercent > 0 ? sum + Number(item.principal ?? 0) : sum
  }, 0)
  const effectiveApy = rateWeightedPrincipal > 0 ? weightedApy / rateWeightedPrincipal : null
  return (
    <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5" aria-label="Portfolio summary">
      <SummaryMetric label="Principal" value={money(principal)} />
      <SummaryMetric label="Accrued to date · ledger" value={money(accrued)} />
      <SummaryMetric label="Next payout" value={nextPayout ? date(nextPayout) : 'Not scheduled'} />
      <SummaryMetric label="Next maturity" value={nextMaturity ? date(nextMaturity) : 'Not scheduled'} />
      <SummaryMetric label="Illustrative effective APY" value={effectiveApy == null ? 'Rate unavailable' : `${effectiveApy.toLocaleString('en-NG', { maximumFractionDigits: 2 })}%`} />
    </section>
  )
}

function SummaryMetric({ label, value }: { label: string; value: string }) {
  return <div className="rounded-2xl border border-white/10 soft-3d-dark p-4"><p className="text-xs text-[#8eaea0]">{label}</p><p className="mt-2 text-lg font-semibold text-white">{value}</p></div>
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

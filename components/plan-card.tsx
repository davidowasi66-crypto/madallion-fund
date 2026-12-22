'use client'

import Link from 'next/link'
import { LockKeyhole } from 'lucide-react'
import { planDailyRate, planIsPaused, type Plan } from '@/lib/investment-api'
import { PlanSubscribe } from '@/components/plan-subscribe'
import { planTheme, planThemeStyle } from '@/lib/plan-theme'
import { cadenceDescription, cadenceLabel, firstPayoutLabel, payoutSummary, planPayoutMode } from '@/lib/payout-cadence'
import { formatUsdt } from '@/lib/fee-schedule'
import { usePublicFees } from '@/lib/use-public-fees'
import { formatPercent } from '@/lib/format'

const money = (value: number) => `${value.toLocaleString('en-US')} USDT`

export function PlanCard({ plan, className = '' }: { plan: Plan; className?: string }) {
  const { fees } = usePublicFees()
  const soldOut = plan.sold_out === true || plan.availability_status === 'sold_out'
  const paused = planIsPaused(plan)
  const unavailable = soldOut || paused
  const limits = plan.soft_limits ?? []
  const theme = planTheme(plan)
  const payoutDescription = cadenceDescription(plan)
  const payoutCadence = cadenceLabel(plan)
  const payoutSummaryText = payoutSummary(plan)
  const firstPayout = firstPayoutLabel(plan)
  const earlyExitPct = fees.early_exit_pct
  const earlyExit = plan.early_exit_allowed === false
    ? 'Not available'
    : `30% once after day 7 · ${formatPercent(earlyExitPct)}% penalty`
  const settlementFloor = fees.settlement_accrual_floor_usdt
  const settlementText = payoutCadence === 'Daily' && settlementFloor > 0
    ? `Daily once ${formatUsdt(settlementFloor)} accrues`
    : payoutCadence
  const settlementFeeLabel = planPayoutMode(plan) === 'upfront'
    ? `${formatPercent(fees.maturity_principal.rate_pct)}% at deposit`
    : `${formatPercent(fees.scheduled_settlement.rate_pct)}% · payouts from ${fees.scheduled_settlement.min_usdt} USDT`
  const onDemandFrom = Math.min(fees.on_demand.polygon.rate_pct, fees.on_demand.bep20.rate_pct, fees.on_demand.trc20.rate_pct)
  const feeLine = `Scheduled settlement ${formatPercent(fees.scheduled_settlement.rate_pct)}% · maturity ${formatPercent(fees.maturity_principal.rate_pct)}% · on-demand from ${formatPercent(onDemandFrom)}%.`

  return (
    <article className={`plan-card group motion-safe-lift relative overflow-hidden rounded-3xl border p-6 sm:p-7 ${soldOut ? 'opacity-55' : ''} ${className}`} style={planThemeStyle(theme)}>
      <div className="plan-glow pointer-events-none absolute -right-14 -top-16 size-44 rounded-full blur-3xl" aria-hidden="true" />
      {soldOut && <span aria-hidden="true" className="pointer-events-none absolute left-1/2 top-1/2 z-10 -translate-x-1/2 -translate-y-1/2 rotate-[-14deg] whitespace-nowrap border-[3px] border-[#e26f5f] px-5 py-2 text-4xl font-black uppercase tracking-[.2em] text-[#e26f5f]">CLOSED</span>}
      <div className="relative z-0">
        <div className="flex items-center justify-between gap-3">
          <p className="plan-accent text-sm font-semibold">{plan.name}</p>
          {unavailable && <span className="plan-inset plan-muted inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[.12em]"><LockKeyhole size={12} aria-hidden="true" />{soldOut ? 'Closed' : 'Paused'}</span>}
          {plan.featured && !unavailable && <span className="plan-accent rounded-full border px-2.5 py-1 text-[9px] font-bold uppercase tracking-[.14em]" style={{ borderColor: 'var(--plan-accent)' }}>Featured</span>}
        </div>
        <h2 className="cinematic-display mt-8 text-4xl font-semibold tracking-[-.05em]">{planDailyRate(plan).toFixed(2)}% <span className="plan-muted text-base font-medium tracking-normal">daily</span></h2>
        <p className="plan-muted mt-3 min-h-12 text-sm leading-6">{plan.description ?? 'A transparent plan for intentional growth.'}</p>
        <div className="mt-4 flex flex-wrap gap-2" aria-label="Liquidity features">
          {plan.early_exit_allowed !== false && (
            <span className="plan-inset plan-accent rounded-full border px-2.5 py-1 text-[10px] font-semibold">
              30% partial early exit · day 7
            </span>
          )}
          <span className="plan-inset plan-muted rounded-full border px-2.5 py-1 text-[10px] font-semibold">
            Free first Polygon withdrawal
          </span>
        </div>
        <p className="plan-muted mt-2 text-[10px] leading-4">
          {plan.early_exit_allowed !== false
            ? `Take up to 30% of your original principal once after day 7 and before the final 7 days, with ${formatPercent(earlyExitPct)}% on the exited amount. `
            : ''}
          Your first Polygon withdrawal is fee-free.
        </p>
        <dl className="plan-rule mt-8 space-y-4 border-t pt-6 text-sm">
          <div className="flex justify-between gap-4"><dt className="plan-muted">Duration</dt><dd className="font-semibold">{plan.duration_days} days</dd></div>
          <div className="flex justify-between gap-4"><dt className="plan-muted">Investment range</dt><dd className="text-right font-semibold">{plan.min_amount ? money(Number(plan.min_amount)) : 'Minimum not specified'}{plan.max_amount ? ` – ${money(Number(plan.max_amount))}` : ' · no maximum specified'}</dd></div>
          <div className="flex justify-between gap-4"><dt className="plan-muted">Principal lock</dt><dd className="font-semibold">Until maturity ({plan.lock_period_days ?? plan.duration_days} days)</dd></div>
          <div className="flex justify-between gap-4"><dt className="plan-muted">Accrual</dt><dd className="font-semibold">Daily</dd></div>
          <div className="flex justify-between gap-4"><dt className="plan-muted">Payout cadence</dt><dd className="max-w-[65%] text-right font-semibold">{settlementText}<span className="mt-0.5 block text-[10px] font-normal leading-4 plan-muted">{payoutSummaryText}</span></dd></div>
          <div className="flex justify-between gap-4"><dt className="plan-muted">First payout</dt><dd className="font-semibold">{firstPayout}</dd></div>
          <div className="flex justify-between gap-4"><dt className="plan-muted">Payout fee</dt><dd className="max-w-[65%] text-right font-semibold">{settlementFeeLabel}</dd></div>
          <div className="flex justify-between gap-4"><dt className="plan-muted">Early exit</dt><dd className="max-w-[65%] text-right font-semibold">{earlyExit}</dd></div>
          {Number(plan.referral_reward ?? 0) > 0 && <div className="flex justify-between gap-4"><dt className="plan-muted">Invite bonus</dt><dd className="font-semibold">{money(Number(plan.referral_reward))}</dd></div>}
          <div className="flex justify-between gap-4"><dt className="plan-muted">Total term yield</dt><dd className="font-semibold">{formatPercent(planDailyRate(plan) * Math.max(0, Number(plan.duration_days ?? 0)))}%</dd></div>
          <div className="flex justify-between gap-4"><dt className="plan-muted">Maturity</dt><dd className="font-semibold">{plan.principal_returned === false ? 'Yield only' : 'Principal auto-returns'}</dd></div>
        </dl>
        {planPayoutMode(plan) === 'upfront' && <p className="plan-muted mt-3 rounded-xl border border-white/10 bg-white/[.04] p-3 text-xs leading-5">Interest is paid at deposit. Your full principal stays locked until maturity. {plan.early_exit_allowed === false ? 'Early exit is not available on this plan.' : `Partial early exit is available: up to 30% once after day 7, with a ${formatPercent(earlyExitPct)}% penalty on the exited amount.`}</p>}
        <p className="plan-muted mt-3 text-[10px] leading-4">
          {feeLine}{' '}
          <Link href="/fees" className="plan-accent font-semibold underline underline-offset-2">Full schedule →</Link>
        </p>
        <p className="plan-muted mt-3 text-[10px] leading-4">Want a separate maturity date? Open another position in this tier, or top up an existing position at the same rate.</p>
        {plan.max_amount ? <p className="plan-muted mt-3 text-[10px] leading-4">Caps at {money(Number(plan.max_amount))} — open the next tier for the remainder.</p> : null}
        {limits.length > 0 && <section className="plan-rule mt-6 border-t pt-5" aria-label={`${plan.name} usage limits`}><p className="plan-muted text-[10px] font-bold uppercase tracking-[.16em]">Included limits</p><ul className="mt-3 flex flex-col gap-3">{limits.map((limit) => { const usage = typeof limit.used === 'number' ? Math.max(0, limit.used) : null; const percent = usage === null || limit.limit <= 0 ? null : Math.min(100, Math.round((usage / limit.limit) * 100)); return <li key={limit.key}><div className="flex items-center justify-between gap-3 text-xs"><span className="plan-muted">{limit.label}</span><span className="font-semibold">{usage === null ? `${limit.limit.toLocaleString('en-US')} ${limit.unit ?? ''}` : `${usage.toLocaleString('en-US')} / ${limit.limit.toLocaleString('en-US')}`}</span></div>{percent !== null && <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-label={`${limit.label} usage`} aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}><div className="h-full rounded-full bg-[var(--plan-accent)] transition-[width]" style={{ width: `${percent}%` }} /></div>}</li> })}</ul><p className="plan-muted mt-3 text-[11px] leading-5">Approaching a limit? <Link href="/plans#catalogue" className="plan-accent font-semibold underline underline-offset-2">Compare investment plans</Link> before adding more services.</p></section>}
        {unavailable ? <button type="button" disabled className="plan-inset plan-muted mt-8 flex min-h-12 w-full cursor-not-allowed items-center justify-center gap-2 rounded-xl border px-4 py-3 text-sm font-semibold">{soldOut ? 'Currently closed' : 'Temporarily paused'}</button> : <PlanSubscribe plan={plan} variant="plan" />}
      </div>
    </article>
  )
}

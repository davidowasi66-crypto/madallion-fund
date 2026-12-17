'use client'

import Link from 'next/link'
import { ArrowRight, ChevronDown } from 'lucide-react'
import { PlanSubscribe } from '@/components/plan-subscribe'
import { planDailyRate, planIsPaused, type Plan } from '@/lib/investment-api'
import { registerForPlanHref } from '@/lib/plan-links'
import { planTheme, planThemeStyle } from '@/lib/plan-theme'
import { cadenceDescription, cadenceLabel, planPayoutMode } from '@/lib/payout-cadence'
import { calculateFee, formatFeePct, formatUsdt } from '@/lib/fee-schedule'
import { useFeeSchedule } from '@/lib/use-fee-schedule'
import { WITHDRAWAL_RAIL_MINIMUMS } from '@/lib/program-limits'
import { formatPercent } from '@/lib/format'

const money = (value: number) => `${Number(value).toLocaleString('en-US', { maximumFractionDigits: 0 })} USDT`
const moneyExact = (value: number) => `${Number(value).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USDT`

export function LandingPlanCard({ plan, featured, className = '' }: { plan: Plan; featured: boolean; className?: string }) {
  const { schedule, policy } = useFeeSchedule()
  const rate = planDailyRate(plan)
  const days = Math.max(0, Number(plan.duration_days ?? 0))
  const minimum = Math.max(0, Number(plan.min_amount ?? 0))
  const maximum = Math.max(0, Number(plan.max_amount ?? 0))
  const unavailable = planIsPaused(plan) || plan.sold_out === true || plan.availability_status === 'sold_out'
  const principalLabel =
    plan.principal_returned == null ? 'Per plan terms' : plan.principal_returned ? 'Returned at maturity' : 'Not returned'
  const theme = planTheme(plan)
  const earlyExitBps = policy?.early_exit_fee_bps
  const earlyExitText =
    plan.early_exit_allowed === false
      ? 'Not available on this plan.'
      : earlyExitBps != null
        ? `Liquidity: exit up to 30% of the original principal once, after day 7 and before the final 7 days. ${formatFeePct(earlyExitBps)} penalty on the exited amount. First Polygon withdrawal is free.`
        : 'Liquidity: exit up to 30% of the original principal once, after day 7. Live fee applies. First Polygon withdrawal is free.'
  const payoutMode = planPayoutMode(plan)
  const settlementChannel = payoutMode === 'upfront' ? 'maturity_principal' : 'scheduled_settlement'
  const settlementRule = schedule?.[settlementChannel]
  const grossEarnings = minimum > 0 && rate > 0 ? minimum * (rate / 100) * days : null
  const feeBase = payoutMode === 'upfront' ? minimum : grossEarnings
  const settlementFee = feeBase != null && schedule ? calculateFee(feeBase, settlementChannel, schedule).fee : 0
  const netEarnings = grossEarnings == null ? null : Math.max(0, Math.round((grossEarnings - settlementFee) * 100) / 100)
  const totalReturn = rate * days
  const totalReturnLabel = formatPercent(totalReturn)
  const rangeLabel = maximum > 0 ? `${money(minimum)} – ${money(maximum)}` : `${money(minimum)}+`
  const netBasisLabel = settlementRule
    ? `On ${money(minimum)} · after ${formatFeePct(settlementRule.feeBps)} ${payoutMode === 'upfront' ? 'deposit' : 'payout'} fee`
    : `On ${money(minimum)} · before fees`

  return (
    <article
      className={`plan-card group relative flex flex-col overflow-hidden rounded-[2rem] border p-6 sm:p-7 ${className}`}
      style={planThemeStyle(theme)}
    >
      <div className="plan-glow pointer-events-none absolute -right-16 -top-20 size-48 rounded-full blur-3xl" aria-hidden="true" />

      <div className="relative flex items-center justify-between gap-3">
        <span className="plan-accent inline-flex items-center gap-2 text-[10px] font-bold uppercase tracking-[.22em]">
          <span className="size-1.5 rounded-full bg-[currentColor]" aria-hidden="true" />
          {plan.name}
        </span>
        <span className="plan-inset rounded-full border px-3 py-1 text-[9px] font-bold uppercase tracking-[.16em] plan-muted">
          {featured ? 'Featured' : 'Plan'}
        </span>
      </div>

      <div className="relative mt-6">
        <div className="flex items-end gap-2">
          <span className="cinematic-display text-6xl font-semibold tracking-[-.06em]">{rate.toFixed(2)}%</span>
          <span className="plan-muted pb-3 text-[10px] font-bold uppercase tracking-[.18em]">daily</span>
        </div>
        <p className="plan-accent mt-1 text-xs font-semibold">
          {days} days · {totalReturnLabel}% total
        </p>
      </div>

      <div className="relative mt-3 flex flex-wrap gap-2" aria-label="Liquidity features">
        {plan.early_exit_allowed !== false && (
          <span className="plan-inset plan-accent rounded-full border px-2.5 py-1 text-[10px] font-semibold">
            30% partial early exit · day 7
          </span>
        )}
        <span className="plan-inset plan-muted rounded-full border px-2.5 py-1 text-[10px] font-semibold">
          Free first Polygon withdrawal
        </span>
        {Number(plan.referral_reward ?? 0) > 0 && (
          <span className="plan-inset plan-accent rounded-full border px-2.5 py-1 text-[10px] font-semibold">
            Invite bonus {money(Number(plan.referral_reward))}
          </span>
        )}
      </div>
      <p className="plan-muted relative mt-2 text-[10px] leading-4">
        {plan.early_exit_allowed !== false
          ? `Exit up to 30% of principal once after day 7 and before the final 7 days. ${earlyExitBps != null ? `${formatFeePct(earlyExitBps)} penalty on the exited amount. ` : ''}`
          : ''}
        Your first Polygon withdrawal is free (minimum {WITHDRAWAL_RAIL_MINIMUMS.POLYGON} USDT).
      </p>

      <dl className="plan-rule relative mt-6 grid grid-cols-2 gap-2 border-t pt-4 text-xs">
        <div className="plan-inset rounded-xl border px-3 py-2.5">
          <dt className="plan-muted text-[9px] font-bold uppercase tracking-[.12em]">Range</dt>
          <dd className="mt-1 text-xs font-semibold">{rangeLabel}</dd>
        </div>
        <div className="plan-inset rounded-xl border px-3 py-2.5">
          <dt className="plan-muted text-[9px] font-bold uppercase tracking-[.12em]">Payout cadence</dt>
          <dd className="mt-1 text-xs font-semibold">{cadenceLabel(plan)}</dd>
        </div>
        <div className="plan-inset col-span-2 rounded-xl border px-3 py-2.5">
          <dt className="plan-muted text-[9px] font-bold uppercase tracking-[.12em]">Net illustrative return</dt>
          <dd className="plan-accent mt-1 text-lg font-semibold tabular-nums">
            {netEarnings == null ? '—' : moneyExact(netEarnings)}
          </dd>
          <p className="plan-muted mt-1 text-[10px] leading-4">{netBasisLabel}</p>
        </div>
      </dl>

      <details className="plan-inset group relative mt-4 rounded-2xl border px-4 py-3">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-[11px] font-semibold [&::-webkit-details-marker]:hidden">
          <span>View fee &amp; exit terms</span>
          <ChevronDown size={14} className="shrink-0 transition group-open:rotate-180" aria-hidden="true" />
        </summary>
        <div className="mt-3 space-y-3 text-[11px] leading-5 plan-muted">
          {plan.description && (
            <div>
              <p className="font-semibold">About this plan.</p>
              <p>{plan.description}</p>
            </div>
          )}
          <div>
            <p className="font-semibold">Payout cadence.</p>
            <p>{cadenceDescription(plan)}</p>
          </div>
          <div>
            <p className="font-semibold">Fee schedule.</p>
            {schedule ? (
              <dl className="mt-1 space-y-1">
                <div className="flex justify-between gap-3">
                  <dt>Payout fee</dt>
                  <dd className="text-right font-medium">
                    {payoutMode === 'upfront'
                      ? `${formatFeePct(schedule.maturity_principal.feeBps)} at deposit`
                      : `${formatFeePct(schedule.scheduled_settlement.feeBps)} (min ${formatUsdt(schedule.scheduled_settlement.minimumAmount)})`}
                  </dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt>First withdrawal</dt>
                  <dd className="text-right font-medium">
                    {formatFeePct(schedule.first_withdrawal.feeBps)} (min {formatUsdt(schedule.first_withdrawal.minimumAmount)})
                  </dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt>Later on-demand</dt>
                  <dd className="text-right font-medium">
                    {formatFeePct(schedule.on_demand_withdrawal.feeBps)} (min {formatUsdt(schedule.on_demand_withdrawal.minimumAmount)})
                  </dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt>Maturity principal</dt>
                  <dd className="text-right font-medium">{formatFeePct(schedule.maturity_principal.feeBps)}</dd>
                </div>
              </dl>
            ) : (
              <p>Fee schedule unavailable until the ledger responds.</p>
            )}
          </div>
          <div>
            <p className="font-semibold">Early exit.</p>
            <p>{earlyExitText}</p>
          </div>
          <div>
            <p className="font-semibold">Principal &amp; lock.</p>
            <p>{principalLabel}. Locked until maturity ({plan.lock_period_days ?? days} days).</p>
          </div>
          {plan.one_time === true && (
            <p><span className="font-semibold">One-time plan.</span> Each member can subscribe once.</p>
          )}
          <p className="plan-rule border-t pt-2 text-[10px] leading-4">
            Estimate basis: simple interest at the daily rate, after the live payout fee. Not guaranteed.
          </p>
        </div>
      </details>

      <div className="relative mt-auto pt-5">
        {unavailable ? (
          <button
            type="button"
            disabled
            className="plan-inset flex min-h-12 w-full cursor-not-allowed items-center justify-center rounded-xl border px-4 py-3 text-sm font-semibold plan-muted"
          >
            Plan unavailable
          </button>
        ) : plan.id && plan.id > 0 ? (
          <PlanSubscribe plan={plan} variant="plan" />
        ) : (
          <Link
            href={registerForPlanHref(plan, minimum || undefined)}
            className="plan-cta flex min-h-12 w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold"
          >
            Start with {plan.name} <ArrowRight size={15} aria-hidden="true" />
          </Link>
        )}
      </div>
    </article>
  )
}

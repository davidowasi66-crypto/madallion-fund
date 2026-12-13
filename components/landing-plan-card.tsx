'use client'

import Link from 'next/link'
import { ArrowRight } from 'lucide-react'
import { PlanSubscribe } from '@/components/plan-subscribe'
import { planDailyRate, planIsPaused, type Plan } from '@/lib/investment-api'
import { registerForPlanHref } from '@/lib/plan-links'
import { planTheme, planThemeStyle } from '@/lib/plan-theme'
import { cadenceDescription, cadenceLabel, planPayoutMode } from '@/lib/payout-cadence'
import { formatFeePct, formatUsdt } from '@/lib/fee-schedule'
import { useFeeSchedule } from '@/lib/use-fee-schedule'

const money = (value: number) => `${Number(value).toLocaleString('en-NG')} USDT`

export function LandingPlanCard({ plan, featured }: { plan: Plan; featured: boolean }) {
  const { schedule, policy } = useFeeSchedule()
  const rate = planDailyRate(plan)
  const days = Math.max(0, Number(plan.duration_days ?? 0))
  const minimum = Math.max(0, Number(plan.min_amount ?? 0))
  const maximum = Math.max(0, Number(plan.max_amount ?? 0))
  const illustrativeEarnings = minimum > 0 && rate > 0 ? Math.round(minimum * (rate / 100) * days) : null
  const unavailable = planIsPaused(plan) || plan.sold_out === true || plan.availability_status === 'sold_out'
  const principalLabel =
    plan.principal_returned == null ? 'Per plan terms' : plan.principal_returned ? 'Returned at maturity' : 'Not returned'
  const theme = planTheme(plan)
  const earlyExitBps = policy?.early_exit_fee_bps
  const earlyExit = plan.early_exit_allowed !== true
    ? 'Not available'
    : earlyExitBps != null
      ? `Partial, ${formatFeePct(earlyExitBps)} penalty`
      : 'Terms follow ledger policy'
  const feeText = schedule
    ? `Payout fee: ${planPayoutMode(plan) === 'upfront' ? `${formatFeePct(schedule.maturity_principal.feeBps)} at deposit` : `${formatFeePct(schedule.scheduled_settlement.feeBps)} (min ${formatUsdt(schedule.scheduled_settlement.minimumAmount)})`}. First withdrawal ${formatFeePct(schedule.first_withdrawal.feeBps)} (min ${formatUsdt(schedule.first_withdrawal.minimumAmount)}); later on-demand ${formatFeePct(schedule.on_demand_withdrawal.feeBps)} (min ${formatUsdt(schedule.on_demand_withdrawal.minimumAmount)}). Maturity principal ${formatFeePct(schedule.maturity_principal.feeBps)}.`
    : 'Fee schedule unavailable until the ledger responds.'

  return (
    <article
      className="plan-card group relative flex flex-col overflow-hidden rounded-[2rem] border p-6 sm:p-7"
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

      <p className="plan-muted relative mt-4 min-h-10 text-sm leading-6">
        {plan.description ?? 'A transparent plan for intentional growth.'}
      </p>

      <div className="relative mt-8 flex items-end gap-2">
        <span className="cinematic-display text-6xl font-semibold tracking-[-.06em]">{rate.toFixed(2)}%</span>
        <span className="plan-muted pb-3 text-[10px] font-bold uppercase tracking-[.18em]">daily</span>
      </div>
      <p className="plan-muted relative mt-1 text-xs">Illustrative rate over a {days}-day term</p>
      <p className="plan-muted relative mt-1 text-[11px] leading-5">{cadenceLabel(plan)} · {cadenceDescription(plan)}</p>
      <p className="plan-muted relative mt-1 text-[11px] leading-5">
        {feeText}
      </p>

      <dl className="plan-rule relative mt-7 grid grid-cols-2 gap-3 border-t pt-5 text-xs">
        {[
          ['Minimum', minimum ? money(minimum) : '—'],
          ['Maximum', maximum ? money(maximum) : '—'],
          ['Term', `${days} days`],
          ['Principal', principalLabel],
        ].map(([label, value]) => (
          <div key={label} className="plan-inset rounded-xl border px-3 py-2.5">
            <dt className="plan-muted text-[9px] font-bold uppercase tracking-[.12em]">{label}</dt>
            <dd className="mt-1 text-xs font-semibold">{value}</dd>
          </div>
        ))}
      </dl>

      <p className="plan-muted relative mt-3 text-[10px] leading-4">
        Principal locked until maturity ({plan.lock_period_days ?? days} days).
      </p>
      {maximum > 0 && (
        <p className="plan-muted relative mt-3 text-[10px] leading-4">
          Positions that grow past {money(maximum)} are reviewed for the next active tier automatically.
        </p>
      )}
      <p className="plan-muted relative mt-2 text-[10px] leading-4">Early exit: {earlyExit}</p>

      <div className="plan-inset relative mt-4 rounded-2xl border p-4">
        <p className="plan-muted text-[9px] font-bold uppercase tracking-[.16em]">Illustrative at minimum</p>
        <p className="plan-accent mt-1 text-lg font-semibold">{illustrativeEarnings == null ? '—' : money(illustrativeEarnings)}</p>
        <p className="plan-muted mt-1 text-[11px] leading-5">
          {minimum && days
            ? `${money(minimum)} for ${days} days. Not guaranteed.`
            : 'Minimum and term are shown when the live plan loads.'}
        </p>
      </div>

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

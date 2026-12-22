'use client'

import Link from 'next/link'
import { cadenceLabel, firstPayoutLabel } from '@/lib/payout-cadence'
import { planDailyRate, planIsPaused, type Plan } from '@/lib/investment-api'
import { formatPercent } from '@/lib/format'
import { usePublicFees } from '@/lib/use-public-fees'

const money = (value: number) => `${Math.round(value).toLocaleString('en-US')} USDT`

function termProfit(plan: Plan): number | null {
  const daily = planDailyRate(plan)
  const days = Number(plan.duration_days ?? 0)
  if (!Number.isFinite(daily) || !Number.isFinite(days) || days <= 0) return null
  return daily * days
}

function profitOnPrincipal(plan: Plan): string {
  const profit = termProfit(plan)
  return profit === null ? '—' : `${formatPercent(profit)}%`
}

function totalReceived(plan: Plan): string {
  const profit = termProfit(plan)
  return profit === null ? '—' : `${formatPercent(100 + profit)}%`
}

const features: Array<{ label: string; render: (plan: Plan) => string; emphasis?: boolean }> = [
  { label: 'Daily rate', render: (plan) => `${planDailyRate(plan).toFixed(2)}%`, emphasis: true },
  { label: 'Term', render: (plan) => `${plan.duration_days ?? '—'} days` },
  { label: 'Profit on principal', render: profitOnPrincipal, emphasis: true },
  { label: 'Total received', render: totalReceived, emphasis: true },
  { label: 'Minimum', render: (plan) => (Number(plan.min_amount ?? 0) ? money(Number(plan.min_amount)) : '—') },
  { label: 'Maximum', render: (plan) => (Number(plan.max_amount ?? 0) ? money(Number(plan.max_amount)) : 'No cap') },
  { label: 'Accrual', render: () => 'Daily' },
  { label: 'Payout', render: cadenceLabel },
  { label: 'First payout', render: firstPayoutLabel },
  { label: 'Early exit', render: (plan) => (plan.early_exit_allowed === false ? 'No' : 'Yes') },
  { label: 'Referral', render: (plan) => (Number(plan.referral_reward ?? 0) > 0 ? money(Number(plan.referral_reward)) : '—') },
]

export function PlanComparisonTable({ plans }: { plans: Plan[] }) {
  const { fees } = usePublicFees()
  if (!plans.length) return null
  const ordered = [...plans].sort((a, b) => Number(a.min_amount ?? 0) - Number(b.min_amount ?? 0))

  return (
    <section className="mt-8 overflow-hidden rounded-2xl border border-white/10 bg-white/[.035]" aria-label="Plan comparison">
      <div className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3 sm:px-5">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[.18em] text-[#C7A566]">Compare at a glance</p>
          <h2 className="mt-1 text-base font-semibold text-[#F3F6F2]">Plan comparison</h2>
        </div>
        <span className="text-[10px] text-[#9EB0A8]">Live catalogue</span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[980px] border-collapse text-left text-xs">
          <caption className="sr-only">Live yield plans compared by rate, term, profit on principal, total received, range, payout, early exit, and referral reward.</caption>
          <thead>
            <tr className="border-b border-white/10">
              <th scope="col" className="sticky left-0 z-10 bg-[#0b1723] px-4 py-3 text-[9px] font-semibold uppercase tracking-[.14em] text-[#72857C]">Feature</th>
              {ordered.map((plan) => (
                <th key={plan.id ?? plan.name} scope="col" className="min-w-[132px] px-3 py-3 align-bottom">
                  <span className="block text-sm font-semibold text-[#F3F6F2]">{plan.name}</span>
                  <span className="mt-1 flex flex-wrap items-center gap-1.5 text-[9px] uppercase tracking-wide text-[#72857C]">
                    {planIsPaused(plan) && <span className="text-amber-300">Paused</span>}
                    {plan.featured === true && <span className="text-[#C7A566]">Featured</span>}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {features.map((feature) => (
              <tr key={feature.label}>
                <th scope="row" className="sticky left-0 z-10 bg-[#0b1723] px-4 py-3 font-medium text-[#9EB0A8]">{feature.label}</th>
                {ordered.map((plan) => (
                  <td
                    key={`${feature.label}-${plan.id ?? plan.name}`}
                    className={feature.emphasis ? 'px-3 py-3 font-semibold text-[#E7D3A1]' : 'px-3 py-3 text-[#DCEBE4]'}
                  >
                    {feature.label === 'Payout' && cadenceLabel(plan) === 'Daily'
                      ? `Settles daily once ${fees.settlement_accrual_floor_usdt} USDT accrues.`
                      : feature.render(plan)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="border-t border-white/10 px-4 py-3 text-[11px] leading-5 text-[#9EB0A8] sm:px-5">
        <p>Yield is profit paid on top of principal. Principal returns in full at maturity.</p>
        <p className="mt-1">
          Where does this come from?{' '}
          <Link href="/engine" className="font-semibold text-[#B9F47F] underline underline-offset-4">
            See the yield engine
          </Link>
          {' · '}
          <Link href="/fees" className="font-semibold text-[#B9F47F] underline underline-offset-4">
            Full fee schedule
          </Link>
        </p>
      </div>
    </section>
  )
}

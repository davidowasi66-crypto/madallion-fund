'use client'

import { cadenceLabel } from '@/lib/payout-cadence'
import { planDailyRate, planIsPaused, type Plan } from '@/lib/investment-api'

const money = (value: number) => `${Math.round(value).toLocaleString('en-US')} USDT`

function totalReturn(plan: Plan): string {
  const daily = planDailyRate(plan)
  const days = Number(plan.duration_days ?? 0)
  if (!Number.isFinite(daily) || !Number.isFinite(days) || days <= 0) return '—'
  return `${(daily * days).toFixed(2)}%`
}

export function PlanComparisonTable({ plans }: { plans: Plan[] }) {
  if (!plans.length) return null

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
        <table className="w-full min-w-[720px] text-left text-xs">
          <thead className="border-b border-white/10 text-[9px] uppercase tracking-[.14em] text-[#72857C]">
            <tr>
              <th className="px-4 py-3 font-semibold">Plan</th>
              <th className="px-3 py-3 font-semibold">Daily</th>
              <th className="px-3 py-3 font-semibold">Term</th>
              <th className="px-3 py-3 font-semibold">Total return</th>
              <th className="px-3 py-3 font-semibold">Payout</th>
              <th className="px-3 py-3 font-semibold">Range</th>
              <th className="px-4 py-3 font-semibold">Early exit</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {plans.map((plan) => {
              const minimum = Number(plan.min_amount ?? 0)
              const maximum = Number(plan.max_amount ?? 0)
              return (
                <tr key={plan.id ?? plan.name} className="text-[#DCEBE4]">
                  <td className="px-4 py-3">
                    <span className="font-semibold text-[#F3F6F2]">{plan.name}</span>
                    {planIsPaused(plan) && <span className="ml-2 text-[9px] uppercase tracking-wide text-amber-300">Paused</span>}
                  </td>
                  <td className="px-3 py-3 font-semibold text-[#C7A566]">{planDailyRate(plan).toFixed(2)}%</td>
                  <td className="px-3 py-3">{plan.duration_days ?? '—'} days</td>
                  <td className="px-3 py-3 font-semibold text-emerald-200">{totalReturn(plan)}</td>
                  <td className="px-3 py-3">{cadenceLabel(plan)}</td>
                  <td className="px-3 py-3 whitespace-nowrap">
                    {minimum ? money(minimum) : '—'}{maximum ? ` – ${money(maximum)}` : minimum ? ' +' : ''}
                  </td>
                  <td className="px-4 py-3">{plan.early_exit_allowed === false ? 'No' : 'Yes · 30% once'}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </section>
  )
}

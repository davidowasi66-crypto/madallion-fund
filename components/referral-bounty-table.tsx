'use client'

import type { Plan } from '@/lib/investment-api'
import { planMaximum, planMinimum } from '@/lib/plan-tiers'
import { referralRewardForPlan } from '@/lib/referral-rewards'

const amount = (value: number) =>
  (Number.isFinite(value) ? value : 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })

const money = (value: number) => `${amount(value)} USDT`

function depositBand(plan: Partial<Plan>): string {
  const minimum = planMinimum(plan)
  const maximum = planMaximum(plan)
  if (!(minimum > 0) && !(maximum > 0)) return 'No published band'
  if (!(maximum > 0)) return `${amount(minimum)}+`
  return `${amount(minimum)} – ${amount(maximum)}`
}

export function ReferralBountyTable({ plans, loading }: { plans?: Plan[] | null; loading?: boolean }) {
  const rows = [...(plans ?? [])]
    .filter((plan) => String(plan.status ?? '').toLowerCase() !== 'archived')
    .sort((a, b) => planMinimum(a) - planMinimum(b) || planMaximum(a) - planMaximum(b))

  if (loading) {
    return (
      <div className="mt-4 space-y-2" aria-live="polite">
        {[0, 1, 2].map((index) => (
          <div key={index} className="h-12 animate-pulse rounded-xl bg-white/[.045]" />
        ))}
        <p className="text-[11px] text-[#94A69D]">Loading live referral bounties…</p>
      </div>
    )
  }

  if (!rows.length) {
    return (
      <p className="mt-4 rounded-2xl border border-dashed border-white/15 bg-white/[.035] px-4 py-5 text-xs leading-5 text-[#94A69D]">
        The live bounty table is unavailable right now. Sign in to view the plan catalogue and referral terms.
      </p>
    )
  }

  const starter = rows.find((plan) => /starter/i.test(String(plan.name ?? '')))
  const starterMinimum = starter ? planMinimum(starter) : 50

  return (
    <div className="mt-4">
    <div className="overflow-x-auto rounded-2xl border border-white/10 bg-white/[.025]">
      <table className="w-full table-fixed border-collapse text-left text-xs" aria-label="Referral bounty by plan">
        <colgroup>
          <col className="w-[31%]" />
          <col className="w-[41%]" />
          <col className="w-[28%]" />
        </colgroup>
        <thead>
          <tr className="border-b border-white/10 text-[10px] uppercase tracking-[.12em] text-[#94A69D]">
            <th scope="col" className="px-2 py-2.5 font-semibold">Plan</th>
            <th scope="col" className="px-2 py-2.5 font-semibold">Deposit band (USDT)</th>
            <th scope="col" className="px-2 py-2.5 text-right font-semibold">Bounty</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-white/10">
          {rows.map((plan) => {
            const reward = referralRewardForPlan(plan)
            return (
              <tr key={plan.id ?? plan.name} className="text-[#F3F6F2]">
                <th scope="row" className="px-2 py-3 font-semibold">
                  <span className="flex flex-wrap items-center gap-1.5">
                    {plan.name}
                    {plan.one_time || plan.is_trial ? (
                      <span className="rounded-full bg-white/10 px-2 py-0.5 text-[9px] font-medium uppercase tracking-[.08em] text-[#A8C7B8]">
                        One-time
                      </span>
                    ) : null}
                    {reward <= 0 ? (
                      <span className="rounded-full bg-[#C7A566]/15 px-2 py-0.5 text-[9px] font-medium uppercase tracking-[.08em] text-[#E5D2A3]">
                        Entry
                      </span>
                    ) : null}
                  </span>
                  <span className="mt-0.5 block text-[10px] font-normal text-[#94A69D]">{plan.duration_days} days</span>
                </th>
                <td className="break-words px-2 py-3 text-[#A8C7B8]">{depositBand(plan)}</td>
                <td className="px-2 py-3 text-right font-semibold text-[#b9f47f]">
                  {reward > 0 ? money(reward) : 'Qualifies only'}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
    <p className="mt-2 rounded-xl bg-white/[.035] px-3 py-2 text-[10px] leading-4 text-[#A8C7B8]">
      Tier 1 is the 0-bounty entry tier: it qualifies your invitee for the platform, but referral commissions start on
      Starter ({amount(starterMinimum)} USDT+).
    </p>
    </div>
  )
}

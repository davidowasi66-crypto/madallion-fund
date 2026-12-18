'use client'

import Link from 'next/link'
import { ArrowRight, FlaskConical } from 'lucide-react'
import type { ReferralRewardTier } from '@/lib/referral-rewards'

const money = (value: number) =>
  `${(Number.isFinite(value) ? value : 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} USDT`

export function ReferralSampleLedger({ tiers }: { tiers: ReferralRewardTier[] }) {
  const sampleRows = tiers
    .filter((tier) => tier.amount > 0)
    .slice(0, 3)
    .map((tier, index) => ({
      id: `${tier.plan}-${index}`,
      plan: tier.plan,
      amount: tier.amount,
      status: index < 2 ? 'Credited' : 'On hold',
    }))

  const available = sampleRows.filter((row) => row.status === 'Credited').reduce((sum, row) => sum + row.amount, 0)
  const onHold = sampleRows.filter((row) => row.status === 'On hold').reduce((sum, row) => sum + row.amount, 0)
  const lifetime = available + onHold

  return (
    <section className="mt-4 rounded-3xl border border-white/10 soft-3d p-5" aria-labelledby="example-ledger-title">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[.18em] text-[#C7A566]">
            <FlaskConical size={12} aria-hidden="true" /> Example ledger
          </p>
          <h2 id="example-ledger-title" className="mt-1 text-lg font-semibold text-[#F3F6F2]">What referral credits look like</h2>
          <p className="mt-1 text-xs leading-5 text-[#94A69D]">
            Illustrative only, using the live bounty amounts above. Sign in to see your own referral wallet.
          </p>
        </div>
      </div>

      {sampleRows.length ? (
        <>
          <div className="mt-4 grid grid-cols-3 gap-2">
            {[
              ['Available', available],
              ['On hold', onHold],
              ['Lifetime', lifetime],
            ].map(([label, amount]) => (
              <div key={String(label)} className="rounded-2xl border border-white/10 soft-3d-soft p-3">
                <p className="text-[9px] font-semibold uppercase tracking-[.12em] text-[#94A69D]">{label}</p>
                <p className="mt-2 text-xs font-semibold text-[#F3F6F2]">{money(Number(amount))}</p>
              </div>
            ))}
          </div>

          <div className="mt-3 overflow-x-auto rounded-2xl border border-white/10 bg-white/[.025]">
            <table className="w-full table-fixed border-collapse text-left text-xs" aria-label="Example referral ledger">
              <colgroup>
                <col className="w-[36%]" />
                <col className="w-[18%]" />
                <col className="w-[26%]" />
                <col className="w-[20%]" />
              </colgroup>
              <thead>
                <tr className="border-b border-white/10 text-[10px] uppercase tracking-[.12em] text-[#94A69D]">
                  <th scope="col" className="px-2 py-2.5 font-semibold">Entry</th>
                  <th scope="col" className="px-2 py-2.5 font-semibold">Plan</th>
                  <th scope="col" className="px-2 py-2.5 text-right font-semibold">Amount</th>
                  <th scope="col" className="px-2 py-2.5 text-right font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10">
                {sampleRows.map((row) => (
                  <tr key={row.id} className="text-[#F3F6F2]">
                    <td className="px-2 py-3 text-[#A8C7B8]">Referral qualified</td>
                    <td className="px-2 py-3">{row.plan}</td>
                    <td className="whitespace-nowrap px-2 py-3 text-right font-semibold text-[#b9f47f]">+{money(row.amount)}</td>
                    <td className="whitespace-nowrap px-2 py-3 text-right text-[#A8C7B8]">{row.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <p className="mt-4 rounded-2xl border border-dashed border-white/15 bg-white/[.035] px-4 py-5 text-xs leading-5 text-[#94A69D]">
          The example ledger appears when the live bounty table loads.
        </p>
      )}

      <Link
        href="/login?next=%2Faffiliate"
        className="soft-3d-button mt-4 flex w-full items-center justify-center gap-2 rounded-2xl py-3 text-sm font-semibold"
      >
        Sign in to see your referral wallet <ArrowRight size={15} aria-hidden="true" />
      </Link>
    </section>
  )
}

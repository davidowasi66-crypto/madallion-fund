'use client'

import Link from 'next/link'
import { ArrowRight, BadgeCheck, CalendarClock, CircleDollarSign, Info, Percent } from 'lucide-react'
import { SiteHeader } from '@/components/site-header'
import { SiteFooter } from '@/components/site-footer'
import { usePublicFees } from '@/lib/use-public-fees'
import type { FeeTier } from '@/lib/fee-config'

const pct = (value: number) => `${value.toLocaleString('en-US', { maximumFractionDigits: 2 })}%`
const usdt = (value: number) => `${value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USDT`
const minimum = (value: number) => (value > 0 ? usdt(value) : '—')

function feeFor(tier: FeeTier, amount: number): number {
  return Math.max((tier.rate_pct / 100) * amount, tier.floor_usdt)
}

export default function FeesPage() {
  const { fees, isLoading } = usePublicFees()
  const onDemandExampleAmount = 1000
  const onDemandRule = fees.on_demand.bep20
  const onDemandFee = feeFor(onDemandRule, onDemandExampleAmount)
  const earlyExitPrincipal = 1000
  const earlyExitAmount = 300
  const earlyExitFee = Math.max((fees.early_exit_pct / 100) * earlyExitAmount, 0)
  const earlyExitNet = earlyExitAmount - earlyExitFee

  const withdrawalRows = [
    ['Scheduled settlement', fees.scheduled_settlement],
    ['Maturity principal', fees.maturity_principal],
    ['Maturity interest', fees.maturity_interest],
    ['First Polygon withdrawal', fees.first_withdrawal_polygon],
    ['On-demand Polygon', fees.on_demand.polygon],
    ['On-demand BEP20', fees.on_demand.bep20],
    ['On-demand TRC20', fees.on_demand.trc20],
  ] as const

  return (
    <>
      <SiteHeader />
      <main className="cinematic-page film-grain min-h-screen bg-[#06130F] px-5 py-10 pb-24 text-[#F3F6F2] sm:px-8">
        <div className="mx-auto max-w-[700px]">
          <header className="pt-8 sm:pt-12">
            <p className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[.18em] text-[#C7A566]">
              <Percent size={14} aria-hidden="true" /> Fee schedule
            </p>
            <h1 className="cinematic-display mt-4 text-4xl font-semibold tracking-[-.06em] sm:text-5xl">Fees, in full.</h1>
            <p className="mt-5 text-base leading-8 text-[#9EB0A8] sm:text-lg">
              No deposit fee. No management fee. No activation fee. Fees apply to movement only.
            </p>
            <p className="mt-2 text-[11px] text-[#72857C]">
              Schedule version {fees.version}{isLoading ? ' · syncing' : ''}
            </p>
          </header>

          <section className="mt-10" aria-labelledby="withdrawal-fees">
            <div className="flex items-center gap-2">
              <CircleDollarSign size={17} className="text-[#C7A566]" aria-hidden="true" />
              <h2 id="withdrawal-fees" className="cinematic-display text-2xl font-semibold tracking-[-.04em]">
                Withdrawal and settlement fees
              </h2>
            </div>
            <div className="mt-4 overflow-x-auto rounded-2xl border border-white/10">
              <table className="w-full min-w-[600px] border-collapse text-left text-xs">
                <caption className="sr-only">Fee rate, minimum amount, and fee floor by withdrawal or settlement channel.</caption>
                <thead>
                  <tr className="border-b border-white/10 bg-[#0b2420]">
                    <th scope="col" className="px-4 py-3 text-[9px] font-semibold uppercase tracking-[.14em] text-[#9EB0A8]">Channel</th>
                    <th scope="col" className="px-4 py-3 text-[9px] font-semibold uppercase tracking-[.14em] text-[#9EB0A8]">Rate</th>
                    <th scope="col" className="px-4 py-3 text-[9px] font-semibold uppercase tracking-[.14em] text-[#9EB0A8]">Minimum</th>
                    <th scope="col" className="px-4 py-3 text-[9px] font-semibold uppercase tracking-[.14em] text-[#9EB0A8]">Fee floor</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {withdrawalRows.map(([label, tier]) => (
                    <tr key={label}>
                      <th scope="row" className="px-4 py-4 font-semibold text-[#E7D3A1]">{label}</th>
                      <td className="px-4 py-4 text-[#DCEBE4]">{pct(tier.rate_pct)}</td>
                      <td className="px-4 py-4 text-[#9EB0A8]">{minimum(tier.min_usdt)}</td>
                      <td className="px-4 py-4 text-[#9EB0A8]">{usdt(tier.floor_usdt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-3 flex items-start gap-2 text-xs leading-6 text-[#72857C]">
              <Info size={14} className="mt-1 shrink-0 text-[#C7A566]" aria-hidden="true" />
              On-demand fee is the greater of the percentage and the floor. On TRC20 the floor is {usdt(fees.on_demand.trc20.floor_usdt)} because network cost exceeds the percentage at small sizes.
            </p>
          </section>

          <section className="mt-10 rounded-2xl border border-white/10 bg-[#081c17]/70 p-6" aria-labelledby="zero-fees">
            <div className="flex items-center gap-2">
              <BadgeCheck size={17} className="text-[#B9F47F]" aria-hidden="true" />
              <h2 id="zero-fees" className="cinematic-display text-2xl font-semibold tracking-[-.04em]">Zero-fee items</h2>
            </div>
            <dl className="mt-4 grid gap-3 sm:grid-cols-3">
              {[
                ['Deposit', pct(fees.deposit_pct), 'Funds are credited at the amount received.'],
                ['Management', pct(fees.management_pct), 'The published rate is the member rate.'],
                ['Compounding', pct(fees.compounding_pct), 'Reinvestment is a plan option, not a charge.'],
              ].map(([label, value, detail]) => (
                <div key={label} className="rounded-xl border border-white/10 bg-white/[.035] p-4">
                  <dt className="text-[10px] font-bold uppercase tracking-[.12em] text-[#C7A566]">{label}</dt>
                  <dd className="mt-1 text-2xl font-semibold text-[#D9FFB2]">{value}</dd>
                  <dd className="mt-1 text-xs leading-5 text-[#9EB0A8]">{detail}</dd>
                </div>
              ))}
            </dl>
          </section>

          <section className="mt-10 rounded-2xl border border-[#C7A566]/25 bg-[#0b2420] p-6" aria-labelledby="early-exit-fees">
            <div className="flex items-center gap-2">
              <CalendarClock size={17} className="text-[#C7A566]" aria-hidden="true" />
              <h2 id="early-exit-fees" className="cinematic-display text-2xl font-semibold tracking-[-.04em]">Early exit</h2>
            </div>
            <p className="mt-3 text-sm leading-7 text-[#DCEBE4]">
              {pct(fees.early_exit_pct)} of the exited amount, up to 30% of original principal, once, after day 7 and
              before the final 7 days.
            </p>
            <p className="mt-2 text-sm leading-7 text-[#9EB0A8]">
              Exit is net-negative on the exited slice until roughly day 12 at the Starter rate, because the penalty
              exceeds accrued interest before then.
            </p>
          </section>

          <section className="mt-10" aria-labelledby="worked-examples">
            <h2 id="worked-examples" className="cinematic-display text-2xl font-semibold tracking-[-.04em]">Worked examples</h2>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <article className="rounded-2xl border border-white/10 bg-[#081c17]/70 p-5">
                <p className="text-[10px] font-bold uppercase tracking-[.14em] text-[#C7A566]">On-demand BEP20</p>
                <p className="mt-2 text-sm leading-7 text-[#DCEBE4]">
                  Withdraw {usdt(onDemandExampleAmount)}. The fee is the greater of {pct(onDemandRule.rate_pct)} and{' '}
                  {usdt(onDemandRule.floor_usdt)}: {usdt(onDemandFee)}.
                </p>
                <p className="mt-2 text-xs text-[#9EB0A8]">You receive {usdt(onDemandExampleAmount - onDemandFee)}.</p>
              </article>
              <article className="rounded-2xl border border-white/10 bg-[#081c17]/70 p-5">
                <p className="text-[10px] font-bold uppercase tracking-[.14em] text-[#C7A566]">Early exit</p>
                <p className="mt-2 text-sm leading-7 text-[#DCEBE4]">
                  Original principal {usdt(earlyExitPrincipal)}. Exit {usdt(earlyExitAmount)} after day 7. Penalty{' '}
                  {pct(fees.early_exit_pct)}: {usdt(earlyExitFee)}.
                </p>
                <p className="mt-2 text-xs text-[#9EB0A8]">
                  You receive {usdt(earlyExitNet)} on the exited slice, plus any accrued interest attached to it.
                </p>
              </article>
            </div>
          </section>

          <section className="mt-10 rounded-2xl border border-white/10 bg-[#081c17]/70 p-6" aria-labelledby="fee-rules">
            <h2 id="fee-rules" className="cinematic-display text-2xl font-semibold tracking-[-.04em]">Rules</h2>
            <ul className="mt-4 space-y-3 text-sm leading-7 text-[#9EB0A8]">
              <li>Fees are disclosed in USDT, not percentages alone.</li>
              <li>Fees are never retro-applied to an open position.</li>
              <li>Changes are announced 14 days ahead.</li>
              <li>Referral income is not fee-exempt.</li>
            </ul>
          </section>

          <div className="mt-10 flex flex-wrap items-center gap-4 border-t border-white/10 pt-5 text-[11px] text-[#72857C]">
            <Link href="/engine" className="inline-flex items-center gap-1.5 font-semibold text-[#E7D3A1] underline underline-offset-4">
              Where the yield comes from <ArrowRight size={13} aria-hidden="true" />
            </Link>
            <Link href="/plans" className="inline-flex items-center gap-1.5 font-semibold text-[#B9F47F] underline underline-offset-4">
              View plans <ArrowRight size={13} aria-hidden="true" />
            </Link>
          </div>
        </div>
      </main>
      <SiteFooter />
    </>
  )
}

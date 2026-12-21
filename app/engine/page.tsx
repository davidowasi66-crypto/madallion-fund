import type { Metadata } from 'next'
import Link from 'next/link'
import { Activity, ArrowRight, BadgeCheck, Gauge, Layers3, ShieldCheck, Sparkles } from 'lucide-react'
import { SiteHeader } from '@/components/site-header'
import { SiteFooter } from '@/components/site-footer'

export const metadata: Metadata = {
  title: 'Yield engine — Market-neutral spread capture | Madallion Fund',
  description:
    'How Madallion funds its published daily rate: delta-neutral spread capture across licensed pricing venues, with separate core, reserve, and variance layers.',
  alternates: { canonical: '/engine' },
}

const chips = ['Delta-neutral', 'Cross-venue', 'Hedged at entry', 'Daily settlement']

const arithmetic = [
  {
    layer: '01 Core',
    contribution: 'All of it, 1.4–2.2% net per turn',
    risk: 'Low, locked at entry',
  },
  {
    layer: '02 Reserve',
    contribution: '0.01–0.02% per day, offsets reserve cost',
    risk: 'Negligible',
  },
  {
    layer: '03 Sleeve',
    contribution: 'Optional upside',
    risk: 'Real, ring-fenced at 4%',
  },
]

const constraints = [
  ['Venue exposure limits', 'Each venue caps how much notional it will price at a single quote.'],
  ['Clearing friction', 'Settlement windows and transfer cut-offs can delay when captured spread becomes available inventory.'],
  ['Incentive withdrawal', 'Venue credits and rebate tiers can change or end, so incentive income is measured at a conservative conversion rate.'],
  ['Slippage', 'Thin quotes can move between entry and exit, so every position is sized to the available depth.'],
  ['Counterparty exposure', 'Capital sits with venues during clearing, so exposure is monitored and diversified across the panel.'],
  ['Settlement-currency conversion', 'Inventory held in different settlement currencies is converted back to USDT at the prevailing rate.'],
]

export default function EnginePage() {
  return (
    <>
      <SiteHeader />
      <main className="cinematic-page film-grain min-h-screen bg-[#06130F] px-5 py-10 pb-24 text-[#F3F6F2] sm:px-8">
        <div className="mx-auto max-w-[700px]">
          <header className="pt-8 sm:pt-12">
            <p className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[.18em] text-[#C7A566]">
              <Gauge size={14} aria-hidden="true" /> Yield engine
            </p>
            <h1 className="cinematic-display mt-4 text-4xl font-semibold tracking-[-.06em] sm:text-5xl">
              Market-neutral by construction.
            </h1>
            <p className="mt-5 text-base leading-8 text-[#9EB0A8] sm:text-lg">
              Madallion runs delta-neutral spread capture across a diversified panel of licensed pricing venues. Every
              position is hedged at entry. Direction never decides the outcome — only execution quality does.
            </p>
            <div className="mt-5 flex flex-wrap gap-2" aria-label="Engine characteristics">
              {chips.map((chip) => (
                <span key={chip} className="rounded-full border border-[#C7A566]/25 bg-[#C7A566]/10 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[.12em] text-[#E7D3A1]">
                  {chip}
                </span>
              ))}
            </div>
          </header>

          <section className="mt-12 rounded-2xl border border-white/10 bg-[#081c17]/70 p-6" aria-labelledby="why-layers">
            <h2 id="why-layers" className="cinematic-display text-2xl font-semibold tracking-[-.04em]">
              Why layers
            </h2>
            <p className="mt-3 text-sm leading-7 text-[#9EB0A8]">
              A single engine is fragile — one venue policy change and the whole rate is exposed. Layering splits
              funding, protection and variance into separate buckets with separate rules, so a shock to one does not
              reach the payout line.
            </p>
          </section>

          <section className="mt-10" aria-labelledby="different">
            <h2 id="different" className="cinematic-display text-2xl font-semibold tracking-[-.04em]">
              Why we&apos;re different
            </h2>
            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              <article className="rounded-2xl border border-white/10 bg-[#081c17]/70 p-4">
                <p className="text-[10px] font-bold uppercase tracking-[.18em] text-[#C7A566]">Not a fund</p>
                <p className="mt-2 text-xs leading-6 text-[#9EB0A8]">
                  No discretionary manager, no quarterly redemption queue, no hidden side pockets. The rate is
                  published, the layers are disclosed, and settlement is daily.
                </p>
              </article>
              <article className="rounded-2xl border border-white/10 bg-[#081c17]/70 p-4">
                <p className="text-[10px] font-bold uppercase tracking-[.18em] text-[#C7A566]">Not a yield farm</p>
                <p className="mt-2 text-xs leading-6 text-[#9EB0A8]">
                  No token emissions, no governance token, no farming rewards. Yield comes from spread capture and venue
                  incentives, converted to USDT at a measured rate.
                </p>
              </article>
              <article className="rounded-2xl border border-white/10 bg-[#081c17]/70 p-4">
                <p className="text-[10px] font-bold uppercase tracking-[.18em] text-[#C7A566]">Not a trading bot</p>
                <p className="mt-2 text-xs leading-6 text-[#9EB0A8]">
                  Not one strategy in a black box. Core, reserve, and sleeve run separate rules, positions are hedged at
                  entry, and the sleeve is capped at 4% so a bad week stays ring-fenced.
                </p>
              </article>
            </div>
          </section>

          <section className="mt-10" aria-labelledby="layer-core">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[.18em] text-[#C7A566]">Layer 01</p>
                <h2 id="layer-core" className="cinematic-display mt-1 text-3xl font-semibold tracking-[-.05em]">
                  Core, 88%
                </h2>
              </div>
              <span className="rounded-full border border-[#B9F47F]/25 bg-[#B9F47F]/10 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[.12em] text-[#D9FFB2]">
                Funds the rate
              </span>
            </div>
            <p className="mt-2 text-sm leading-7 text-[#9EB0A8]">
              Funds the rate. Delta-neutral. Rules-based, no discretionary override.
            </p>

            <div className="mt-5 grid gap-3 sm:grid-cols-[1.15fr_.85fr]">
              <article className="rounded-2xl border border-[#C7A566]/20 bg-[#0b2420] p-5">
                <div className="flex items-baseline justify-between gap-3">
                  <h3 className="text-sm font-semibold text-white">Cross-venue spread capture</h3>
                  <span className="text-2xl font-semibold text-[#E7D3A1]">60%</span>
                </div>
                <p className="mt-3 text-sm leading-7 text-[#9EB0A8]">
                  The same outcome quoted at different prices across venues. Both sides taken together, spread locked at
                  entry. The underlying event is irrelevant.
                </p>
              </article>
              <article className="rounded-2xl border border-white/10 bg-[#081c17]/70 p-5">
                <div className="flex items-baseline justify-between gap-3">
                  <h3 className="text-sm font-semibold text-white">Incentive harvesting</h3>
                  <span className="text-2xl font-semibold text-[#B9F47F]">28%</span>
                </div>
                <p className="mt-3 text-sm leading-7 text-[#9EB0A8]">
                  Venues pay for flow — entry credits, price boosts, rebate tiers, cashback. Converted to cash at a
                  measured rate and recycled into inventory. Non-directional by definition.
                </p>
              </article>
            </div>
            <p className="mt-3 text-xs leading-6 text-[#72857C]">
              Core is executed systematically: fixed discovery rules, fixed sizing rules, no manual override.
            </p>
          </section>

          <div className="mt-10 grid gap-4 sm:grid-cols-2">
            <section className="rounded-2xl border border-white/10 bg-[#081c17]/70 p-6" aria-labelledby="layer-reserve">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[.18em] text-[#C7A566]">Layer 02</p>
                  <h2 id="layer-reserve" className="cinematic-display mt-1 text-2xl font-semibold tracking-[-.04em]">
                    Reserve, 8%
                  </h2>
                </div>
                <ShieldCheck size={20} className="text-[#C7A566]" aria-hidden="true" />
              </div>
              <p className="mt-2 text-sm font-medium text-[#DCEBE4]">Protects the rate. Deployed, not idle.</p>
              <p className="mt-3 text-sm leading-7 text-[#9EB0A8]">
                Reserve capital sits in money-market venues at 4–10% APR and is recallable inside a clearing window. At
                0.01–0.02% per day it does not fund the rate — it offsets the cost of holding a reserve at all.
              </p>
            </section>

            <section className="rounded-2xl border border-[#B9F47F]/20 bg-[#0b2420] p-6" aria-labelledby="layer-sleeve">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[.18em] text-[#B9F47F]">Layer 03</p>
                  <h2 id="layer-sleeve" className="cinematic-display mt-1 text-2xl font-semibold tracking-[-.04em]">
                    Sleeve, 4%
                  </h2>
                </div>
                <Sparkles size={20} className="text-[#B9F47F]" aria-hidden="true" />
              </div>
              <p className="mt-2 text-sm font-medium text-[#DCEBE4]">Absorbs variance. Ring-fenced.</p>
              <p className="mt-3 text-sm leading-7 text-[#9EB0A8]">
                Where quotes sit away from fair value on thin venues, positions are taken and closed inside the session.
                This layer can lose. It is capped at 4% of deployed notional so a bad week never touches Layer 01.
              </p>
              <span className="mt-4 inline-flex items-center gap-1.5 rounded-full border border-[#B9F47F]/25 bg-[#B9F47F]/10 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[.12em] text-[#D9FFB2]">
                <span className="size-1.5 animate-pulse rounded-full bg-[#B9F47F]" aria-hidden="true" />
                Live from 1 Dec 2026
              </span>
            </section>
          </div>

          <section className="mt-12" aria-labelledby="arithmetic">
            <h2 id="arithmetic" className="cinematic-display text-2xl font-semibold tracking-[-.04em]">
              The arithmetic
            </h2>
            <div className="mt-4 overflow-x-auto rounded-2xl border border-white/10">
              <table className="w-full min-w-[560px] border-collapse text-left text-xs">
                <caption className="sr-only">Contribution and directional risk by engine layer.</caption>
                <thead>
                  <tr className="border-b border-white/10 bg-[#0b2420]">
                    <th scope="col" className="px-4 py-3 text-[9px] font-semibold uppercase tracking-[.14em] text-[#9EB0A8]">Layer</th>
                    <th scope="col" className="px-4 py-3 text-[9px] font-semibold uppercase tracking-[.14em] text-[#9EB0A8]">Contribution</th>
                    <th scope="col" className="px-4 py-3 text-[9px] font-semibold uppercase tracking-[.14em] text-[#9EB0A8]">Directional risk</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {arithmetic.map((row) => (
                    <tr key={row.layer}>
                      <th scope="row" className="px-4 py-4 font-semibold text-[#E7D3A1]">{row.layer}</th>
                      <td className="px-4 py-4 text-[#DCEBE4]">{row.contribution}</td>
                      <td className="px-4 py-4 text-[#9EB0A8]">{row.risk}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-3 text-xs leading-6 text-[#72857C]">
              At 6–9 turns monthly, Layer 01 alone covers the published daily rates. Layers 02 and 03 widen the buffer —
              they are not load-bearing.
            </p>
          </section>

          <section className="mt-12" aria-labelledby="constraints">
            <h2 id="constraints" className="cinematic-display text-2xl font-semibold tracking-[-.04em]">
              Constraints
            </h2>
            <ul className="mt-4 grid gap-3 sm:grid-cols-2">
              {constraints.map(([label, detail]) => (
                <li key={label} className="rounded-2xl border border-white/10 bg-[#081c17]/70 p-4">
                  <p className="text-xs font-semibold text-[#F3F6F2]">{label}</p>
                  <p className="mt-1 text-xs leading-6 text-[#9EB0A8]">{detail}</p>
                </li>
              ))}
            </ul>
          </section>

          <section className="mt-12 rounded-2xl border border-white/10 bg-[#081c17]/70 p-6" aria-labelledby="capacity">
            <h2 id="capacity" className="cinematic-display text-2xl font-semibold tracking-[-.04em]">
              Capacity
            </h2>
            <p className="mt-3 text-sm leading-7 text-[#9EB0A8]">
              Spread capture has a ceiling. Above roughly USD 250,000 deployed, capture per turn compresses because
              individual venues stop accepting the notional the gaps require. The ceiling is a snapshot, not a wall — it
              lifts as the panel grows.
            </p>
          </section>

          <section className="mt-12" aria-labelledby="verification">
            <h2 id="verification" className="cinematic-display text-2xl font-semibold tracking-[-.04em]">
              Verification
            </h2>
            <ul className="mt-4 space-y-3">
              <li className="flex items-start gap-3 rounded-2xl border border-white/10 bg-[#081c17]/70 p-4">
                <BadgeCheck size={18} className="mt-0.5 shrink-0 text-[#B9F47F]" aria-hidden="true" />
                <p className="text-sm leading-6 text-[#9EB0A8]">
                  <Link href="/reports" className="font-semibold text-[#E7D3A1] underline underline-offset-4">
                    Monthly engine report
                  </Link>{' '}
                  — layer contribution, turnover, and net capture.
                </p>
              </li>
              <li className="flex items-start gap-3 rounded-2xl border border-white/10 bg-[#081c17]/70 p-4">
                <Activity size={18} className="mt-0.5 shrink-0 text-[#C7A566]" aria-hidden="true" />
                <p className="text-sm leading-6 text-[#9EB0A8]">Weekly treasury statement — reserve balance, recall window, and venue exposure.</p>
              </li>
              <li className="flex items-start gap-3 rounded-2xl border border-white/10 bg-[#081c17]/70 p-4">
                <Layers3 size={18} className="mt-0.5 shrink-0 text-[#C7A566]" aria-hidden="true" />
                <p className="text-sm leading-6 text-[#9EB0A8]">Reserve ratio — reserve capital against outstanding published-rate obligations.</p>
              </li>
            </ul>
          </section>

          <section className="mt-12 rounded-2xl border border-[#C7A566]/35 bg-[#081c17]/80 p-6" aria-labelledby="commitment">
            <h2 id="commitment" className="cinematic-display text-2xl font-semibold tracking-[-.04em]">
              The commitment
            </h2>
            <p className="mt-3 text-sm leading-7 text-[#DCEBE4]">
              Madallion pays a fixed daily rate. The engine returns a variable one. Where the engine runs below the
              published rate, the difference is met from the platform reserve. Where it runs above, the surplus rebuilds
              it. The rate is a commitment; the layers are how it is funded. Neither is a guarantee — principal can be
              lost.
            </p>
            <Link href="/fees" className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-[#B9F47F] underline underline-offset-4">
              See the full fee schedule <ArrowRight size={13} aria-hidden="true" />
            </Link>
          </section>

          <p className="mt-10 text-[11px] leading-5 text-[#72857C]">
            Under the hood: the pricing venues are sports-pricing markets. Same mechanics as any cross-venue spread
            desk, different asset class.
          </p>
          <p className="mt-3 border-t border-white/10 pt-5 text-[11px] leading-5 text-[#72857C]">
            Capital at risk. Rates follow the current plan catalogue.
          </p>
        </div>
      </main>
      <SiteFooter />
    </>
  )
}

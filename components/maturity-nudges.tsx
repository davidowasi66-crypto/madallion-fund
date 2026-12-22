'use client'

import Link from 'next/link'
import { useState } from 'react'
import { Bell, CalendarClock, CheckCircle2, RotateCw } from 'lucide-react'
import type { Investment } from '@/lib/investment-api'
import { acceptRolloverOffer } from '@/lib/investment-controls-api'
import { rolloverOfferOpen, rolloverOfferTerms } from '@/lib/payout-cadence'
import { formatTimestamp, toTimestamp } from '@/lib/pending-route'

const DAY = 24 * 60 * 60 * 1000
const money = (value: unknown) => `${(Number.isFinite(Number(value)) ? Number(value) : 0).toLocaleString('en-US')} USDT`

function maturityOf(investment: Investment): number | null {
  return toTimestamp(
    investment.maturity_at ??
      investment.ends_at ??
      investment.matures_at ??
      investment.maturity_date ??
      investment.end_date,
  )
}

function planName(investment: Investment): string {
  return investment.plan?.name ?? investment.plan_name ?? 'Investment'
}

export function MaturityNudges({ investments }: { investments: Investment[] }) {
  const [offerBusy, setOfferBusy] = useState(false)
  const [offerMessage, setOfferMessage] = useState('')
  const [offerError, setOfferError] = useState('')
  const now = Date.now()
  const dated = investments
    .map((investment) => ({ investment, maturity: maturityOf(investment) }))
    .filter((item): item is { investment: Investment; maturity: number } => item.maturity != null)
  const matured = dated.filter((item) => item.maturity <= now)
  const dueSoon = dated
    .filter((item) => item.maturity > now && item.maturity - now <= 14 * DAY)
    .sort((a, b) => a.maturity - b.maturity)
  const next = dated.filter((item) => item.maturity > now).sort((a, b) => a.maturity - b.maturity)[0]

  if (!next && !matured.length) return null

  const focus = dueSoon[0] ?? next
  const days = focus ? Math.max(1, Math.ceil((focus.maturity - now) / DAY)) : null
  const autoReinvest = (investment: Investment) =>
    investment.rollover_enabled === true || investment.metadata?.rollover_enabled === true
  const reinvestingMatured = matured.filter((item) => autoReinvest(item.investment)).length
  const maturedFirst = matured[0]
  const maturedHref = maturedFirst?.investment.id != null ? `#investment-${maturedFirst.investment.id}` : '#maturity-actions'
  const offerInvestment = focus && rolloverOfferOpen(focus.maturity, now) ? focus.investment : null
  const offerBonusBps = offerInvestment?.plan?.t3_bonus_bps

  async function acceptOffer() {
    if (!offerInvestment?.id || offerBusy || offerMessage) return
    setOfferBusy(true)
    setOfferError('')
    setOfferMessage('')
    try {
      const result = await acceptRolloverOffer(offerInvestment.id)
      if (!result || result.success === false) {
        setOfferError(result?.message ?? 'The ledger did not accept the rollover offer. Please try again.')
        return
      }
      setOfferMessage(result.message ?? `Rollover accepted. ${rolloverOfferTerms(planName(offerInvestment), offerBonusBps)}`)
    } catch (cause) {
      setOfferError(cause instanceof Error ? cause.message : 'Unable to accept the rollover offer.')
    } finally {
      setOfferBusy(false)
    }
  }

  return (
    <section className="rounded-3xl border border-[#dfe8e2] bg-white p-5 shadow-sm lg:border-white/10 lg:bg-[#0b2420]" aria-labelledby="maturity-watch-title">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[.18em] text-[#65a85c] lg:text-[#b9f47f]">Maturity watch</p>
          <h2 id="maturity-watch-title" className="mt-1 text-lg font-semibold text-[#0b4537] lg:text-white">
            {matured.length
              ? reinvestingMatured === matured.length
                ? 'Principal is rolling into the next term'
                : reinvestingMatured > 0
                  ? 'Maturity is processing'
                  : 'Principal is returning automatically'
              : `${days} days until your next maturity`}
          </h2>
          <p className="mt-1 text-xs leading-5 text-[#708079] lg:text-[#a8c7b8]">
            {matured.length
              ? reinvestingMatured === matured.length
                ? `${matured.length} matured ${matured.length === 1 ? 'investment has' : 'investments have'} auto-reinvest on and will renew for another term. Turn it off if you want the principal returned instead.`
                : reinvestingMatured > 0
                  ? `${matured.length} matured ${matured.length === 1 ? 'investment is' : 'investments are'} processing. Some renew and some return to Available; check each plan.`
                  : `${matured.length} matured ${matured.length === 1 ? 'investment is' : 'investments are'} returning to Available automatically. No claim step is needed.`
              : `${focus ? planName(focus.investment) : 'Your investment'} matures ${focus ? formatTimestamp(focus.maturity) : 'soon'}. ${focus && autoReinvest(focus.investment) ? 'Auto-reinvest is on, so the principal will renew for another term.' : 'Principal returns to Available automatically unless you opt in to rollover.'}`}
          </p>
        </div>
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-[#eef7eb] text-[#2f7a4a] lg:bg-[#183e31] lg:text-[#b9f47f]" aria-hidden="true">
          <CalendarClock size={18} />
        </span>
      </div>

      <div className="mt-4 grid gap-2 sm:grid-cols-3">
        <div className="rounded-2xl bg-[#f4f8f3] p-3 lg:bg-[#071a18]">
          <p className="text-[10px] font-semibold uppercase tracking-[.12em] text-[#829088]">Due in 14 days</p>
          <p className="mt-1 text-lg font-semibold text-[#0b4537] lg:text-white">{dueSoon.length}</p>
        </div>
        <div className="rounded-2xl bg-[#f4f8f3] p-3 lg:bg-[#071a18]">
          <p className="text-[10px] font-semibold uppercase tracking-[.12em] text-[#829088]">Matured</p>
          <p className="mt-1 text-lg font-semibold text-[#0b4537] lg:text-white">{matured.length}</p>
        </div>
        <div className="rounded-2xl bg-[#f4f8f3] p-3 lg:bg-[#071a18]">
          <p className="text-[10px] font-semibold uppercase tracking-[.12em] text-[#829088]">Next principal</p>
          <p className="mt-1 text-lg font-semibold text-[#0b4537] lg:text-white">{focus ? money(focus.investment.principal) : '—'}</p>
        </div>
      </div>

      {offerInvestment && (
        <div className="mt-4 rounded-2xl border border-[#d7e8c9] bg-[#f1f9ea] p-4 lg:border-[#b9f47f]/25 lg:bg-[#0b2f25]">
          <p className="text-[10px] font-bold uppercase tracking-[.14em] text-[#2f7a4a] lg:text-[#b9f47f]">
            T-{days} retention offer
          </p>
          <p className="mt-1 text-sm font-semibold text-[#0b4537] lg:text-white">Keep the principal in place</p>
          <p className="mt-1 text-xs leading-5 text-[#315b3d] lg:text-[#a8c7b8]">
            {rolloverOfferTerms(planName(offerInvestment), offerBonusBps)}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void acceptOffer()}
              disabled={offerBusy || Boolean(offerMessage)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0b4537] px-3 py-2 text-xs font-semibold text-white disabled:cursor-wait disabled:opacity-60 lg:bg-[#b9f47f] lg:text-[#071a18]"
            >
              {offerMessage ? <CheckCircle2 size={13} aria-hidden="true" /> : <RotateCw size={13} aria-hidden="true" />}
              {offerBusy ? 'Accepting…' : offerMessage ? 'Offer accepted' : 'Accept rollover offer'}
            </button>
            <Link
              href="/plans"
              className="inline-flex items-center rounded-xl border border-[#c9dfb8] px-3 py-2 text-xs font-semibold text-[#315b3d] lg:border-white/15 lg:text-white"
            >
              Compare tiers
            </Link>
          </div>
          {offerMessage && <p role="status" className="mt-2 text-[11px] leading-5 text-[#2f7a4a] lg:text-[#b9f47f]">{offerMessage}</p>}
          {offerError && <p role="alert" className="mt-2 text-[11px] leading-5 text-rose-700 lg:text-rose-300">{offerError}</p>}
        </div>
      )}

      <div className="mt-4 flex flex-wrap gap-2">
        <Link href="/plans" className="soft-3d-button inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold">
          <RotateCw size={13} aria-hidden="true" /> Reinvest (optional)
        </Link>
        <Link href="/dashboard/notifications" className="inline-flex items-center gap-1.5 rounded-xl border border-[#dfe8e2] px-3 py-2 text-xs font-semibold text-[#0b4537] lg:border-white/15 lg:text-white">
          <Bell size={13} aria-hidden="true" /> Maturity reminders
        </Link>
        {matured.length > 0 && (
          <a href={maturedHref} className="inline-flex items-center gap-1.5 rounded-xl border border-[#dfe8e2] px-3 py-2 text-xs font-semibold text-[#0b4537] lg:border-white/15 lg:text-white">
            Review matured plans
          </a>
        )}
      </div>
      <p className="mt-3 text-[11px] leading-5 text-[#829088]">
        Principal returns automatically at maturity. No claim step and no expiry. Reinvestment is optional.
        Reminder delivery follows your notification preferences.
      </p>
    </section>
  )
}

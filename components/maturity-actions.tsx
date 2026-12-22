'use client'

import Link from 'next/link'
import { Bell, CalendarClock, CheckCircle2, Clock3 } from 'lucide-react'
import type { Investment } from '@/lib/investment-api'
import { formatTimestamp, toTimestamp } from '@/lib/pending-route'
import { formatFeePct } from '@/lib/fee-schedule'
import { useFeeSchedule } from '@/lib/use-fee-schedule'
import { AUTO_ROLLOVER_CANCEL_DAYS_BEFORE } from '@/lib/payout-cadence'

const money = (value: unknown) => `${(Number.isFinite(Number(value)) ? Number(value) : 0).toLocaleString('en-US')} USDT`

export function MaturityActions({ investment }: { investment: Investment }) {
  const { schedule } = useFeeSchedule()
  const maturity = toTimestamp(
    investment.maturity_at ?? investment.ends_at ?? investment.matures_at ?? investment.maturity_date ?? investment.end_date,
  )
  const matured = maturity != null && maturity <= Date.now()
  const status = String(investment.status ?? '').toLowerCase()
  const settled = /settled|completed|paid|matured/.test(status)
  const autoReinvest =
    investment.rollover_enabled === true || investment.metadata?.rollover_enabled === true

  return (
    <section id="maturity-actions" className="rounded-2xl border border-[#dfe8e2] bg-white p-4" aria-label="Maturity">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[.16em] text-[#65a85c]">At maturity</p>
          <h3 className="mt-1 text-sm font-semibold text-[#0b4537]">
            {settled
              ? autoReinvest
                ? 'Principal rolled into the next term'
                : 'Principal returned automatically'
              : matured
                ? autoReinvest
                  ? 'Principal is rolling into the next term'
                  : 'Principal is returning automatically'
                : autoReinvest
                  ? 'Principal is set to roll over'
                  : 'Principal returns automatically'}
          </h3>
          <p className="mt-1 text-xs text-[#708079]">
            {maturity ? `Matures ${formatTimestamp(maturity)} · principal ${money(investment.principal)}` : 'Maturity date not reported by the ledger yet.'}
          </p>
        </div>
        {settled
          ? <CheckCircle2 size={18} className="shrink-0 text-[#65a85c]" aria-hidden="true" />
          : <CalendarClock size={18} className="shrink-0 text-[#65a85c]" aria-hidden="true" />}
      </div>

      <div className="mt-3 rounded-xl bg-[#f4f8f3] px-3 py-3">
        <p className="flex items-start gap-2 text-xs leading-5 text-[#60716b]">
          {settled
            ? <CheckCircle2 size={14} className="mt-0.5 shrink-0 text-[#2f7a4a]" aria-hidden="true" />
            : <Clock3 size={14} className="mt-0.5 shrink-0 text-[#2f7a4a]" aria-hidden="true" />}
          {settled
            ? autoReinvest
              ? 'The ledger has renewed the principal for another term.'
              : 'The ledger has returned the principal to Available.'
            : matured
              ? autoReinvest
                ? 'The ledger is renewing the principal for another term. Turn auto-reinvest off if you want it returned instead.'
                : 'The ledger is processing the automatic return. No action is needed.'
              : autoReinvest
                ? `Auto-reinvest is on. The principal will renew for another term at maturity. You can turn it off any time before T-${AUTO_ROLLOVER_CANCEL_DAYS_BEFORE}.`
                : `No claim step and no expiry. Principal and settled earnings return to Available automatically. We will notify you at T-${AUTO_ROLLOVER_CANCEL_DAYS_BEFORE}; rolling over is optional.`}
        </p>
        <p className="mt-2 text-[11px] leading-4 text-[#829088]">
          {schedule
            ? `Maturity principal return: ${formatFeePct(schedule.maturity_principal.feeBps)} fee. No minimum.`
            : 'Maturity fee is unavailable until the ledger returns the fee policy.'}
        </p>
      </div>

      <Link href="/dashboard/notifications" className="mt-3 inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#2f7a4a] underline">
        <Bell size={11} aria-hidden="true" />Maturity reminders
      </Link>
    </section>
  )
}

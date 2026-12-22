'use client'

import useSWR from 'swr'
import Link from 'next/link'
import { Clock3, Wallet } from 'lucide-react'
import { getReferralCredits } from '@/lib/member-routes'
import {
  REFERRAL_CLAWBACK_DAYS,
  REFERRAL_DAILY_CREDITED_LIMIT,
  ONE_TIME_DEVICE_FINGERPRINT_LIMIT,
  referralRewardRangeLabel,
} from '@/lib/referral-rewards'
import { useFeeSchedule } from '@/lib/use-fee-schedule'
import { antiThrottleSwrConfig } from '@/lib/swr'

const money = (value: number) => `${(Number.isFinite(value) ? value : 0).toLocaleString('en-US')} USDT`

export function ReferralPaymentCard({
  available,
  qualified,
  rewardRange,
}: {
  available: number
  qualified: number | null
  rewardRange: { min: number; max: number }
}) {
  const { schedule } = useFeeSchedule()
  const hasCount = qualified != null && Number.isFinite(Number(qualified))
  const minimum = schedule?.first_withdrawal.minimumAmount ?? null
  const ready = minimum != null && available >= minimum
  const remaining = minimum == null ? null : Math.max(0, minimum - available)
  const hasReward = rewardRange.max > 0

  return (
    <section className="mt-4 rounded-3xl border border-white/10 soft-3d p-5" aria-labelledby="referral-payment-title">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[.18em] text-[#C7A566]">Referral payments</p>
          <h2 id="referral-payment-title" className="mt-1 text-lg font-semibold text-[#F3F6F2]">
            {hasReward ? `Up to ${money(rewardRange.max)} per qualified referral` : 'Reward set by the activated plan'}
          </h2>
        </div>
        <Wallet size={18} className="shrink-0 text-[#C7A566]" aria-hidden="true" />
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3">
        <div className="rounded-2xl border border-white/10 soft-3d-soft p-3">
          <p className="text-[10px] font-semibold uppercase tracking-[.12em] text-[#94A69D]">Available to withdraw</p>
          <p className="mt-2 text-sm font-semibold text-[#F3F6F2]">{money(available)}</p>
        </div>
        <div className="rounded-2xl border border-white/10 soft-3d-soft p-3">
          <p className="text-[10px] font-semibold uppercase tracking-[.12em] text-[#94A69D]">Qualified referrals</p>
          <p className="mt-2 text-sm font-semibold text-[#F3F6F2]">{hasCount ? Number(qualified) : '—'}</p>
        </div>
      </div>

      <p className="mt-3 text-xs leading-5 text-[#A8C7B8]">
        When someone you invite activates an investment, your reward follows the plan they chose
        ({referralRewardRangeLabel(rewardRange)}). The live plan catalogue shows the exact reward per tier. Rewards pay
        once per referred user per tier and are clawed back if the position exits within {REFERRAL_CLAWBACK_DAYS} days.
      </p>
      <p className="mt-2 text-[11px] leading-5 text-[#94A69D]">
        Second-level commission is set by the affiliate policy and taken from the first-level reward — not added on
        top.
      </p>
      <p className="mt-1 text-[11px] leading-5 text-[#94A69D]">
        One-time plans are limited to {ONE_TIME_DEVICE_FINGERPRINT_LIMIT} per device fingerprint. More than {REFERRAL_DAILY_CREDITED_LIMIT} new credited referrals in a day
        triggers manual review.
      </p>

      {minimum == null ? (
        <p className="mt-3 rounded-xl bg-white/[.045] px-3 py-2 text-[11px] leading-5 text-[#A8C7B8]">
          Withdrawal minimums are unavailable until the ledger returns the fee policy.
        </p>
      ) : ready ? (
        <Link
          href="/dashboard/wallet?mode=withdraw"
          className="soft-3d-button mt-4 flex w-full items-center justify-center rounded-2xl py-3 text-sm font-semibold"
        >
          Withdraw referral earnings
        </Link>
      ) : (
        <div className="mt-3 rounded-xl bg-white/[.045] px-3 py-2 text-[11px] leading-5 text-[#A8C7B8]">
          Withdrawals open at {money(minimum)} for your first non-Polygon withdrawal and {money(schedule?.on_demand_withdrawal.minimumAmount ?? 0)} after that. Earn {money(remaining ?? 0)} more in referral payments to reach the first minimum.
        </div>
      )}
    </section>
  )
}

export function ReferralCreditsHistory() {
  const { schedule } = useFeeSchedule()
  const { data, error, isLoading } = useSWR('referral-credit-summary', getReferralCredits, antiThrottleSwrConfig)

  const qualifiedCount = Number(data?.qualified)
  const capProgress =
    data && data.cap > 0 ? Math.min(100, Math.round((data.lifetime / data.cap) * 100)) : null

  return (
    <section className="mt-4 rounded-3xl border border-white/10 soft-3d p-5" aria-labelledby="referral-history-title">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 id="referral-history-title" className="text-lg font-semibold text-[#F3F6F2]">Referral wallet</h2>
          <p className="mt-1 text-xs leading-5 text-[#94A69D]">Referral payments available now, on hold, and earned over the life of your account. Credit is earned when an invited member funds their wallet and makes an investment.</p>
        </div>
        <Wallet size={18} className="shrink-0 text-[#C7A566]" aria-hidden="true" />
      </div>

      <div className="mt-4" aria-live="polite">
        {isLoading ? (
          <p className="py-4 text-xs text-[#94A69D]">Loading referral credits…</p>
        ) : error ? (
          <p role="alert" className="py-4 text-xs text-rose-300">Referral payments are temporarily unavailable.</p>
        ) : data == null ? (
          <p className="flex items-start gap-2 py-4 text-xs leading-5 text-[#94A69D]">
            <Clock3 size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
            Referral totals are not available yet. Your referral code above still works.
          </p>
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-2xl border border-white/10 soft-3d-soft p-4">
                <p className="text-[10px] font-bold uppercase tracking-[.14em] text-[#94A69D]">Available to withdraw</p>
                <p className="mt-1 text-lg font-semibold text-[#F3F6F2]">{money(data.available)}</p>
                {data.pending_hold > 0 && (
                  <p className="mt-1 text-[11px] text-[#a36d2c]">{money(data.pending_hold)} on hold</p>
                )}
              </div>
              <div className="rounded-2xl border border-white/10 soft-3d-soft p-4">
                <p className="text-[10px] font-bold uppercase tracking-[.14em] text-[#94A69D]">Lifetime referral payments</p>
                <p className="mt-1 text-lg font-semibold text-[#F3F6F2]">{money(data.lifetime)}</p>
                {data.cap > 0 && <p className="mt-1 text-[11px] text-[#94A69D]">Cap {money(data.cap)} · excess is recorded as a shortfall</p>}
                {data.monthly_cap != null && data.monthly_cap > 0 && (
                  <p className="mt-1 text-[11px] text-[#94A69D]">
                    Monthly cap {money(data.monthly_cap)}
                    {data.carry_forward != null && data.carry_forward > 0 ? ` · ${money(data.carry_forward)} carried once` : ''}
                  </p>
                )}
              </div>
              <div className="rounded-2xl border border-white/10 soft-3d-soft p-4">
                <p className="text-[10px] font-bold uppercase tracking-[.14em] text-[#94A69D]">Referrals</p>
                <p className="mt-1 text-lg font-semibold text-[#F3F6F2]">{data.referrals ?? '—'}</p>
                <p className="mt-1 text-[11px] text-[#94A69D]">
                  {Number.isFinite(qualifiedCount) ? `${qualifiedCount} qualified` : 'Qualification pending'}
                </p>
              </div>
              <div className="rounded-2xl border border-white/10 soft-3d-soft p-4">
                <p className="text-[10px] font-bold uppercase tracking-[.14em] text-[#94A69D]">Hold policy</p>
                <p className="mt-1 text-sm font-semibold text-[#F3F6F2]">
                  {data.pending_hold > 0 ? 'Some credit is still on hold' : 'No credit on hold'}
                </p>
                <p className="mt-1 text-[11px] text-[#94A69D]">
                  Referral payments are credited to your wallet after the invited member activates an investment.{' '}
                  {schedule
                    ? `Withdrawals open at ${money(schedule.first_withdrawal.minimumAmount)} for your first non-Polygon withdrawal and ${money(schedule.on_demand_withdrawal.minimumAmount)} after that.`
                    : 'Withdrawal minimums appear when the ledger returns the fee policy.'}
                </p>
              </div>
            </div>

            {capProgress != null && (
              <div className="mt-4">
                <div className="h-2 overflow-hidden rounded-full bg-[#eef2ee]" role="presentation">
                  <div className="h-full rounded-full bg-gradient-to-r from-[#8fe35c] to-[#0b4537]" style={{ width: `${capProgress}%` }} />
                </div>
                <p className="mt-2 text-[11px] text-[#94A69D]">{capProgress}% of the lifetime referral cap used.</p>
              </div>
            )}
          </>
        )}
      </div>
    </section>
  )
}

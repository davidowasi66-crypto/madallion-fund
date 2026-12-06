import Link from 'next/link'
import { HelpCircle } from 'lucide-react'
import {
  REFERRAL_CLAWBACK_DAYS,
  REFERRAL_DAILY_CREDITED_LIMIT,
  REFERRAL_TRIAL_FLAT_USDT,
  SECOND_LEVEL_BPS,
  SECOND_LEVEL_MIN_TIER,
  SELF_REFERRAL_MAX_LINKED_ACCOUNTS,
  referralRewardRangeLabel,
} from '@/lib/referral-rewards'
import { FEE_SCHEDULE, formatFeePct, formatUsdt } from '@/lib/fee-schedule'
import {
  AUTO_ROLLOVER_CANCEL_DAYS_BEFORE,
  GROWTH_MODE_COMPOUND_PCT,
  GROWTH_MODE_RATE_BONUS_BPS,
  LOCK_BOOST_RATE_BONUS_BPS,
  ROLLOVER_OFFER_BONUS_BPS,
  ROLLOVER_OFFER_DAYS_BEFORE,
  TRIAL_MAX_DAYS,
} from '@/lib/payout-cadence'

const feeScheduleText = [
  `${FEE_SCHEDULE.maturity_principal.label}: ${formatFeePct(FEE_SCHEDULE.maturity_principal.feeBps)}.`,
  `${FEE_SCHEDULE.scheduled_settlement.label}: ${formatFeePct(FEE_SCHEDULE.scheduled_settlement.feeBps)} with a minimum settlement of ${formatUsdt(FEE_SCHEDULE.scheduled_settlement.minimumAmount)}.`,
  `${FEE_SCHEDULE.first_withdrawal.label}: ${formatFeePct(FEE_SCHEDULE.first_withdrawal.feeBps)} with a ${formatUsdt(FEE_SCHEDULE.first_withdrawal.minimumAmount)} minimum.`,
  `${FEE_SCHEDULE.on_demand_withdrawal.label}: ${formatFeePct(FEE_SCHEDULE.on_demand_withdrawal.feeBps)} with a ${formatUsdt(FEE_SCHEDULE.on_demand_withdrawal.minimumAmount)} minimum.`,
].join(' ')

const items: Array<[string, string]> = [
  [
    'Are returns guaranteed?',
    'No. Investment always involves risk. Any projections on this site are illustrative and should never be read as a promise of performance.',
  ],
  [
    'How do payouts work?',
    'Interest accrues daily and settles on the plan cadence: Trial pays upfront, Starter–Silver settle weekly or biweekly, and Gold–Diamond settle monthly on the 30th. Principal returns automatically at maturity with no claim step.',
  ],
  [
    'What happens if I need my money early?',
    'Early exit is available on non-Trial plans. It carries a 5% principal penalty and unpaid interest is forfeited. The Trial plan has no early withdrawal.',
  ],
  [
    'What is growth mode?',
    `Growth mode compounds ${GROWTH_MODE_COMPOUND_PCT}% of earnings daily for the fixed term at +${(GROWTH_MODE_RATE_BONUS_BPS / 100).toFixed(2)}%/day. It makes no settlements until the term ends, so the balance climbs instead of paying out.`,
  ],
  [
    'What is the T-3 rollover offer?',
    `Three days before maturity you can roll into the same tier at +${(ROLLOVER_OFFER_BONUS_BPS / 100).toFixed(2)}%/day for one term. The principal stays in place, and the offer is optional.`,
  ],
  [
    'How does auto-rollover work?',
    `You can opt in to renew at maturity at the same rate. It covers one term by default, and you can cancel any time before T-${AUTO_ROLLOVER_CANCEL_DAYS_BEFORE}. At T-${ROLLOVER_OFFER_DAYS_BEFORE}, the optional rollover offer may add +${(ROLLOVER_OFFER_BONUS_BPS / 100).toFixed(2)}%/day for one term.`,
  ],
  [
    'Can I add to an active position?',
    'Yes. Top up an active position at the same daily rate, up to the tier cap. The added principal joins the existing position, so you do not need a second deposit or a new plan.',
  ],
  [
    'What is a lock boost?',
    `You can voluntarily extend an active term mid-flight. The extension earns an extra ${(LOCK_BOOST_RATE_BONUS_BPS / 100).toFixed(2)}%/day, and your current term stays unchanged.`,
  ],
  ['What fees apply?', feeScheduleText],
  [
    'What are the minimums?',
    `Wallet deposits and plan amounts start at 10 USDT. First withdrawal: ${formatUsdt(FEE_SCHEDULE.first_withdrawal.minimumAmount)}. On-demand withdrawal: ${formatUsdt(FEE_SCHEDULE.on_demand_withdrawal.minimumAmount)}. Scheduled settlement: ${formatUsdt(FEE_SCHEDULE.scheduled_settlement.minimumAmount)}.`,
  ],
  [
    'How do referral payments work?',
    `Referral payments are paid on activation, once per referred user per tier. Trial pays a flat ${REFERRAL_TRIAL_FLAT_USDT} USDT. Other tiers pay ${referralRewardRangeLabel()} according to the plan the invitee activates. A referral is clawed back if the referred position exits within ${REFERRAL_CLAWBACK_DAYS} days. Second-level commission is ${SECOND_LEVEL_BPS / 100}% for ${SECOND_LEVEL_MIN_TIER}+ plans and is paid out of the first-level reward, not on top.`,
  ],
  [
    'What are the referral cap rules?',
    `A deposit above a tier cap is rejected with the cap amount and the next tier to use; it is never silently truncated. Commission above a cap pays the cap and records the shortfall. The affiliate monthly cap pays pro-rata, carries the remainder to the next month once, then expires. Self-referral is allowed once per wallet cluster and is reviewed above ${SELF_REFERRAL_MAX_LINKED_ACCOUNTS} linked accounts.`,
  ],
  [
    'How do you prevent referral abuse?',
    `Trial is limited to one per device fingerprint, not one per wallet. Commission pays only on the first activation per tier and is clawed back if the position exits within ${REFERRAL_CLAWBACK_DAYS} days. More than ${REFERRAL_DAILY_CREDITED_LIMIT} new credited referrals in a day triggers manual review. Linked accounts are clustered on IP, device fingerprint, and funding wallet and are flagged above ${SELF_REFERRAL_MAX_LINKED_ACCOUNTS}. Trial principal is locked for the full ${TRIAL_MAX_DAYS} days with no early exit.`,
  ],
  [
    'Can I see my referral downline?',
    'Yes. Your referral page lists the people who joined with your invite link or code and shows whether each one is pending or qualified.',
  ],
  [
    'How is my information handled?',
    'We use practical security controls and only collect information needed to operate and support your account.',
  ],
]

export default function FaqPage() {
  return (
    <main className="cinematic-page film-grain min-h-screen bg-[#06130F] px-5 py-8 text-[#eaf2ed] sm:px-8">
      <div className="mx-auto max-w-3xl">
        <Link href="/" className="font-bold text-[#0b4537]">Madallion fund</Link>
        <div className="mt-20">
          <p className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[.18em] text-[#65a85c]">
            <HelpCircle size={14} aria-hidden="true" /> FAQ
          </p>
          <h1 className="mt-3 text-5xl font-semibold tracking-[-.06em] text-[#0b4537]">Good questions deserve clear answers.</h1>
        </div>
        <div className="mt-12 divide-y divide-[#dfe8e2] border-y border-[#dfe8e2]">
          {items.map(([q, a]) => (
            <article key={q} className="py-7">
              <h2 className="flex items-start gap-2.5 text-xl font-semibold text-[#0b4537]">
                <HelpCircle size={20} className="mt-0.5 shrink-0" aria-hidden="true" />
                {q}
              </h2>
              <p className="mt-3 text-sm leading-7 text-[#708079]">{a}</p>
            </article>
          ))}
        </div>
      </div>
    </main>
  )
}

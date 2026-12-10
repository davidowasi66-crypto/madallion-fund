import Link from 'next/link'
import { HelpCircle } from 'lucide-react'
import {
  REFERRAL_CLAWBACK_DAYS,
  REFERRAL_DAILY_CREDITED_LIMIT,
  SELF_REFERRAL_MAX_LINKED_ACCOUNTS,
} from '@/lib/referral-rewards'

const feeScheduleText =
  'Fees and minimums follow the live ledger fee policy. The plans page, calculator, and withdrawal screens show the current rates and minimums before you confirm.'

const items: Array<[string, string]> = [
  [
    'Are returns guaranteed?',
    'No. Investment always involves risk. Any projections on this site are illustrative and should never be read as a promise of performance.',
  ],
  [
    'How do payouts work?',
    'Interest accrues daily and settles internally on the cadence shown on each live plan: daily for Trial, Starter, Bronze and Silver; monthly for Gold and Platinum; at maturity for Diamond. Principal returns automatically at maturity with no claim step.',
  ],
  [
    'What happens if I need my money early?',
    'Eligible plans allow one partial early exit per position, from day 7 until 7 days before maturity, for up to 30% of the original principal. The penalty is 3% of the amount exited. Unpaid accrued interest on that slice is paid with the exit, and the remaining principal keeps the same rate and maturity date.',
  ],
  [
    'What is growth mode?',
    'Growth mode compounds earnings daily for the fixed term. It makes no settlements until the term ends, so the balance climbs instead of paying out. The live plan card shows any growth bonus before you opt in.',
  ],
  [
    'What is the T-3 rollover offer?',
    'Shortly before maturity you can roll into the same tier for one term. The principal stays in place, and the offer is optional. The live plan sets any rollover bonus.',
  ],
  [
    'How does auto-rollover work?',
    'You can opt in to renew at maturity at the same rate. It covers one term by default, and you can cancel before the cut-off shown on the live plan. The optional rollover offer may add a bonus for one term, set by the live plan.',
  ],
  [
    'Can I add to an active position?',
    'Yes. Top up an active position at the same daily rate, up to the tier cap. The added principal joins the existing position, so you do not need a second deposit or a new plan.',
  ],
  [
    'What is a lock boost?',
    'You can voluntarily extend an active term mid-flight. The extension bonus is set by the live plan, and your current term stays unchanged.',
  ],
  ['What fees apply?', feeScheduleText],
  [
    'What are the minimums?',
    'The headline withdrawal minimum is 10 USDT. Rail minimums are lower: Polygon 5 USDT, BEP20 10 USDT, and TRC20 25 USDT. The first withdrawal is free on Polygon. Each plan card shows its investment minimum and maximum before you invest.',
  ],
  [
    'How do referral payments work?',
    `Referral payments are paid on activation, once per referred user per tier. The reward is set by the plan the invitee activates and is shown in the live plan catalogue. A referral is clawed back if the referred position exits within ${REFERRAL_CLAWBACK_DAYS} days.`,
  ],
  [
    'What are the referral cap rules?',
    `A deposit above a tier cap is rejected with the cap amount and the next tier to use; it is never silently truncated. Commission above a cap pays the cap and records the shortfall. The affiliate monthly cap pays pro-rata, carries the remainder to the next month once, then expires. Self-referral is allowed once per wallet cluster and is reviewed above ${SELF_REFERRAL_MAX_LINKED_ACCOUNTS} linked accounts.`,
  ],
  [
    'How do you prevent referral abuse?',
    `One-time plans are limited to one per device fingerprint, not one per wallet. Commission pays only on the first activation per tier and is clawed back if the position exits within ${REFERRAL_CLAWBACK_DAYS} days. More than ${REFERRAL_DAILY_CREDITED_LIMIT} new credited referrals in a day triggers manual review. Linked accounts are clustered on IP, device fingerprint, and funding wallet and are flagged above ${SELF_REFERRAL_MAX_LINKED_ACCOUNTS}. Principal on a one-time plan stays locked for the term shown on its live plan card.`,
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

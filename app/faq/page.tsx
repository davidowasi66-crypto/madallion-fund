'use client'

import Link from 'next/link'
import { useMemo, useState } from 'react'
import { ChevronDown, HelpCircle, Search } from 'lucide-react'
import {
  REFERRAL_CLAWBACK_DAYS,
  REFERRAL_DAILY_CREDITED_LIMIT,
  SELF_REFERRAL_MAX_LINKED_ACCOUNTS,
} from '@/lib/referral-rewards'
import { MIN_DEPOSIT_USDT, MIN_WITHDRAWAL_USDT, WITHDRAWAL_RAIL_MINIMUMS } from '@/lib/program-limits'
import { EARLY_EXIT_FEE_PCT, formatFeePct } from '@/lib/fee-schedule'
import { useFeeSchedule } from '@/lib/use-fee-schedule'
import { SiteHeader } from '@/components/site-header'
import { SiteFooter } from '@/components/site-footer'

const CATEGORIES = ['All', 'Basics', 'Fees & limits', 'Growth', 'Referrals', 'Account'] as const
type Category = (typeof CATEGORIES)[number]

const feeScheduleText =
  'Fees and minimums follow the live ledger fee policy. The plans page, calculator, and withdrawal screens show the current rates and minimums before you confirm.'

const earlyExitQuestion = 'What happens if I need my money early?'

const items: Array<{ q: string; a: string; category: Exclude<Category, 'All'> }> = [
  {
    category: 'Basics',
    q: 'Are returns guaranteed?',
    a: 'No. Investment always involves risk. Any projections on this site are illustrative and should never be read as a promise of performance.',
  },
  {
    category: 'Basics',
    q: 'How are deposits and custody handled?',
    a: `Direct USDT deposits are supported on BEP20, Polygon, and TRC20. Other coins auto-convert to USDT through our multi-coin checkout. Deposits start at ${MIN_DEPOSIT_USDT} USDT. Custody is split 80% cold / 20% hot, and every movement is recorded on the double-entry ledger.`,
  },
  {
    category: 'Basics',
    q: 'How do payouts work?',
    a: 'Payout cadence follows the plan. Trial is a one-time entry tier that settles daily and does not allow partial early exit. Starter, Bronze and Silver also settle daily; Gold and Platinum settle monthly; Diamond settles at maturity. Monthly settlements use the configured day, or the last day when the month is shorter. Principal returns automatically at maturity with no claim step.',
  },
  {
    category: 'Fees & limits',
    q: earlyExitQuestion,
    a: '',
  },
  {
    category: 'Growth',
    q: 'What is growth mode?',
    a: 'Growth mode compounds earnings daily for the fixed term. It makes no settlements until the term ends, so the balance climbs instead of paying out. The live plan card shows any growth bonus before you opt in.',
  },
  {
    category: 'Growth',
    q: 'What is the T-3 rollover offer?',
    a: 'Shortly before maturity you can roll into the same tier for one term. The principal stays in place, and the offer is optional. The live plan sets any rollover bonus.',
  },
  {
    category: 'Growth',
    q: 'How does auto-rollover work?',
    a: 'You can opt in to renew at maturity at the same rate. It covers one term by default, and you can cancel before the cut-off shown on the live plan. The optional rollover offer may add a bonus for one term, set by the live plan.',
  },
  {
    category: 'Growth',
    q: 'Can I add to an active position?',
    a: 'Yes. Top up an active position at the same daily rate, up to the tier cap. The added principal joins the existing position, so you do not need a second deposit or a new plan.',
  },
  {
    category: 'Growth',
    q: 'What is a lock boost?',
    a: 'You can voluntarily extend an active term mid-flight. The extension bonus is set by the live plan, and your current term stays unchanged.',
  },
  {
    category: 'Fees & limits',
    q: 'What fees apply?',
    a: feeScheduleText,
  },
  {
    category: 'Fees & limits',
    q: 'What are the withdrawal minimums?',
    a: `The headline withdrawal minimum is ${MIN_WITHDRAWAL_USDT} USDT. Rail minimums are lower: Polygon ${WITHDRAWAL_RAIL_MINIMUMS.POLYGON} USDT, BEP20 ${WITHDRAWAL_RAIL_MINIMUMS.BEP20} USDT, and TRC20 ${WITHDRAWAL_RAIL_MINIMUMS.TRC20} USDT. The first withdrawal is free on Polygon. Each plan card shows its investment minimum and maximum before you invest.`,
  },
  {
    category: 'Referrals',
    q: 'How do referral payments work?',
    a: `Referral payments are paid on activation, once per referred user per tier. The reward is set by the plan the invitee activates and is shown in the live plan catalogue. A referral is clawed back if the referred position exits within ${REFERRAL_CLAWBACK_DAYS} days.`,
  },
  {
    category: 'Referrals',
    q: 'What are the referral cap rules?',
    a: `A deposit above a tier cap is rejected with the cap amount and the next tier to use; it is never silently truncated. Commission above a cap pays the cap and records the shortfall. The affiliate monthly cap pays pro-rata, carries the remainder to the next month once, then expires. Self-referral is allowed once per wallet cluster and is reviewed above ${SELF_REFERRAL_MAX_LINKED_ACCOUNTS} linked accounts.`,
  },
  {
    category: 'Referrals',
    q: 'How do you prevent referral abuse?',
    a: `One-time plans are limited to one per device fingerprint, not one per wallet. Commission pays only on the first activation per tier and is clawed back if the position exits within ${REFERRAL_CLAWBACK_DAYS} days. More than ${REFERRAL_DAILY_CREDITED_LIMIT} new credited referrals in a day triggers manual review. Linked accounts are clustered on IP, device fingerprint, and funding wallet and are flagged above ${SELF_REFERRAL_MAX_LINKED_ACCOUNTS}. Principal on a one-time plan stays locked for the term shown on its live plan card.`,
  },
  {
    category: 'Referrals',
    q: 'Can I see my referral downline?',
    a: 'Yes. Your referral page lists the people who joined with your invite link or code and shows whether each one is pending or qualified.',
  },
  {
    category: 'Account',
    q: 'How is my information handled?',
    a: 'We use practical security controls and only collect information needed to operate and support your account.',
  },
]

export default function FaqPage() {
  const { policy } = useFeeSchedule()
  const earlyExitBps = policy?.early_exit_fee_bps
  const earlyExitAnswer =
    `Eligible plans allow one partial early exit per position, from day 7 until 7 days before maturity, for up to 30% of the original principal. ` +
    `The penalty is ${earlyExitBps != null ? formatFeePct(earlyExitBps) : `${EARLY_EXIT_FEE_PCT}%`} of the amount exited. ` +
    'Unpaid accrued interest on that slice is paid with the exit, and the remaining principal keeps the same rate and maturity date.'
  const [category, setCategory] = useState<Category>('All')
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(earlyExitQuestion)

  const resolved = useMemo(
    () => items.map((item) => (item.q === earlyExitQuestion ? { ...item, a: earlyExitAnswer } : item)),
    [earlyExitAnswer],
  )
  const filtered = useMemo(() => {
    const search = query.trim().toLowerCase()
    return resolved.filter((item) => {
      const categoryMatch = category === 'All' || item.category === category
      const searchMatch = !search || `${item.q} ${item.a}`.toLowerCase().includes(search)
      return categoryMatch && searchMatch
    })
  }, [category, query, resolved])

  return (
    <>
      <SiteHeader />
      <main className="cinematic-page film-grain min-h-screen bg-[#06130F] px-5 py-10 text-[#F3F6F2] sm:px-8">
        <div className="mx-auto max-w-4xl">
          <div className="max-w-2xl">
            <p className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[.18em] text-[#C7A566]">
              <HelpCircle size={14} aria-hidden="true" /> FAQ
            </p>
            <h1 className="mt-3 text-4xl font-semibold tracking-[-.06em] sm:text-5xl">Good questions deserve clear answers.</h1>
            <p className="mt-4 text-sm leading-6 text-[#9EB0A8]">
              Search the common questions or filter by topic. Plan-specific terms always come from the live catalogue.
            </p>
          </div>

          <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
            <label className="relative block flex-1">
              <span className="sr-only">Search FAQs</span>
              <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#72857C]" aria-hidden="true" />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search questions"
                className="w-full rounded-xl border border-white/10 bg-[#081c17] py-2.5 pl-9 pr-3 text-sm text-white outline-none focus:border-[#C7A566]"
              />
            </label>
            <span className="text-xs text-[#72857C]">{filtered.length} of {resolved.length} questions</span>
          </div>

          <div className="mt-4 flex flex-wrap gap-2" role="tablist" aria-label="FAQ categories">
            {CATEGORIES.map((value) => (
              <button
                key={value}
                type="button"
                role="tab"
                aria-selected={category === value}
                onClick={() => setCategory(value)}
                className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${category === value ? 'border-[#C7A566] bg-[#C7A566] text-[#171208]' : 'border-white/10 bg-white/[.03] text-[#A8C7B8] hover:border-white/20'}`}
              >
                {value}
              </button>
            ))}
          </div>

          <div className="mt-6 divide-y divide-white/10 border-y border-white/10">
            {filtered.length === 0 ? (
              <p className="py-8 text-sm text-[#9EB0A8]">No questions match that search. Try a different word or topic.</p>
            ) : (
              filtered.map((item) => {
                const expanded = open === item.q
                return (
                  <article key={item.q} className="py-5">
                    <button
                      type="button"
                      onClick={() => setOpen(expanded ? '' : item.q)}
                      aria-expanded={expanded}
                      className="flex w-full items-start justify-between gap-4 text-left"
                    >
                      <span className="text-base font-semibold text-[#F3F6F2] sm:text-lg">{item.q}</span>
                      <ChevronDown size={18} className={`mt-0.5 shrink-0 text-[#C7A566] transition-transform ${expanded ? 'rotate-180' : ''}`} aria-hidden="true" />
                    </button>
                    {expanded && <p className="mt-3 max-w-3xl text-sm leading-7 text-[#9EB0A8]">{item.a}</p>}
                  </article>
                )
              })
            )}
          </div>

          <div className="mt-8 rounded-2xl border border-white/10 bg-[#081c17]/70 p-5 text-sm text-[#9EB0A8]">
            Still need help? <Link href="/proof" className="font-semibold text-[#C7A566] underline underline-offset-2">Review public proof</Link> or contact the team from the footer.
          </div>
        </div>
      </main>
      <SiteFooter />
    </>
  )
}

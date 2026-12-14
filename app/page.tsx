'use client'

import Link from 'next/link'
import { useState } from 'react'
import useSWR from 'swr'
import { antiThrottleSwrConfig } from '@/lib/swr'
import {
  ArrowRight,
  BarChart3,
  Calculator,
  Check,
  ChevronDown,
  CircleDollarSign,
  Clock3,
  HelpCircle,
  Layers,
  LayoutGrid,
  LockKeyhole,
  LogIn,
  Menu,
  Route,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  UserPlus,
  Wallet,
  X,
} from 'lucide-react'
import { ActivityTicker } from '@/components/activity-ticker'
import { PlanCalculator } from '@/components/investment-widgets'
import { LandingPlanCard } from '@/components/landing-plan-card'
import { PlanComparisonTable } from '@/components/plan-comparison-table'
import { PublicStats } from '@/components/public-stats'
import { getPlans, planDailyRate, planIsPaused, PLANS_KEY } from '@/lib/investment-api'
import { referralRewardRange, referralRewardRangeLabel, referralRewardTiers } from '@/lib/referral-rewards'

const BRAND = 'Madallion fund'

const money = (value: number) => `${(Number.isFinite(value) ? value : 0).toLocaleString('en-US')} USDT`

const navItems = [
  ['/plans', 'Plans'],
  ['#how-it-works', 'How it works'],
  ['#calculator', 'Calculator'],
  ['#safety', 'Safety'],
  ['/faq', 'FAQ'],
] as const

const trustItems = [
  {
    icon: ShieldCheck,
    title: 'Ledger-backed records',
    copy: 'Deposits, accruals, and payouts are recorded against your account.',
  },
  {
    icon: BarChart3,
    title: 'Terms shown upfront',
    copy: 'See the daily rate, term, minimum, and principal treatment before you commit.',
  },
  {
    icon: Clock3,
    title: 'Maturity tracking',
    copy: 'Follow progress, payout dates, and reinvestment status from your dashboard.',
  },
  {
    icon: LockKeyhole,
    title: 'Account protection',
    copy: 'A saved payout destination and clear ledger activity keep withdrawals predictable.',
  },
]

const steps = [
  {
    number: '01',
    icon: UserPlus,
    title: 'Create account & save payout wallet',
    copy: 'Open your account and add the verified USDT or USDC wallet for withdrawals.',
    offset: 'sm:ml-16',
  },
  {
    number: '02',
    icon: Wallet,
    title: 'Fund your wallet',
    copy: 'Deposit USDT into your wallet. Every movement is recorded in your ledger.',
    offset: 'sm:ml-8',
  },
  {
    number: '03',
    icon: Layers,
    title: 'Choose a plan',
    copy: 'Compare rate, term, minimum, and principal treatment. Confirm the terms.',
    offset: 'sm:ml-20',
  },
  {
    number: '04',
    icon: TrendingUp,
    title: 'Track to maturity',
    copy: 'Follow progress and payout dates, then withdraw to your verified crypto wallet.',
    offset: 'sm:ml-12',
  },
]

const faqs: Array<[string, string]> = [
  [
    'How does Madallion fund work?',
    'Choose an investment plan, fund your wallet, and track the plan from your dashboard. Each plan has its own daily rate, term, minimum, and maturity terms. Your ledger records the activity against your account.',
  ],
  [
    'How are returns calculated?',
    'The illustrative return is the plan daily rate multiplied by your principal and the plan term. The calculator applies the live daily rate and term for the plan you select. Actual results follow the plan terms and are not guaranteed.',
  ],
  [
    'When can I withdraw?',
    'Withdrawal availability depends on the plan term and your account status. Review the plan terms before you invest, and use your dashboard to see maturity and payout dates.',
  ],
  [
    'What happens at maturity?',
    'At maturity, the plan is settled according to its terms. Principal treatment and payout cadence are shown before you confirm. You can choose auto-reinvest settings when you subscribe.',
  ],
  [
    'Are returns guaranteed?',
    'No. Projected returns are illustrative, not promises. Investments carry risk, and capital may be at risk. Read the risk disclosure and only invest what you can afford to lose.',
  ],
  [
    'What do I need to start?',
    'You need an eligible account and a supported USDT or USDC wallet for payouts. The minimum for each plan is shown on its plan card.',
  ],
]

function Eyebrow({ children, light = false }: { children: React.ReactNode; light?: boolean }) {
  return (
    <p className={`flex items-center gap-3 text-[10px] font-bold uppercase tracking-[.28em] ${light ? 'text-[#C7A566]' : 'text-[#8B6A2E]'}`}>
      <span className={`h-px w-8 ${light ? 'bg-[#C7A566]/55' : 'bg-[#8B6A2E]/35'}`} />
      {children}
    </p>
  )
}

function TrustItem({ icon: Icon, title, copy }: { icon: typeof ShieldCheck; title: string; copy: string }) {
  return (
    <div className="group relative rounded-2xl border border-white/[.08] bg-white/[.035] p-4">
      <div className="flex items-center justify-between">
        <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#C7A566]/25 bg-[#C7A566]/10 text-[#E7D3A1]">
          <Icon size={17} aria-hidden="true" />
        </span>
        <span className="h-px w-8 bg-[#C7A566]/35" aria-hidden="true" />
      </div>
      <h3 className="mt-4 text-sm font-semibold text-[#EDF5F0]">{title}</h3>
      <p className="mt-2 text-[11px] leading-5 text-[#91A39B]">{copy}</p>
    </div>
  )
}

export default function Home() {
  const [menuOpen, setMenuOpen] = useState(false)
  const [openFaq, setOpenFaq] = useState(0)
  const { data: catalogue } = useSWR(PLANS_KEY, getPlans, { ...antiThrottleSwrConfig, revalidateOnFocus: false })

  const plans = catalogue?.plans ?? []
  const availablePlans = plans.filter((plan) => !planIsPaused(plan) && plan.sold_out !== true)
  const displayPlans = availablePlans.length ? availablePlans : plans
  const spotlight = displayPlans.find((plan) => plan.featured === true) ?? displayPlans[0]
  const minimums = plans.map((plan) => Number(plan.min_amount ?? 0)).filter((value) => value > 0)
  const startingMinimum = minimums.length ? Math.min(...minimums) : null
  const spotlightRate = planDailyRate(spotlight)
  const spotlightDays = Math.max(0, Number(spotlight?.duration_days ?? 0))
  const spotlightMinimum = Math.max(0, Number(spotlight?.min_amount ?? 0))
  const spotlightEarnings =
    spotlightMinimum > 0 && spotlightRate > 0
      ? Math.round(spotlightMinimum * (spotlightRate / 100) * spotlightDays)
      : null
  const liveTerms = catalogue?.source === 'live'
  const referralRange = referralRewardRange(referralRewardTiers(plans))
  const closeMenu = () => setMenuOpen(false)

  return (
    <main className="film-grain cinematic-body min-h-screen overflow-x-clip bg-[#06130F] pb-24 text-[#EDF5F0] lg:pb-0">
      <div className="border-b border-[#C7A566]/15 bg-[#040D0A] text-[#D9E2DE]">
        <div className="mx-auto flex max-w-7xl items-center justify-center gap-2 px-5 py-2 text-center text-[10px] font-semibold tracking-[.08em] sm:text-[11px] lg:px-8">
          <ShieldCheck size={13} className="shrink-0 text-[#C7A566]" aria-hidden="true" />
          Ledger-backed records · Clear plan terms · Verified payouts
          <span className="hidden text-[#C7A566]/70 sm:inline">/ Madallion USDT &amp; USDC</span>
        </div>
      </div>

      <header className="sticky top-0 z-50 border-b border-white/10 bg-[#06130F]/88 shadow-[0_18px_60px_rgba(0,0,0,.24)] backdrop-blur-xl">
        <div className="mx-auto flex h-[74px] max-w-7xl items-center justify-between px-5 lg:px-8">
          <Link href="#top" onClick={closeMenu} className="flex items-center gap-3" aria-label={`${BRAND} home`}>
            <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#C7A566]/30 bg-[#0B2B23] text-[#E7D3A1]">
              <Sparkles size={18} aria-hidden="true" />
            </span>
            <span className="cinematic-display text-[19px] font-semibold tracking-[-.04em] text-[#F3F6F2]">
              Madallion <span className="text-[#C7A566]">fund</span>
            </span>
          </Link>

          <nav className="hidden items-center gap-7 text-[11px] font-bold uppercase tracking-[.16em] text-[#AABBB3] lg:flex" aria-label="Main navigation">
            {navItems.map(([href, label]) => (
              <Link key={href} href={href} className="transition hover:text-[#E7D3A1]">
                {label}
              </Link>
            ))}
          </nav>

          <div className="hidden items-center gap-3 lg:flex">
            <Link href="/login" className="inline-flex items-center gap-2 px-3 py-2.5 text-xs font-semibold text-[#D9E2DE] transition hover:text-[#E7D3A1]">
              <LogIn size={15} aria-hidden="true" />
              Log in
            </Link>
            <Link
              href="/register"
              className="soft-3d-gold inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold text-[#171208] transition hover:brightness-105"
            >
              <UserPlus size={15} aria-hidden="true" />
              Create account
            </Link>
          </div>

          <button
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/15 bg-white/5 text-[#E7D3A1] lg:hidden"
            aria-label={menuOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((open) => !open)}
          >
            {menuOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>

        <ActivityTicker variant="header" />

        {menuOpen && (
          <>
            <button
              className="fixed inset-0 z-40 bg-[#020807]/70 backdrop-blur-[2px] lg:hidden"
              aria-label="Close navigation overlay"
              onClick={closeMenu}
            />
            <nav
              className="absolute left-0 right-0 top-full z-50 border-t border-white/10 bg-[#071711] px-5 pb-6 pt-3 shadow-2xl lg:hidden"
              aria-label="Mobile navigation"
            >
              <div className="mx-auto max-w-7xl divide-y divide-white/10">
                {navItems.map(([href, label]) => (
                  <Link
                    key={href}
                    href={href}
                    onClick={closeMenu}
                    className="flex items-center justify-between py-3.5 text-sm font-semibold text-[#D9E2DE]"
                  >
                    {label}
                    <ArrowRight size={15} />
                  </Link>
                ))}
                <div className="grid grid-cols-2 gap-3 pt-5">
                  <Link
                    href="/login"
                    onClick={closeMenu}
                    className="rounded-xl border border-white/15 px-4 py-3 text-center text-sm font-semibold text-[#E7D3A1]"
                  >
                    Log in
                  </Link>
                  <Link
                    href="/register"
                    onClick={closeMenu}
                    className="soft-3d-gold rounded-xl px-4 py-3 text-center text-sm font-semibold text-[#171208]"
                  >
                    Create account
                  </Link>
                </div>
              </div>
            </nav>
          </>
        )}
      </header>

      <section id="top" className="relative isolate overflow-hidden">
        <div className="absolute inset-0 bg-[#06130F]" />
        <div className="absolute inset-0" style={{ background: 'radial-gradient(circle at 82% 12%, rgba(199,165,102,.22), transparent 28%), radial-gradient(circle at 8% 78%, rgba(11,43,35,.9), transparent 34%), linear-gradient(135deg, #06130F 0%, #081421 55%, #06130F 100%)' }} />
        <div className="absolute inset-0 opacity-[.06]" style={{ backgroundImage: 'linear-gradient(rgba(255,255,255,.7) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.7) 1px, transparent 1px)', backgroundSize: '78px 78px' }} />
        <span className="pointer-events-none absolute right-4 top-16 hidden cinematic-display text-[16vw] leading-none text-white/[.025] lg:block" aria-hidden="true">MADALLION</span>

        <div className="relative mx-auto grid max-w-7xl gap-12 px-5 pb-24 pt-16 sm:pt-20 lg:grid-cols-12 lg:px-8 lg:pb-32 lg:pt-24">
          <div className="relative z-10 lg:col-span-7">
            <Eyebrow light>Institutional digital asset yield</Eyebrow>
            <h1 className="cinematic-display mt-7 max-w-3xl text-6xl font-semibold leading-[.9] tracking-[-.065em] text-[#F3F6F2] sm:text-7xl lg:text-[6.4rem]">
              Structured <span className="text-[#C7A566]">USDT &amp; USDC</span> yield.
            </h1>
            <p className="mt-7 max-w-xl text-base leading-8 text-[#AABBB3] sm:text-lg">
              Backed by a double-entry ledger and verifiable payouts. Compare rates, terms, minimums, and maturity dates before you commit.
            </p>

            <div className="mt-9 flex flex-col gap-3 sm:flex-row">
              <Link
                href="#plans"
                className="soft-3d-gold inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-5 py-3.5 text-sm font-semibold text-[#171208] transition hover:brightness-105"
              >
                See live plans <ArrowRight size={16} aria-hidden="true" />
              </Link>
              <Link
                href="/register"
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-5 py-3.5 text-sm font-semibold text-[#F3F6F2] transition hover:border-[#C7A566]/45 hover:bg-white/[.08]"
              >
                <UserPlus size={16} aria-hidden="true" />
                Create free account
              </Link>
            </div>

            <div className="mt-8 flex flex-wrap gap-x-5 gap-y-3 text-[10px] font-bold uppercase tracking-[.14em] text-[#91A39B]">
              <span className="inline-flex items-center gap-1.5">
                <Check size={14} className="text-[#C7A566]" aria-hidden="true" /> Terms before commitment
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Check size={14} className="text-[#C7A566]" aria-hidden="true" /> Ledger-tracked activity
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Check size={14} className="text-[#C7A566]" aria-hidden="true" /> Maturity visibility
              </span>
            </div>
            <p className="mt-5 text-xs text-[#72857C]">
              {startingMinimum != null ? `Plans start from ${money(startingMinimum)}.` : 'Plan minimums load from the live catalogue.'} Investments carry risk; returns are not guaranteed.
            </p>
          </div>

          <div className="relative z-20 mx-auto w-full max-w-[540px] lg:col-span-5 lg:-ml-8 lg:mt-16">
            <div className="absolute -inset-6 rounded-[3rem] bg-[#C7A566]/10 blur-3xl" aria-hidden="true" />
            <div className="soft-3d-dark relative overflow-hidden rounded-[2.2rem] border border-[#C7A566]/25 p-5 sm:p-7">
              <div className="absolute -right-16 -top-20 size-52 rounded-full bg-[#C7A566]/10 blur-3xl" aria-hidden="true" />
              <div className="relative flex items-center justify-between gap-3">
                <span className="inline-flex items-center gap-2 rounded-full border border-[#C7A566]/25 bg-[#C7A566]/10 px-3 py-1 text-[9px] font-bold uppercase tracking-[.18em] text-[#E7D3A1]">
                  <span className="size-1.5 rounded-full bg-[#C7A566]" aria-hidden="true" />
                  Plan spotlight
                </span>
                <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[9px] font-semibold ${liveTerms ? 'bg-[#B9F47F]/10 text-[#D9FFB2]' : 'bg-white/5 text-[#91A39B]'}`}>
                  <span className={`size-1.5 rounded-full ${liveTerms ? 'animate-pulse bg-[#B9F47F]' : 'bg-[#91A39B]'}`} aria-hidden="true" />
                  {liveTerms ? 'Live terms' : 'Terms unavailable'}
                </span>
              </div>

              <div className="relative mt-8 flex items-end justify-between gap-4">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[.2em] text-[#C7A566]">{spotlight?.name ?? 'Catalogue loading'}</p>
                  <p className="cinematic-display mt-2 text-6xl font-semibold leading-none tracking-[-.06em] text-[#F3F6F2]">
                    {spotlight ? spotlightRate.toFixed(2) : '—'}
                    <span className="text-3xl text-[#C7A566]">%</span>
                  </p>
                  <p className="mt-2 text-[11px] text-[#91A39B]">illustrative daily rate · {spotlight ? `${spotlightDays} days` : 'term unavailable'}</p>
                </div>
                <div className="rounded-2xl border border-white/10 bg-white/[.035] px-3 py-3 text-right">
                  <p className="text-[9px] font-bold uppercase tracking-[.12em] text-[#72857C]">Minimum</p>
                  <p className="mt-1 text-sm font-semibold text-[#E7D3A1]">{spotlightMinimum ? money(spotlightMinimum) : '—'}</p>
                </div>
              </div>

              <div className="relative mt-6 grid grid-cols-2 gap-3">
                <div className="rounded-2xl border border-white/10 bg-white/[.025] p-3">
                  <p className="text-[9px] font-bold uppercase tracking-[.12em] text-[#72857C]">Term</p>
                  <p className="mt-1 text-sm font-semibold text-[#EDF5F0]">{spotlight ? `${spotlightDays} days` : '—'}</p>
                </div>
                <div className="rounded-2xl border border-white/10 bg-white/[.025] p-3">
                  <p className="text-[9px] font-bold uppercase tracking-[.12em] text-[#72857C]">Principal</p>
                  <p className="mt-1 text-sm font-semibold text-[#EDF5F0]">
                    {spotlight?.principal_returned == null ? 'Per plan terms' : spotlight.principal_returned ? 'Returned' : 'Not returned'}
                  </p>
                </div>
              </div>

              <div className="relative mt-4 overflow-hidden rounded-2xl border border-[#C7A566]/20 bg-[#C7A566]/10 p-4">
                <p className="text-[9px] font-bold uppercase tracking-[.16em] text-[#C7A566]">At the minimum</p>
                <p className="mt-2 text-sm leading-6 text-[#D9E2DE]">
                  {spotlightMinimum && spotlightEarnings != null ? (
                    <>
                      {money(spotlightMinimum)} principal →{' '}
                      <span className="font-semibold text-[#E7D3A1]">{money(spotlightEarnings)}</span> illustrative income over {spotlightDays} days
                    </>
                  ) : (
                    'Choose a plan to see illustrative numbers.'
                  )}
                </p>
              </div>

              <Link
                href="#plans"
                className="soft-3d-gold relative mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold text-[#171208] transition hover:brightness-105"
              >
                See plans <ArrowRight size={15} aria-hidden="true" />
              </Link>
              <p className="relative mt-3 text-[10px] leading-5 text-[#72857C]">
                Illustrative only. Returns are not guaranteed. Review plan terms and the risk disclosure before investing.
              </p>
            </div>
          </div>
        </div>

        <div className="relative mx-auto max-w-7xl px-5 pb-12 lg:px-8">
          <div className="-mt-6 grid gap-3 rounded-[2rem] border border-white/10 bg-[#081421]/88 p-3 backdrop-blur sm:grid-cols-2 lg:grid-cols-4">
            {trustItems.map((item) => (
              <TrustItem key={item.title} {...item} />
            ))}
          </div>
        </div>
      </section>

      <section className="relative bg-[#06130F] px-5 pb-4 pt-10 lg:px-8" aria-label="Platform totals">
        <div className="mx-auto max-w-7xl">
          <PublicStats variant="landing" />
        </div>
      </section>

      <section id="plans" className="relative overflow-hidden bg-[#081421] px-5 py-24 text-[#F3F6F2] lg:px-8">
        <div className="absolute inset-0" style={{ background: 'radial-gradient(circle at 88% 8%, rgba(199,165,102,.16), transparent 30%), radial-gradient(circle at 4% 92%, rgba(11,43,35,.7), transparent 36%)' }} />
        <span className="pointer-events-none absolute -right-6 top-6 hidden cinematic-display text-[18vw] leading-none text-white/[.025] lg:block" aria-hidden="true">PLANS</span>
        <div className="relative mx-auto max-w-7xl">
          <div className="grid gap-8 lg:grid-cols-[.75fr_1.25fr] lg:items-end">
            <div>
              <Eyebrow light>01 / Plans</Eyebrow>
              <h2 className="cinematic-display mt-5 max-w-2xl text-5xl font-semibold leading-[.94] tracking-[-.055em] sm:text-6xl">
                Choose a term you can plan around.
              </h2>
            </div>
            <div className="lg:pb-2">
              <p className="max-w-xl text-sm leading-7 text-[#9EB0A8]">
                Compare the rate, term, minimum, and principal treatment before you commit. Availability follows the live plan catalogue.
              </p>
              <div className="mt-5 flex flex-col items-start gap-3 sm:flex-row sm:items-center">
                <span className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-[9px] font-semibold uppercase tracking-[.14em] ${liveTerms ? 'border-[#B9F47F]/25 bg-[#B9F47F]/10 text-[#D9FFB2]' : 'border-white/10 bg-white/5 text-[#91A39B]'}`}>
                  <span className={`size-1.5 rounded-full ${liveTerms ? 'animate-pulse bg-[#B9F47F]' : 'bg-[#91A39B]'}`} aria-hidden="true" />
                  {liveTerms ? 'Live plan catalogue' : 'Live catalogue unavailable'}
                </span>
                <Link href="/plans" className="inline-flex items-center gap-2 text-xs font-semibold text-[#C7A566] transition hover:text-[#E7D3A1]">
                  Full plan table <ArrowRight size={14} aria-hidden="true" />
                </Link>
              </div>
            </div>
          </div>

          <PlanComparisonTable plans={displayPlans} />

          <div className="mt-12 grid items-start gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {displayPlans.map((plan, index) => (
              <LandingPlanCard key={plan.id ?? index} plan={plan} featured={plan.featured === true} />
            ))}
          </div>

          <div className="mt-10 flex flex-col gap-4 border-t border-white/10 pt-6 sm:flex-row sm:items-center sm:justify-between">
            <p className="max-w-4xl text-[11px] leading-5 text-[#72857C]">
              Rates and availability follow the current plan catalogue. Illustrative figures are not guarantees. Investments carry risk, and capital may be at risk. Read the{' '}
              <Link href="/risk" className="font-semibold text-[#C7A566] underline underline-offset-2">
                risk disclosure
              </Link>{' '}
              before investing.
            </p>
            <span className="cinematic-display shrink-0 text-3xl text-[#C7A566]/60" aria-hidden="true">01</span>
          </div>
        </div>
      </section>

      <section id="how-it-works" className="relative overflow-hidden bg-[#06130F] px-5 py-24 text-[#F3F6F2] lg:px-8">
        <div className="mx-auto grid max-w-7xl gap-12 lg:grid-cols-[.78fr_1.22fr]">
          <div className="lg:sticky lg:top-32 lg:self-start">
            <Eyebrow light>02 / Process</Eyebrow>
            <h2 className="cinematic-display mt-5 max-w-xl text-5xl font-semibold leading-[.94] tracking-[-.055em] sm:text-6xl">
              A clear path from account to payout.
            </h2>
            <p className="mt-5 max-w-md text-sm leading-7 text-[#9EB0A8]">
              Each stage is documented. Plan terms are disclosed before commitment, and every account movement is recorded in the ledger.
            </p>
            <Link href="/register" className="mt-7 inline-flex items-center gap-2 border-b border-white/15 pb-1 text-sm font-semibold text-[#F3F6F2] transition hover:border-[#C7A566] hover:text-[#C7A566]">
              Open an account <ArrowRight size={15} aria-hidden="true" />
            </Link>
            <div className="mt-10 hidden items-center gap-4 text-[10px] font-bold uppercase tracking-[.18em] text-[#C7A566] lg:flex">
              <Route size={14} aria-hidden="true" />
              Four movements, one ledger
            </div>
          </div>

          <div className="relative">
            <div className="absolute bottom-4 left-5 top-4 hidden w-px bg-[#C7A566]/40 sm:block" aria-hidden="true" />
            <div className="space-y-4">
              {steps.map((step, index) => (
                <article
                  key={step.number}
                  className={`soft-3d-dark relative rounded-[1.6rem] border border-white/10 p-5 sm:ml-12 ${step.offset} ${index % 2 === 1 ? 'sm:bg-white/[.04]' : ''}`}
                >
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <span className="cinematic-display text-4xl leading-none text-[#C7A566]">{step.number}</span>
                      <h3 className="mt-4 text-lg font-semibold tracking-[-.02em] text-[#F3F6F2]">{step.title}</h3>
                      <p className="mt-2 max-w-sm text-sm leading-6 text-[#9EB0A8]">{step.copy}</p>
                    </div>
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#C7A566]/35 bg-[#C7A566]/10 text-[#E7D3A1]">
                      <step.icon size={17} aria-hidden="true" />
                    </span>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section id="calculator" className="relative overflow-hidden bg-[#06130F] px-5 py-24 text-[#F3F6F2] lg:px-8">
        <div className="absolute inset-0" style={{ background: 'radial-gradient(circle at 15% 15%, rgba(199,165,102,.12), transparent 28%), linear-gradient(180deg, #06130F, #081421)' }} />
        <div className="relative mx-auto max-w-7xl">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-2xl">
              <Eyebrow light>03 / Calculator</Eyebrow>
              <h2 className="cinematic-display mt-5 text-5xl font-semibold leading-[.94] tracking-[-.055em] sm:text-6xl">
                See the numbers before you commit.
              </h2>
              <p className="mt-5 max-w-xl text-sm leading-7 text-[#9EB0A8]">
                Adjust the amount and compare plan terms. The calculator uses the current catalogue and labels every figure as illustrative.
              </p>
            </div>
            <Calculator size={28} className="hidden text-[#C7A566]/60 lg:block" aria-hidden="true" />
          </div>
          <div className="relative mt-10">
            <div className="absolute -inset-3 rounded-[2.5rem] border border-[#C7A566]/20" aria-hidden="true" />
            <div className="relative">
              <PlanCalculator
                plans={plans}
                sourceNote={liveTerms ? 'Live plan catalogue.' : 'Sample plan terms until the live catalogue loads.'}
              />
            </div>
          </div>
        </div>
      </section>

      <section id="safety" className="bg-[#06130F] px-5 py-24 text-[#F3F6F2] lg:px-8">
        <div className="mx-auto grid max-w-7xl gap-12 lg:grid-cols-12 lg:items-start">
          <div className="lg:col-span-5 lg:sticky lg:top-32">
            <Eyebrow light>04 / Safety</Eyebrow>
            <h2 className="cinematic-display mt-5 max-w-lg text-5xl font-semibold leading-[.94] tracking-[-.055em] sm:text-6xl">
              Trust comes from what you can verify.
            </h2>
            <p className="mt-5 max-w-md text-sm leading-7 text-[#9EB0A8]">
              We keep the important details visible: plan terms, principal treatment, maturity dates, and account activity. Only real, masked ledger activity appears in the public feed.
            </p>
            <div className="mt-7 space-y-3 text-sm text-[#C8D8CF]">
              {[
                'Plan terms shown before you confirm',
                'Ledger entries for deposits, accruals, and payouts',
                'Maturity and auto-reinvest status in your dashboard',
                'A saved USDT or USDC wallet destination for withdrawals',
              ].map((item) => (
                <p key={item} className="flex items-start gap-2.5">
                  <Check size={16} className="mt-0.5 shrink-0 text-[#8B6A2E]" aria-hidden="true" />
                  {item}
                </p>
              ))}
            </div>
            <Link href="/risk" className="mt-7 inline-flex items-center gap-2 text-sm font-semibold text-[#F3F6F2] transition hover:text-[#C7A566]">
              Read the risk disclosure <ArrowRight size={15} aria-hidden="true" />
            </Link>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:col-span-7">
            {[
              { icon: Wallet, title: 'Payout destination', copy: 'Add and verify the USDT or USDC wallet where withdrawals should land.' },
              { icon: Wallet, title: 'Wallet visibility', copy: 'See available balance, deposits, and withdrawals from your account.' },
              { icon: CircleDollarSign, title: 'Maturity clarity', copy: 'Know the term, payout cadence, and principal treatment before you invest.' },
              { icon: ShieldCheck, title: 'Cold-hot custody split', copy: 'Deposits are split between cold storage and a hot wallet reserved for payouts.' },
            ].map(({ icon: Icon, title, copy }, index) => (
              <article
                key={title}
                className={`soft-3d-dark rounded-[1.6rem] border border-white/10 p-5 ${index % 2 === 1 ? 'sm:translate-y-8' : ''}`}
              >
                <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#C7A566]/30 bg-[#C7A566]/10 text-[#E7D3A1]">
                  <Icon size={18} aria-hidden="true" />
                </span>
                <h3 className="mt-5 text-sm font-semibold text-[#F3F6F2]">{title}</h3>
                <p className="mt-2 text-xs leading-5 text-[#9EB0A8]">{copy}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="relative overflow-hidden bg-[#C7A566] px-5 py-20 text-[#171208] lg:px-8">
        <div className="absolute inset-0 opacity-30" style={{ background: 'radial-gradient(circle at 88% 12%, rgba(255,255,255,.6), transparent 28%)' }} />
        <div className="relative mx-auto grid max-w-7xl gap-10 lg:grid-cols-[.8fr_1.2fr] lg:items-center">
          <div>
            <p className="flex items-center gap-3 text-[10px] font-bold uppercase tracking-[.28em] text-[#4A3818]">
              <LayoutGrid size={14} aria-hidden="true" />
              Member tools
            </p>
            <h2 className="cinematic-display mt-5 max-w-xl text-4xl font-semibold leading-[.96] tracking-[-.05em] sm:text-5xl">
              Manage the position after allocation.
            </h2>
            <p className="mt-4 max-w-md text-sm leading-7 text-[#4A3818]/85">
              Track maturity, select the reinvestment path, and refer new members when appropriate.
            </p>
            <Link href="/dashboard/investments" className="mt-6 inline-flex items-center gap-2 text-sm font-semibold text-[#171208] underline underline-offset-4">
              Open dashboard <ArrowRight size={15} aria-hidden="true" />
            </Link>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            {[
              {
                icon: TrendingUp,
                title: 'Auto-reinvest earnings',
                copy: 'Choose whether principal and earnings renew at maturity, or return to your wallet.',
                href: '/dashboard/investments',
              },
              {
                icon: Clock3,
                title: 'Maturity tracking',
                copy: 'View progress, payout dates, and reinvestment status.',
                href: '/dashboard/investments',
              },
              {
                icon: CircleDollarSign,
                title: 'Referral program',
                copy: referralRange.max > 0
                  ? `Earn ${referralRewardRangeLabel(referralRange)} when a referred member funds their wallet and invests.`
                  : 'Rewards follow the plan the referred member activates; the live catalogue shows each amount.',
                href: '/affiliate',
              },
            ].map(({ icon: Icon, title, copy, href }) => (
              <Link
                key={title}
                href={href}
                className="soft-3d-dark group rounded-[1.5rem] border border-white/10 p-5 text-[#EDF5F0] transition hover:-translate-y-1"
              >
                <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#C7A566]/25 bg-[#C7A566]/10 text-[#E7D3A1]">
                  <Icon size={17} aria-hidden="true" />
                </span>
                <h3 className="mt-5 flex items-center justify-between gap-2 text-sm font-semibold">
                  {title}
                  <ArrowRight size={14} className="text-[#C7A566] transition group-hover:translate-x-0.5" aria-hidden="true" />
                </h3>
                <p className="mt-2 text-[11px] leading-5 text-[#91A39B]">{copy}</p>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <div className="border-y border-white/10 bg-[#06130F] px-5 py-14 lg:px-8">
        <div className="mx-auto max-w-7xl">
          <div className="mb-6 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <Eyebrow light>Live ledger</Eyebrow>
              <h2 className="cinematic-display mt-4 text-3xl font-semibold text-[#F3F6F2] sm:text-4xl">Movement, in real time.</h2>
            </div>
            <Link href="/proof" className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#C7A566] underline underline-offset-2">
              See payment proof <ArrowRight size={13} aria-hidden="true" />
            </Link>
          </div>
          <div className="rounded-[2rem] border border-[#C7A566]/20 bg-white/[.02] p-2">
            <ActivityTicker variant="landing" />
          </div>
        </div>
      </div>

      <section id="faq" className="relative overflow-hidden bg-[#081421] px-5 py-24 text-[#F3F6F2] lg:px-8">
        <div className="absolute inset-0" style={{ background: 'radial-gradient(circle at 50% 0%, rgba(199,165,102,.1), transparent 36%)' }} />
        <div className="relative mx-auto max-w-4xl">
          <div className="text-center">
            <p className="inline-flex items-center gap-2 text-[10px] font-bold uppercase tracking-[.28em] text-[#C7A566]">
              <HelpCircle size={14} aria-hidden="true" />
              Investor questions
            </p>
            <h2 className="cinematic-display mt-5 text-5xl font-semibold leading-[.94] tracking-[-.055em] sm:text-6xl">
              The details that matter.
            </h2>
          </div>
          <div className="mt-10 divide-y divide-white/10 border-y border-white/10">
            {faqs.map(([question, answer], index) => (
              <div key={question} className="py-5">
                <button
                  className="flex w-full items-center justify-between gap-4 text-left text-sm font-semibold text-[#EDF5F0] sm:text-base"
                  onClick={() => setOpenFaq(openFaq === index ? -1 : index)}
                  aria-expanded={openFaq === index}
                >
                  {question}
                  <ChevronDown size={18} className={`shrink-0 text-[#C7A566] transition-transform ${openFaq === index ? 'rotate-180' : ''}`} />
                </button>
                {openFaq === index && <p className="mt-3 max-w-3xl text-sm leading-7 text-[#9EB0A8]">{answer}</p>}
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="bg-[#06130F] px-5 pb-20 lg:px-8">
        <div className="relative mx-auto max-w-7xl overflow-hidden rounded-[2.5rem] border border-[#C7A566]/25 bg-[#0B2B23] px-6 py-14 text-[#F3F6F2] sm:px-12">
          <div className="absolute -left-16 -top-16 size-56 rounded-full bg-[#C7A566]/20 blur-3xl" aria-hidden="true" />
          <div className="absolute -bottom-24 -right-10 size-64 rounded-full bg-[#081421] blur-3xl" aria-hidden="true" />
          <div className="absolute right-8 top-8 hidden rotate-6 rounded-2xl border border-[#C7A566]/20 p-4 lg:block" aria-hidden="true">
            <Sparkles size={28} className="text-[#C7A566]/60" />
          </div>
          <div className="relative grid gap-8 lg:grid-cols-[1.2fr_.8fr] lg:items-end">
            <div>
              <Eyebrow light>Review before allocation</Eyebrow>
              <h2 className="cinematic-display mt-5 max-w-2xl text-5xl font-semibold leading-[.94] tracking-[-.055em] sm:text-6xl">
                Terms that stand up to review.
              </h2>
              <p className="mt-5 max-w-xl text-sm leading-7 text-[#9EB0A8]">
                Compare live plan terms, illustrative outcomes, and ledger activity from one account.
              </p>
            </div>
            <div className="flex flex-col gap-3">
              <Link href="/register" className="soft-3d-gold inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-5 py-3.5 text-sm font-semibold text-[#171208] transition hover:brightness-105">
                Create free account <ArrowRight size={16} aria-hidden="true" />
              </Link>
              <Link href="#plans" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-5 py-3.5 text-sm font-semibold text-[#F3F6F2] transition hover:border-[#C7A566]/45 hover:bg-white/[.08]">
                <BarChart3 size={16} aria-hidden="true" />
                Compare plans
              </Link>
              <p className="text-center text-[10px] leading-5 text-[#72857C]">
                Investments carry risk. Returns are illustrative and not guaranteed.
              </p>
            </div>
          </div>
        </div>
      </section>

      <footer className="border-t border-white/10 bg-[#040D0A] px-5 py-12 text-[#91A39B] lg:px-8">
        <div className="mx-auto flex max-w-7xl flex-col justify-between gap-7 sm:flex-row sm:items-end">
          <div>
            <Link href="#top" className="cinematic-display text-lg font-semibold text-[#F3F6F2]">
              {BRAND}
            </Link>
            <p className="mt-2 max-w-sm text-xs leading-5 text-[#72857C]">
              Structured USDT &amp; USDC yield with transparent terms and ledger-backed account activity.
            </p>
          </div>
          <nav className="flex flex-wrap gap-x-5 gap-y-2 text-[11px] font-semibold uppercase tracking-[.12em]" aria-label="Footer navigation">
            <Link href="/affiliate#leaderboard" className="transition hover:text-[#C7A566]">Referrals</Link>
            <Link href="/terms" className="transition hover:text-[#C7A566]">Terms</Link>
            <Link href="/privacy" className="transition hover:text-[#C7A566]">Privacy</Link>
            <Link href="/risk" className="transition hover:text-[#C7A566]">Risk disclosure</Link>
            <Link href="/faq" className="transition hover:text-[#C7A566]">Help</Link>
          </nav>
        </div>
      </footer>

      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-[#06130F]/95 px-4 py-3 backdrop-blur lg:hidden">
        <div className="mx-auto flex max-w-lg gap-2">
          <Link
            href="#plans"
            className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-white/15 px-4 py-2.5 text-sm font-semibold text-[#E7D3A1]"
          >
            <Layers size={16} aria-hidden="true" />
            View plans
          </Link>
          <Link
            href="/register"
            className="soft-3d-gold flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold text-[#171208]"
          >
            <UserPlus size={16} aria-hidden="true" />
            Create account
          </Link>
        </div>
      </div>
    </main>
  )
}

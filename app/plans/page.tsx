'use client'

import { useEffect, useState } from 'react'
import useSWR from 'swr'
import { antiThrottleSwrConfig } from '@/lib/swr'
import { Layers } from 'lucide-react'
import { PlanCard } from '@/components/plan-card'
import { PlanComparisonTable } from '@/components/plan-comparison-table'
import { PlanCalculator } from '@/components/investment-widgets'
import { getPlans, PLANS_KEY } from '@/lib/investment-api'
import { getXanoSession } from '@/lib/xano-auth'
import { EARLY_EXIT_FEE_PCT } from '@/lib/fee-schedule'
import { MIN_DEPOSIT_USDT, WITHDRAWAL_RAIL_MINIMUMS } from '@/lib/program-limits'
import { MemberTabBar } from '@/components/member-tab-bar'
import { ActivityTicker } from '@/components/activity-ticker'
import { SiteHeader } from '@/components/site-header'
import { SiteFooter } from '@/components/site-footer'

export default function PlansPage() {
  const [hasSession, setHasSession] = useState(false)
  useEffect(() => {
    setHasSession(Boolean(getXanoSession()?.authenticated))
  }, [])
  const { data: catalogue, isLoading } = useSWR(PLANS_KEY, getPlans, antiThrottleSwrConfig)
  const plans = catalogue?.plans ?? []
  const sourceNote =
    catalogue?.source === 'live'
      ? 'Rates follow the current plan catalogue.'
      : 'Live plan terms are unavailable. Retrying shortly.'


  return (
    <>
      <SiteHeader />
      <main className={`cinematic-page film-grain min-h-screen bg-[#06130F] px-4 py-6 text-[#F3F6F2] sm:px-8 sm:py-10 ${hasSession ? 'member-tab-page' : ''}`}>
      <div className="mx-auto max-w-6xl">
        <div className="mt-12 max-w-2xl sm:mt-20">
          <p className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[.18em] text-[#C7A566]"><Layers size={14} aria-hidden="true" /> Live plan table</p>
          <h1 className="mt-3 text-5xl font-semibold tracking-[-.06em] text-[#F3F6F2]">
            Choose your pace of growth.
          </h1>
          <p className="mt-5 text-lg leading-8 text-[#9EB0A8]">
            Plan terms and availability are loaded from the investment system, so every page stays in sync.
          </p>
        </div>
        {isLoading ? (
          <p className="mt-12 text-sm text-[#9EB0A8]">Loading available plans…</p>
        ) : (
          <>
            <div id="catalogue" className="mt-8 grid items-stretch gap-4 md:grid-cols-2 xl:mt-12 xl:grid-cols-4 xl:gap-5">
              {plans.length === 0 ? (
                <p className="col-span-full rounded-2xl border border-white/10 bg-white/[.04] p-6 text-sm text-[#9EB0A8]">
                  Live plan terms are unavailable. The catalogue will appear as soon as the ledger responds.
                </p>
              ) : plans.map((plan, index) => (
                <PlanCard key={plan.id ?? index} plan={plan} />
              ))}
            </div>
          </>
        )}
        <div className="mt-10">
          <PlanComparisonTable plans={plans} />
        </div>
        <div className="mt-10">
          <PlanCalculator plans={plans} sourceNote={sourceNote} />
        </div>
        <div className="mt-10">
          <ActivityTicker variant="landing" />
        </div>
        <div className="mt-10 space-y-2 text-xs leading-5 text-[#9EB0A8]">
          <p>
            Returns shown are illustrative targets, not guarantees. Investment involves risk and capital may be at risk.{' '}
            {sourceNote}
          </p>
          <p>
            Direct USDT deposits are supported on BEP20, Polygon, and TRC20; other coins auto-convert to USDT. Deposits start at {MIN_DEPOSIT_USDT} USDT.
            Custody is split 80% cold / 20% hot, and every movement is recorded on the double-entry ledger. One partial early exit is available after day 7 and before the final 7 days, for up to 30% of the original principal, with a fixed {EARLY_EXIT_FEE_PCT}% penalty on the exited amount.
          </p>
          <p>
            Withdrawal rail minimums: Polygon {WITHDRAWAL_RAIL_MINIMUMS.POLYGON} USDT · BEP20 {WITHDRAWAL_RAIL_MINIMUMS.BEP20} USDT · TRC20 {WITHDRAWAL_RAIL_MINIMUMS.TRC20} USDT. The first Polygon withdrawal is free.
          </p>
        </div>
      </div>
      {hasSession && <MemberTabBar />}
      </main>
      <SiteFooter />
    </>
  )
}

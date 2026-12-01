'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import useSWR from 'swr'
import { ChevronDown, Layers } from 'lucide-react'
import { PlanCard } from '@/components/plan-card'
import { PlanCalculator } from '@/components/investment-widgets'
import { getPlans, PLANS_KEY } from '@/lib/investment-api'
import { getXanoSession } from '@/lib/xano-auth'
import { MemberTabBar } from '@/components/member-tab-bar'
import { ActivityTicker } from '@/components/activity-ticker'

const PREVIEW_PLAN_COUNT = 4

export default function PlansPage() {
  const [hasSession, setHasSession] = useState(false)
  const [showAllPlans, setShowAllPlans] = useState(false)
  useEffect(() => {
    setHasSession(Boolean(getXanoSession()?.authenticated))
  }, [])
  const { data: catalogue, isLoading } = useSWR(PLANS_KEY, getPlans)
  const plans = catalogue?.plans ?? []
  const previewPlans = plans.slice(0, PREVIEW_PLAN_COUNT)
  const hiddenPlanCount = Math.max(0, plans.length - PREVIEW_PLAN_COUNT)
  const visiblePlans = showAllPlans ? plans : previewPlans
  const sourceNote =
    catalogue?.source === 'live'
      ? 'Rates follow the current plan catalogue.'
      : 'Showing the public catalogue until live plan terms load.'


  return (
    <main className={`cinematic-page film-grain min-h-screen bg-[#06130F] px-4 py-6 text-[#eaf2ed] sm:px-8 sm:py-10 ${hasSession ? 'member-tab-page' : ''}`}>
      <div className="mx-auto max-w-6xl">
        <Link href="/" className="font-bold text-[#0b4537]">
          Madallion fund
        </Link>
        <div className="mt-12 max-w-2xl sm:mt-20">
          <p className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[.18em] text-[#65a85c]"><Layers size={14} aria-hidden="true" /> Live plan table</p>
          <h1 className="mt-3 text-5xl font-semibold tracking-[-.06em] text-[#0b4537]">
            Choose your pace of growth.
          </h1>
          <p className="mt-5 text-lg leading-8 text-[#60716b]">
            Plan terms and availability are loaded from the investment system, so every page stays in sync. Any usage limits attach to an investment plan; they are not separate membership subscriptions.
          </p>
        </div>
        <div className="mt-8">
          <ActivityTicker variant="landing" />
        </div>
        {isLoading ? (
          <p className="mt-12 text-sm text-[#60716b]">Loading available plans…</p>
        ) : (
          <>
            <div id="catalogue" className="mt-8 grid items-stretch gap-4 md:grid-cols-2 xl:mt-12 xl:grid-cols-3 xl:gap-5">
              {visiblePlans.map((plan, index) => (
                <PlanCard
                  key={plan.id ?? index}
                  plan={plan}
                  className={
                    index >= PREVIEW_PLAN_COUNT
                      ? 'motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-top-2'
                      : ''
                  }
                />
              ))}
            </div>
            {hiddenPlanCount > 0 && (
              <div className="mt-6 flex justify-center">
                <button
                  type="button"
                  onClick={() => setShowAllPlans((current) => !current)}
                  aria-expanded={showAllPlans}
                  aria-controls="catalogue"
                  className="inline-flex min-h-11 items-center gap-2 rounded-full border border-white/15 bg-white/5 px-5 text-sm font-semibold text-[#eaf2ed] transition hover:bg-white/10"
                >
                  {showAllPlans ? 'Show fewer plans' : `Show all ${plans.length} plans`}
                  <span className="text-[11px] font-medium opacity-70">
                    {showAllPlans ? `${PREVIEW_PLAN_COUNT} of ${plans.length}` : `+${hiddenPlanCount} more`}
                  </span>
                  <ChevronDown
                    size={16}
                    aria-hidden="true"
                    className={`transition-transform ${showAllPlans ? 'rotate-180' : ''}`}
                  />
                </button>
              </div>
            )}
          </>
        )}
        <div className="mt-10">
          <PlanCalculator plans={plans} sourceNote={sourceNote} />
        </div>
        <p className="mt-10 text-xs leading-5 text-[#829088]">
          Returns shown are illustrative targets, not guarantees. Investment involves risk and capital may be at risk.{' '}
          {sourceNote}
        </p>
      </div>
      {hasSession && <MemberTabBar />}
    </main>
  )
}

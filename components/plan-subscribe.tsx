'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import useSWR, { useSWRConfig } from 'swr'
import { antiThrottleSwrConfig } from '@/lib/swr'
import { ArrowRight } from 'lucide-react'
import { createInvestment, getPlans, planDailyRate, PLANS_KEY, type Investment, type Plan } from '@/lib/investment-api'
import { findPlansForAmount, nextPlanForAmount, planFitsAmount, planMaximum, planMinimum, tierCapBoundary } from '@/lib/plan-tiers'
import { clearPendingPlan, planDepositHref, registerForPlanHref, rememberPendingPlan } from '@/lib/plan-links'
import { getXanoSession } from '@/lib/xano-auth'
import { memberSafeError, qualifyReferral } from '@/lib/member-routes'
import { isReferralSwrKey, referralPayoutFrom } from '@/lib/referral-sync'
import { cadenceDescription, cadenceLabel } from '@/lib/payout-cadence'
import { formatFeePct } from '@/lib/fee-schedule'
import { useFeeSchedule } from '@/lib/use-fee-schedule'
import { InvestmentShareDialog } from '@/components/investment-share-dialog'
import { useDialogBehavior } from '@/lib/use-dialog-behavior'

const money = (value: number) => `${value.toLocaleString('en-US')} USDT`

function createdInvestment(result: unknown, plan: Plan, amount: number): Investment {
  const payload = result as Record<string, any> | null | undefined
  const body = payload?.investment ?? payload?.data?.investment ?? payload?.data ?? payload
  const row = body && typeof body === 'object' ? body : {}
  return {
    ...row,
    id: row.id ?? row.investment_id ?? row.investmentId,
    plan: row.plan && typeof row.plan === 'object' ? row.plan : plan,
    plan_id: Number(row.plan_id ?? plan.id) || undefined,
    plan_name: String(row.plan_name ?? plan.name),
    principal: amount,
    daily_rate_bps: Number(row.daily_rate_bps ?? plan.daily_rate_bps ?? 0) || undefined,
    currency: String(row.currency ?? plan.currency ?? ''),
    created_at: row.created_at ?? Date.now(),
  }
}

export function PlanSubscribe({ plan, variant = 'light' }: { plan: Plan; variant?: 'light' | 'dark' | 'gold' | 'plan' }) {
  const router = useRouter()
  const { mutate } = useSWRConfig()
  const { policy } = useFeeSchedule()
  const { data: planCatalogue } = useSWR(PLANS_KEY, getPlans, { ...antiThrottleSwrConfig, revalidateOnFocus: false })
  const [authenticated, setAuthenticated] = useState<boolean | null>(null)
  const [open, setOpen] = useState(false)
  const [amount, setAmount] = useState('')
  const [rollover, setRollover] = useState(false)
  const [mode, setMode] = useState<'both' | 'principal_only' | 'growth'>('both')
  const [submitting, setSubmitting] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [shareInvestment, setShareInvestment] = useState<Investment | null>(null)

  useEffect(() => {
    setAuthenticated(Boolean(getXanoSession()?.authenticated))
  }, [])

  useDialogBehavior(open, () => setOpen(false))

  const planId = Number(plan.id)
  const hasPlanId = Number.isFinite(planId) && planId > 0
  const minimum = Math.max(0, Number(plan.min_amount ?? 0))
  const maximum = Math.max(0, Number(plan.max_amount ?? 0))
  const growthBonusBps = plan.growth_bonus_bps
  const earlyExitBps = policy?.early_exit_fee_bps
  const earlyExitText =
    plan.early_exit_allowed === false
      ? 'Early exit: not available on this plan. First Polygon withdrawal is free.'
      : earlyExitBps != null
        ? `Liquidity: exit up to 30% of your original principal once, after day 7 and before the final 7 days. ${formatFeePct(earlyExitBps)} penalty on the exited amount. First Polygon withdrawal is free.`
        : 'Liquidity: exit up to 30% of your original principal once, after day 7. Live fee applies. First Polygon withdrawal is free.'
  const ctaClass =
    variant === 'plan'
      ? 'plan-cta'
      : variant === 'gold'
        ? 'soft-3d-gold text-[#171208] hover:brightness-105'
        : variant === 'dark'
          ? 'bg-[#0b4537] text-white hover:bg-[#123f34]'
          : plan.featured
            ? 'soft-3d-button'
            : 'bg-[#0b4537] text-white hover:bg-[#123f34]'

  if (authenticated === null) {
    return (
      <div className={`mt-8 flex min-h-12 w-full items-center justify-center rounded-xl px-4 py-3 ${ctaClass} opacity-60`} aria-busy="true" aria-label="Loading plan action">
        <span className="h-4 w-40 animate-pulse rounded bg-current opacity-30" />
      </div>
    )
  }

  if (!hasPlanId) {
    return (
      <Link
        href={authenticated ? planDepositHref(plan, minimum || undefined) : registerForPlanHref(plan, minimum || undefined)}
        className={`mt-8 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-center text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C7A566] focus-visible:ring-offset-2 ${ctaClass}`}
      >
        {authenticated ? 'Continue to deposit' : 'Create account to fund a plan'} <ArrowRight size={15} aria-hidden="true" />
      </Link>
    )
  }

  if (!authenticated) {
    return (
      <Link
        href={registerForPlanHref(plan, minimum || undefined)}
        className={`mt-8 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-center text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C7A566] focus-visible:ring-offset-2 ${ctaClass}`}
      >
        Start with {plan.name} <ArrowRight size={15} aria-hidden="true" />
      </Link>
    )
  }

  const intendedAmount = Number(amount)
  const exceedsMaximum = maximum > 0 && Number.isFinite(intendedAmount) && intendedAmount > maximum
  const suggestedPlan =
    Number.isFinite(intendedAmount) && intendedAmount > 0 && !planFitsAmount(plan, intendedAmount) && planCatalogue?.plans?.length
      ? findPlansForAmount(planCatalogue.plans, intendedAmount, Number(plan.id))[0] ?? null
      : null
  const nextPlanSuggestion = exceedsMaximum
    ? nextPlanForAmount(planCatalogue?.plans ?? [], intendedAmount, plan)
    : null
  const suggestionPlan = exceedsMaximum ? nextPlanSuggestion : suggestedPlan
  const capBoundary =
    Number.isFinite(intendedAmount) && intendedAmount > 0
      ? tierCapBoundary(plan, intendedAmount, planCatalogue?.plans ?? [])
      : null
  const boundaryAlternatives =
    Number.isFinite(intendedAmount) && intendedAmount > 0 && planCatalogue?.plans?.length
      ? findPlansForAmount(planCatalogue.plans, intendedAmount, Number(plan.id)).filter(
          (next) => planMinimum(next) === intendedAmount && planMinimum(next) > planMinimum(plan),
        )
      : []

  function amountError(): string {
    const value = Number(amount)
    if (!Number.isFinite(value) || value <= 0) return 'Enter a valid principal amount.'
    if (minimum && value < minimum) return `The minimum for this plan is ${money(minimum)}.`
    if (maximum && value > maximum) {
      if (nextPlanSuggestion) return ''
      return tierCapBoundary(plan, value, planCatalogue?.plans ?? [])?.message ?? `The maximum for this plan is ${money(maximum)}.`
    }
    return ''
  }

  function choosePlanAmount(next: Plan, value: number) {
    const nextMinimum = planMinimum(next)
    const nextMaximum = planMaximum(next)
    const safe = Math.max(nextMinimum, nextMaximum > 0 ? Math.min(value, nextMaximum) : value)
    if (!Number.isFinite(safe) || safe <= 0) return
    rememberPendingPlan(next, safe, { rollover_enabled: rollover, ...(rollover ? { rollover_mode: mode } : {}) })
    setOpen(false)
    router.push(authenticated ? planDepositHref(next, safe) : registerForPlanHref(next, safe))
  }

  function chooseSuggestedPlan(next: Plan) {
    choosePlanAmount(next, Number(amount))
  }

  function continueToDeposit(event: React.FormEvent) {
    event.preventDefault()
    if (nextPlanSuggestion) {
      chooseSuggestedPlan(nextPlanSuggestion)
      return
    }
    const problem = amountError()
    if (problem) {
      setError(problem)
      return
    }
    setError('')
    rememberPendingPlan(plan, Number(amount), { rollover_enabled: rollover, ...(rollover ? { rollover_mode: mode } : {}) })
    setOpen(false)
    router.push(planDepositHref(plan, Number(amount)))
  }

  async function investFromWallet() {
    const problem = amountError()
    if (problem) {
      setError(problem)
      return
    }
    const targetPlan = nextPlanSuggestion ?? plan
    setSubmitting(true)
    setError('')
    setMessage('')
    try {
      const principalMinor = Math.round(Number(amount) * 100)
      const result = await createInvestment({
        plan_id: Number(targetPlan.id),
        principal: principalMinor,
        ...(targetPlan.currency ? { currency: targetPlan.currency } : {}),
        rollover_enabled: rollover,
        ...(rollover ? { rollover_mode: mode === 'growth' ? 'both' : mode } : {}),
        ...(rollover ? { growth: mode === 'growth' } : {}),
        ...(rollover ? { rollover_terms: 'one_term' } : {}),
        ...(targetPlan.cancel_before_days != null ? { cancel_before_days: targetPlan.cancel_before_days } : {}),
      })
      if (!result) {
        setError('Unable to activate this plan right now. Please verify your balance and try again.')
        return
      }
      clearPendingPlan()
      const referred = await qualifyReferral({ plan_id: Number(targetPlan.id), amount_invested: principalMinor }).catch(() => null)
      await mutate((key) => typeof key === 'string' && key.startsWith('member-investments-'))
      if (referralPayoutFrom(result) || referred) await mutate(isReferralSwrKey)
      setMessage(`${targetPlan.name} investment created. Your certificate is ready to share.`)
      setShareInvestment(createdInvestment(result, targetPlan, Number(amount)))
      setOpen(false)
      setAmount('')
    } catch (cause) {
      setError(memberSafeError(cause, 'Unable to create the investment.'))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setAmount(minimum ? String(minimum) : '')
          setError('')
                setOpen(true)
        }}
        className={`mt-8 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C7A566] focus-visible:ring-offset-2 ${ctaClass}`}
      >
        Fund {plan.name} <ArrowRight size={15} aria-hidden="true" />
      </button>

      {open && typeof document !== 'undefined' && createPortal(
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-4 backdrop-blur-sm sm:items-center" onClick={() => setOpen(false)}>
          <form onSubmit={continueToDeposit} onClick={(event) => event.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="plan-subscribe-title" className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl border border-white/10 bg-[#0B1B17] p-6 text-[#EAF2ED] shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[.18em] text-[#C7A566]">Fund this plan</p>
                <h2 id="plan-subscribe-title" className="mt-2 text-xl font-semibold text-[#EAF2ED]">{plan.name}</h2>
                <p className="mt-1 text-xs text-[#94A69D]">{plan.duration_days} days · {planDailyRate(plan).toFixed(2)}% daily</p>
              </div>
              <button type="button" onClick={() => setOpen(false)} className="rounded-lg border border-white/10 px-3 py-2 text-xs text-[#EAF2ED]">Close</button>
            </div>

            <p className="mt-4 rounded-xl bg-[#C7A566]/10 px-3 py-2 text-[11px] leading-5 text-[#DDE9E1]">
              You will fund your wallet first. After the deposit clears, activate this plan right in your wallet.
            </p>

            <label className="mt-4 block">
              <span className="text-xs text-[#94A69D]">Principal (USDT)</span>
              <input
                required
                type="number"
                min={minimum || 0.01}
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="mt-1 w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2.5 text-sm text-[#EAF2ED] outline-none focus:border-[#C7A566]"
              />
            </label>

            <p className="mt-2 text-[11px] text-[#94A69D]">
              {minimum ? `Minimum ${money(minimum)}` : 'Minimum shown at deposit'}{maximum ? ` · Maximum ${money(maximum)}` : ''}
            </p>
            {minimum > 0 && (
              <p className="mt-1 text-[10px] leading-4 text-[#94A69D]">
                A deposit below the minimum stays in Available and does not activate {plan.name}.
              </p>
            )}

            {capBoundary && !suggestionPlan && (
              <div className="mt-3 rounded-xl border border-[#E7D3A1]/40 bg-[#E7D3A1]/10 p-3" role="alert">
                <p className="text-xs leading-5 text-[#F3E4BE]">{capBoundary.message}</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setAmount(String(capBoundary.cap))}
                    className="inline-flex min-h-9 items-center rounded-lg border border-[#E7D3A1]/40 px-3 text-[11px] font-semibold text-[#F3E4BE]"
                  >
                    Deposit {money(capBoundary.cap)}
                  </button>
                  {capBoundary.nextPlan && (
                    <button
                      type="button"
                      onClick={() => choosePlanAmount(capBoundary.nextPlan!, capBoundary.nextPlanAmount)}
                      className="inline-flex min-h-9 items-center rounded-lg bg-[#C7A566] px-3 text-[11px] font-bold text-[#171208]"
                    >
                      Open {capBoundary.nextPlan.name} with {money(capBoundary.nextPlanAmount)}
                    </button>
                  )}
                </div>
                {capBoundary.leftover > 0 && (
                  <p className="mt-2 text-[10px] leading-4 text-[#F3E4BE]">
                    {money(capBoundary.leftover)} will remain after that tier. The deposit page will suggest the next active tier for it.
                  </p>
                )}
              </div>
            )}

            {suggestionPlan && (
              <div className="mt-3 rounded-xl border border-[#C7A566]/35 bg-[#C7A566]/10 p-3" role="status">
                <p className="text-[10px] font-bold uppercase tracking-[.14em] text-[#E7D3A1]">
                  {exceedsMaximum ? 'Move to the next tier' : 'A better-fit tier'}
                </p>
                <p className="mt-1 text-xs leading-5 text-[#EAF2ED]">
                  {exceedsMaximum
                    ? `${money(intendedAmount)} is above ${plan.name}'s ${money(maximum)} cap. ${suggestionPlan.name} accepts this amount (${money(planMinimum(suggestionPlan))}${planMaximum(suggestionPlan) ? `–${money(planMaximum(suggestionPlan))}` : '+'} · ${planDailyRate(suggestionPlan).toFixed(2)}% daily).`
                    : `${money(intendedAmount)} is ${intendedAmount < planMinimum(plan) ? 'below' : 'above'} ${plan.name}. It fits ${suggestionPlan.name} (${money(planMinimum(suggestionPlan))}${planMaximum(suggestionPlan) ? `–${money(planMaximum(suggestionPlan))}` : '+'} · ${planDailyRate(suggestionPlan).toFixed(2)}% daily).`}
                </p>
                <button
                  type="button"
                  onClick={() => chooseSuggestedPlan(suggestionPlan)}
                  className="mt-2 inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[#C7A566] px-3 text-[11px] font-bold text-[#171208]"
                >
                  {exceedsMaximum ? `Move to ${suggestionPlan.name} with ${money(intendedAmount)}` : `Continue with ${suggestionPlan.name}`} <ArrowRight size={12} aria-hidden="true" />
                </button>
              </div>
            )}
            {!suggestionPlan && boundaryAlternatives.length > 0 && (
              <div className="mt-3 rounded-xl border border-[#C7A566]/35 bg-[#C7A566]/10 p-3" role="status">
                <p className="text-[10px] font-bold uppercase tracking-[.14em] text-[#E7D3A1]">Higher tier available</p>
                <p className="mt-1 text-xs leading-5 text-[#EAF2ED]">
                  {money(intendedAmount)} also qualifies for {boundaryAlternatives[0].name} ({planDailyRate(boundaryAlternatives[0]).toFixed(2)}% daily · {cadenceLabel(boundaryAlternatives[0])}).
                </p>
                <button
                  type="button"
                  onClick={() => choosePlanAmount(boundaryAlternatives[0], intendedAmount)}
                  className="mt-2 inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[#C7A566] px-3 text-[11px] font-bold text-[#171208]"
                >
                  Switch to {boundaryAlternatives[0].name} <ArrowRight size={12} aria-hidden="true" />
                </button>
              </div>
            )}
            {!suggestionPlan && intendedAmount > 0 && !planFitsAmount(plan, intendedAmount) && (
              <p className="mt-2 text-[11px] leading-5 text-[#E7D3A1]">No active tier fits this amount yet. Adjust the amount or contact support.</p>
            )}

            <div className="mt-4 rounded-xl border border-white/10 bg-white/5 p-3">
              <p className="text-[10px] font-bold uppercase tracking-[.14em] text-[#94A69D]">Settlement</p>
              <p className="mt-1 text-sm font-semibold text-[#EAF2ED]">{cadenceLabel(plan)}</p>
              <p className="mt-1 text-[11px] leading-5 text-[#94A69D]">{cadenceDescription(plan)}</p>
              <p className="mt-1 text-[11px] leading-5 text-[#94A69D]">{earlyExitText}</p>
              <p className="mt-1 text-[11px] leading-5 text-[#94A69D]">Each position keeps its own maturity date. Use Top up to add to an existing position, or open another position in this tier.</p>
              <p className="mt-1 text-[11px] leading-5 text-[#94A69D]">Principal returns automatically at maturity. No claim step.</p>
            </div>

            <div className="mt-4 rounded-xl border border-white/10 bg-white/5 p-3">
              <p className="text-[10px] font-bold uppercase tracking-[.14em] text-[#94A69D]">At maturity</p>
              <p className="mt-1 text-sm font-semibold text-[#EAF2ED]">Choose what happens to this position</p>
              <p className="mt-1 text-[11px] leading-5 text-[#94A69D]">
                Payout is the default. Auto-rollover renews the position at maturity; the live plan sets any rollover or growth bonus. You can change this later.
              </p>
              <div className="mt-3 grid grid-cols-2 gap-2" role="group" aria-label="Maturity preference">
                <button
                  type="button"
                  aria-pressed={!rollover}
                  onClick={() => setRollover(false)}
                  className={`min-h-11 rounded-xl border px-3 py-2 text-left text-xs font-semibold transition ${!rollover ? 'border-transparent bg-[#C7A566] text-[#171208]' : 'border-white/10 bg-white/5 text-[#EAF2ED]'}`}
                >
                  Payout at maturity
                  <span className={`mt-1 block text-[10px] font-normal ${!rollover ? 'text-[#171208]/70' : 'text-[#94A69D]'}`}>Principal + settled earnings to your wallet.</span>
                </button>
                <button
                  type="button"
                  aria-pressed={rollover}
                  onClick={() => setRollover(true)}
                  className={`min-h-11 rounded-xl border px-3 py-2 text-left text-xs font-semibold transition ${rollover ? 'border-transparent bg-[#C7A566] text-[#171208]' : 'border-white/10 bg-white/5 text-[#EAF2ED]'}`}
                >
                  Auto-rollover +bonus
                  <span className={`mt-1 block text-[10px] font-normal ${rollover ? 'text-[#171208]/70' : 'text-[#94A69D]'}`}>Renew at maturity. The live plan sets any bonus.</span>
                </button>
              </div>
              {rollover ? (
                <>
                  <label className="mt-3 block">
                    <span className="text-xs text-[#94A69D]">What gets reinvested</span>
                    <select value={mode} onChange={(e) => {
                      const next = e.target.value as 'both' | 'principal_only' | 'growth'
                      setMode(next)
                      if (next === 'growth') setRollover(true)
                    }} className="mt-1 w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2.5 text-sm text-[#EAF2ED] outline-none focus:border-[#C7A566]">
                      <option value="both">Principal + earnings</option>
                      <option value="principal_only">Principal only (earnings to wallet)</option>
                      <option value="growth">{growthBonusBps != null ? `Growth · 100% compounds, no settlements (+${(growthBonusBps / 100).toFixed(2)}%/day)` : 'Growth · 100% compounds, no settlements'}</option>
                    </select>
                  </label>
                  <p className="mt-2 text-[10px] leading-4 text-[#94A69D]">
                    {mode === 'growth'
                      ? 'Frequency: daily compounding · no settlements · Destination: same plan · fixed term.'
                      : 'Frequency: at maturity · Destination: same plan.'}{' '}
                    You can change this later from the investment.
                  </p>
                </>
              ) : (
                <p className="mt-2 text-[10px] leading-4 text-[#94A69D]">
                  Principal and settled earnings return to your wallet automatically at maturity. No claim step.
                </p>
              )}
            </div>

            <button disabled={submitting || Boolean(amountError())} className="plan-cta mt-5 w-full rounded-xl px-4 py-3 text-sm font-semibold disabled:opacity-60">
              {nextPlanSuggestion ? `Continue with ${nextPlanSuggestion.name}` : 'Continue to deposit'}
            </button>
            <button
              type="button"
              disabled={submitting || Boolean(amountError())}
              onClick={() => void investFromWallet()}
              className="plan-inset plan-muted mt-2 w-full rounded-xl border px-4 py-3 text-sm font-semibold disabled:opacity-60"
            >
              {submitting ? 'Creating investment…' : nextPlanSuggestion ? `Move to ${nextPlanSuggestion.name} with ${money(intendedAmount)}` : 'Invest using wallet balance'}
            </button>

            {message && (
              <p className="mt-3 text-xs text-[#C7A566]">
                {message}{' '}
                <Link href="/dashboard/investments" className="font-semibold underline">View portfolio</Link>
              </p>
            )}
            {error && (
              <div role="alert" className="mt-3 rounded-xl border border-rose-300/30 bg-rose-300/10 p-3 text-xs text-rose-200">
                <p>{error}</p>
              </div>
            )}
          </form>
        </div>,
        document.body,
      )}

      {shareInvestment && <InvestmentShareDialog investment={shareInvestment} onClose={() => setShareInvestment(null)} />}
    </>
  )
}

import { planDailyRate, planIsPaused, type Investment, type Plan } from '@/lib/investment-api'

const toAmount = (value: unknown) => {
  const parsed = Number(value)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0
}

export function planMinimum(plan: Partial<Plan> | null | undefined): number {
  return toAmount(plan?.min_amount)
}

export function planMaximum(plan: Partial<Plan> | null | undefined): number {
  return toAmount(plan?.max_amount)
}

/** Upper band used for ordering/comparison; a plan with no maximum (0) counts as unbounded. */
function comparableMaximum(plan: Partial<Plan> | null | undefined): number {
  const maximum = planMaximum(plan)
  return maximum > 0 ? maximum : Number.MAX_SAFE_INTEGER
}

/** How far an amount is from fitting a plan: below its minimum or above its maximum. */
function distanceToFit(plan: Plan, amount: number): number {
  const minimum = planMinimum(plan)
  const maximum = planMaximum(plan)
  if (amount < minimum) return minimum - amount
  if (maximum > 0 && amount > maximum) return amount - maximum
  return 0
}

/** Prefer a plan that fits; otherwise choose the tier with the smallest top-up or overflow gap. */
function closestPlanForAmount(candidates: Plan[], amount: number): Plan | null {
  return (
    [...candidates].sort(
      (a, b) =>
        distanceToFit(a, amount) - distanceToFit(b, amount) ||
        planMinimum(a) - planMinimum(b) ||
        comparableMaximum(a) - comparableMaximum(b),
    )[0] ?? null
  )
}

export function planIsAvailable(plan: Partial<Plan> | null | undefined): boolean {
  if (!plan || planIsPaused(plan)) return false
  if (plan.sold_out === true || plan.availability_status === 'sold_out') return false
  return true
}

export function planFitsAmount(plan: Partial<Plan> | null | undefined, amount: number): boolean {
  const minimum = planMinimum(plan)
  const maximum = planMaximum(plan)
  if (!Number.isFinite(amount) || amount <= 0) return false
  if (minimum > 0 && amount < minimum) return false
  if (maximum > 0 && amount > maximum) return false
  return true
}

const amountLabel = (value: number) => value.toLocaleString('en-US', { maximumFractionDigits: 2 })

export type TierCapBoundary = {
  plan: Partial<Plan>
  amount: number
  cap: number
  overBy: number
  nextPlan: Plan | null
  /** Amount to open in the next plan; clamped to its minimum/maximum. */
  nextPlanAmount: number
  nextPlanFits: boolean
  /** Remainder that the next plan cannot absorb and needs another tier or support. */
  leftover: number
  message: string
}

/**
 * Reject a deposit above a tier cap instead of silently truncating it.
 * The message points the member at the next tier for the remainder.
 */
export function tierCapBoundary(
  plan: Partial<Plan> | null | undefined,
  amount: number,
  plans: Plan[] = [],
): TierCapBoundary | null {
  if (!plan) return null
  const cap = planMaximum(plan)
  if (!(cap > 0) || !(amount > cap)) return null
  const remainder = amount - cap
  const candidates = plans.filter(
    (candidate) =>
      candidate.id !== plan.id &&
      planIsAvailable(candidate) &&
      (planMaximum(candidate) === 0 || planMaximum(candidate) > cap || planMinimum(candidate) > cap),
  )
  const nextPlan = closestPlanForAmount(candidates, remainder)
  const planName = plan.name ?? 'This plan'
  const nextMinimum = nextPlan ? planMinimum(nextPlan) : 0
  const nextMaximum = nextPlan ? planMaximum(nextPlan) : 0
  const nextPlanFits = Boolean(nextPlan && planFitsAmount(nextPlan, remainder))
  const nextPlanAmount = nextPlan
    ? nextPlanFits
      ? remainder
      : Math.max(nextMinimum, nextMaximum > 0 ? Math.min(remainder, nextMaximum) : remainder)
    : 0
  const leftover = nextPlan ? Math.max(0, remainder - nextPlanAmount) : remainder
  const nextStep = nextPlan
    ? nextPlanFits
      ? `deposit ${amountLabel(cap)} and open a ${nextPlan.name} position for the ${amountLabel(remainder)} remainder`
      : remainder < nextMinimum
        ? `deposit ${amountLabel(cap)} and open a ${nextPlan.name} position from ${amountLabel(nextMinimum)}`
        : `deposit ${amountLabel(cap)} and open a ${nextPlan.name} position with up to ${amountLabel(nextPlanAmount)}; place the remaining ${amountLabel(leftover)} in a higher tier`
    : `deposit ${amountLabel(cap)} and contact support for the ${amountLabel(remainder)} remainder`
  const message = `${planName} caps at ${amountLabel(cap)} USDT — ${nextStep}.`
  return { plan, amount, cap, overBy: remainder, nextPlan, nextPlanAmount, nextPlanFits, leftover, message }
}

export function findPlansForAmount(plans: Plan[], amount: number, excludePlanId?: number): Plan[] {
  return plans
    .filter((plan) => planIsAvailable(plan) && plan.id !== excludePlanId && planFitsAmount(plan, amount))
    // Shared boundaries belong to the higher tier: 500 selects Silver, not Bronze.
    .sort((a, b) => planMinimum(b) - planMinimum(a) || comparableMaximum(b) - comparableMaximum(a))
}

/** Immediate higher tier that accepts the full amount, used when an amount exceeds the current tier cap. */
export function nextPlanForAmount(
  plans: Plan[],
  amount: number,
  currentPlan: Partial<Plan> | null | undefined,
): Plan | null {
  const currentMinimum = planMinimum(currentPlan)
  return (
    plans
      .filter(
        (plan) =>
          plan.id !== currentPlan?.id &&
          planIsAvailable(plan) &&
          planMinimum(plan) > currentMinimum &&
          planFitsAmount(plan, amount),
      )
      .sort((a, b) => planMinimum(a) - planMinimum(b) || comparableMaximum(a) - comparableMaximum(b))[0] ?? null
  )
}

export function nextPlanForValue(
  plans: Plan[],
  currentPlan: Partial<Plan> | null | undefined,
  value: number,
): Plan | null {
  const currentMaximum = planMaximum(currentPlan)
  if (currentMaximum <= 0 || value <= currentMaximum) return null
  const candidates = plans.filter(
    (plan) => planIsAvailable(plan) && plan.id !== currentPlan?.id && comparableMaximum(plan) > currentMaximum,
  )
  return closestPlanForAmount(candidates, value)
}

/** Next catalogue tier by daily rate, with shared boundaries belonging to the higher tier. */
export function nextRateTier(
  plans: Plan[],
  currentPlan: Partial<Plan> | null | undefined,
): Plan | null {
  if (!currentPlan) return null
  const currentRate = planDailyRate(currentPlan)
  const currentMinimum = planMinimum(currentPlan)
  const currentMaximum = planMaximum(currentPlan)
  const candidates = plans.filter((plan) => {
    if (!planIsAvailable(plan) || plan.id === currentPlan.id) return false
    if (planDailyRate(plan) > currentRate) return true
    return currentMaximum > 0 && planMinimum(plan) >= currentMaximum && planMinimum(plan) > currentMinimum
  })
  return (
    [...candidates].sort(
      (a, b) =>
        planMinimum(a) - planMinimum(b) ||
        planDailyRate(a) - planDailyRate(b) ||
        comparableMaximum(a) - comparableMaximum(b),
    )[0] ?? null
  )
}

export function investmentCurrentValue(investment: Investment): number {
  const principal = Number(investment.principal ?? 0)
  const accrued = Number(investment.net_accrued_total ?? investment.accrued_total ?? 0)
  return Math.max(0, principal + (Number.isFinite(accrued) ? accrued : 0))
}

export function investmentProjectedValue(investment: Investment): number {
  const principal = Number(investment.principal ?? 0)
  if (!(principal > 0)) return 0
  const dailyPercent =
    investment.daily_rate_bps != null
      ? Number(investment.daily_rate_bps) / 100
      : planDailyRate(investment.plan)
  const days = Math.max(0, Number(investment.plan?.duration_days ?? 0))
  if (dailyPercent > 0 && days > 0) return principal * (1 + (dailyPercent / 100) * days)
  return investmentCurrentValue(investment)
}

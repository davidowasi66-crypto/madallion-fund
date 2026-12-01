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

export function findPlansForAmount(plans: Plan[], amount: number, excludePlanId?: number): Plan[] {
  return plans
    .filter((plan) => planIsAvailable(plan) && plan.id !== excludePlanId && planFitsAmount(plan, amount))
    .sort((a, b) => planMinimum(a) - planMinimum(b) || comparableMaximum(a) - comparableMaximum(b))
}

export function nextPlanForValue(
  plans: Plan[],
  currentPlan: Partial<Plan> | null | undefined,
  value: number,
): Plan | null {
  const currentMaximum = planMaximum(currentPlan)
  if (currentMaximum <= 0 || value <= currentMaximum) return null
  const candidates = plans
    .filter((plan) => planIsAvailable(plan) && plan.id !== currentPlan?.id && comparableMaximum(plan) > currentMaximum)
    .sort((a, b) => planMinimum(a) - planMinimum(b) || comparableMaximum(a) - comparableMaximum(b))
  return candidates.find((plan) => planFitsAmount(plan, value)) ?? candidates[0] ?? null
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

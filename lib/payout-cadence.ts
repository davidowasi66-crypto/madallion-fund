export type PayoutMode = 'upfront' | 'weekly' | 'biweekly' | 'monthly' | 'at_maturity'

export type CadenceSource = {
  id?: number
  name?: string
  duration_days?: number
  payout_mode?: PayoutMode | string
  payout_cadence?: string
  settlement_interval_days?: number
  first_settlement_day?: number
  settlement_day_of_month?: number
  early_exit_allowed?: boolean
  early_exit_penalty_bps?: number
}

export const EARLY_EXIT_PENALTY_BPS = 500
export const EARLY_EXIT_PENALTY_PCT = EARLY_EXIT_PENALTY_BPS / 100
export const TRIAL_MAX_AMOUNT = 49
export const TRIAL_MAX_DAYS = 30
export const MONTHLY_SETTLEMENT_DAY = 30
export const MAX_SETTLEMENT_TERM_SHARE = 0.25
export const ROLLOVER_OFFER_DAYS_BEFORE = 3
export const ROLLOVER_OFFER_BONUS_BPS = 2
export const GROWTH_MODE_RATE_BONUS_BPS = 5
export const GROWTH_MODE_COMPOUND_PCT = 100
export const LOCK_BOOST_RATE_BONUS_BPS = 4
export const LOCK_BOOST_EXTENSION_OPTIONS = [7, 14, 30] as const
export const AUTO_ROLLOVER_DEFAULT_TERMS = 1
export const AUTO_ROLLOVER_CANCEL_DAYS_BEFORE = 3

export const ordinal = (value: number): string => {
  const mod100 = value % 100
  if (mod100 >= 11 && mod100 <= 13) return `${value}th`
  switch (value % 10) {
    case 1: return `${value}st`
    case 2: return `${value}nd`
    case 3: return `${value}rd`
    default: return `${value}th`
  }
}

export function normalizePayoutMode(value: unknown): PayoutMode | undefined {
  const text = String(value ?? '').trim().toLowerCase()
  if (!text) return undefined
  if (/upfront|prepaid|paid at deposit|at deposit/.test(text)) return 'upfront'
  if (/biweekly|bi-weekly|fortnight|every 14|14 day/.test(text)) return 'biweekly'
  if (/weekly|every 7|7 day/.test(text)) return 'weekly'
  if (/monthly|30th|each month/.test(text)) return 'monthly'
  if (/at maturity|maturity|single payment|term end/.test(text)) return 'at_maturity'
  return undefined
}

export function isTrialPlan(plan: CadenceSource | null | undefined): boolean {
  if (!plan) return false
  if (plan.id === -1) return true
  return /trial|tester/i.test(String(plan.name ?? ''))
}

export function planPayoutMode(plan: CadenceSource | null | undefined): PayoutMode {
  if (!plan) return 'at_maturity'
  return normalizePayoutMode(plan.payout_mode)
    ?? normalizePayoutMode(plan.payout_cadence)
    ?? (isTrialPlan(plan) ? 'upfront' : 'at_maturity')
}

export function settlementIntervalDays(plan: CadenceSource | null | undefined): number {
  if (!plan) return 0
  const mode = planPayoutMode(plan)
  const duration = Math.max(0, Number(plan.duration_days ?? 0))
  if (mode === 'upfront') return 0

  const explicit = Number(plan.settlement_interval_days ?? 0)
  let requested = explicit > 0
    ? explicit
    : mode === 'weekly'
      ? duration >= 60 ? 14 : 7
      : mode === 'biweekly'
        ? 14
        : mode === 'monthly'
          ? 30
          : duration

  if (!(requested > 0)) return 0
  if ((mode === 'weekly' || mode === 'biweekly') && duration > 0) {
    const cap = Math.max(1, Math.floor(duration * MAX_SETTLEMENT_TERM_SHARE))
    requested = Math.min(requested, cap)
  }
  return requested
}

export function firstSettlementDay(plan: CadenceSource | null | undefined): number | null {
  if (!plan) return null
  const mode = planPayoutMode(plan)
  const duration = Math.max(0, Number(plan.duration_days ?? 0))
  if (mode === 'upfront') return 0

  const explicit = Number(plan.first_settlement_day ?? 0)
  if (explicit > 0) {
    const interval = settlementIntervalDays(plan)
    const bounded = (mode === 'weekly' || mode === 'biweekly') && interval > 0
      ? Math.min(explicit, interval)
      : explicit
    return duration > 0 ? Math.min(bounded, duration) : bounded
  }
  const interval = settlementIntervalDays(plan)
  if (interval > 0) return duration > 0 ? Math.min(interval, duration) : interval
  return duration > 0 ? duration : null
}

export function settlementDayOfMonth(plan: CadenceSource | null | undefined): number {
  const explicit = Number(plan?.settlement_day_of_month ?? 0)
  return explicit >= 1 && explicit <= 31 ? explicit : MONTHLY_SETTLEMENT_DAY
}

export function cadenceLabel(plan: CadenceSource | null | undefined): string {
  switch (planPayoutMode(plan)) {
    case 'upfront': return 'Upfront'
    case 'weekly': return 'Weekly'
    case 'biweekly': return 'Biweekly'
    case 'monthly': return 'Monthly'
    default: return 'At maturity'
  }
}

export function cadenceDescription(plan: CadenceSource | null | undefined): string {
  if (!plan) return 'Settlement schedule is set by the plan.'
  const mode = planPayoutMode(plan)
  const interval = settlementIntervalDays(plan)
  const first = firstSettlementDay(plan)
  switch (mode) {
    case 'upfront':
      return 'Interest is paid at deposit. Principal stays locked until maturity. No early withdrawal.'
    case 'weekly':
      return `Accrues daily and settles every ${interval} days${first ? `, first on day ${first}` : ''}.`
    case 'biweekly':
      return `Accrues daily and settles every ${interval} days${first ? `, first on day ${first}` : ''}.`
    case 'monthly':
      return `Accrues daily and settles on the ${ordinal(settlementDayOfMonth(plan))} of each month, with the final settlement at maturity.`
    default:
      return 'Accrues daily and settles once at maturity.'
  }
}

export function earlyExitAllowed(plan: CadenceSource | null | undefined): boolean {
  if (!plan) return false
  if (isTrialPlan(plan) || planPayoutMode(plan) === 'upfront') return false
  return plan.early_exit_allowed !== false
}

export function earlyExitPenaltyBps(plan: CadenceSource | null | undefined): number {
  const raw = plan?.early_exit_penalty_bps
  if (raw == null || String(raw).trim() === '') return EARLY_EXIT_PENALTY_BPS
  const explicit = Number(raw)
  return Number.isFinite(explicit) && explicit >= 0 ? explicit : EARLY_EXIT_PENALTY_BPS
}

export function earlyExitPenalty(principal: number, plan?: CadenceSource | null): number {
  const value = Number(principal)
  return value > 0 ? value * (earlyExitPenaltyBps(plan) / 10_000) : 0
}

export function earlyExitNet(principal: number, plan?: CadenceSource | null): number {
  const value = Number(principal)
  return value > 0 ? Math.max(0, value - earlyExitPenalty(value, plan)) : 0
}

export function earlyExitTerms(plan: CadenceSource | null | undefined): string {
  if (!earlyExitAllowed(plan)) return isTrialPlan(plan) ? 'Not available on Trial.' : 'No early withdrawal on this plan.'
  return `${(earlyExitPenaltyBps(plan) / 100).toFixed(2)}% principal penalty. Unpaid interest is forfeited.`
}

export function rolloverOfferOpen(maturity: number | null | undefined, now = Date.now()): boolean {
  if (maturity == null || !Number.isFinite(maturity)) return false
  const remaining = maturity - now
  return remaining > 0 && remaining <= ROLLOVER_OFFER_DAYS_BEFORE * 86_400_000
}

export function rolloverOfferRateBps(baseBps: number, bonusBps = ROLLOVER_OFFER_BONUS_BPS): number {
  return Math.max(0, Number(baseBps) || 0) + bonusBps
}

export function growthModeRateBps(baseBps: number, bonusBps = GROWTH_MODE_RATE_BONUS_BPS): number {
  return Math.max(0, Number(baseBps) || 0) + bonusBps
}

export function rolloverOfferTerms(planName?: string, bonusBps = ROLLOVER_OFFER_BONUS_BPS): string {
  const plan = planName?.trim() || 'the same tier'
  return `Roll into ${plan} at +${(bonusBps / 100).toFixed(2)}%/day for one term. Your principal stays in place.`
}

export function lockBoostRateBps(baseBps: number, bonusBps = LOCK_BOOST_RATE_BONUS_BPS): number {
  return Math.max(0, Number(baseBps) || 0) + bonusBps
}

export function lockBoostTerms(extensionDays: number, bonusBps = LOCK_BOOST_RATE_BONUS_BPS): string {
  return `Extend this term by ${extensionDays} ${extensionDays === 1 ? 'day' : 'days'} at +${(bonusBps / 100).toFixed(2)}%/day on the extension. Your current term stays unchanged.`
}

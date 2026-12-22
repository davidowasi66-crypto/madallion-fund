export type PayoutMode = 'upfront' | 'daily' | 'weekly' | 'biweekly' | 'monthly' | 'semiannual' | 'at_maturity'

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
}

export const MONTHLY_SETTLEMENT_DAY = 30
export const ROLLOVER_OFFER_DAYS_BEFORE = 3
export const GROWTH_MODE_COMPOUND_PCT = 100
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
  if (/daily|every day|each day/.test(text)) return 'daily'
  if (/biweekly|bi-weekly|fortnight|every 14|14 day/.test(text)) return 'biweekly'
  if (/weekly|every 7|7 day/.test(text)) return 'weekly'
  if (/monthly|30th|each month/.test(text)) return 'monthly'
  if (/semiannual|semi-annual|half[- ]yearly|half[- ]year|every 90|90 day|two .*3 month/.test(text)) return 'semiannual'
  if (/at maturity|maturity|single payment|term end/.test(text)) return 'at_maturity'
  return undefined
}

export function planPayoutMode(plan: CadenceSource | null | undefined): PayoutMode {
  if (!plan) return 'at_maturity'
  return normalizePayoutMode(plan.payout_mode)
    ?? normalizePayoutMode(plan.payout_cadence)
    ?? 'at_maturity'
}

export function settlementIntervalDays(plan: CadenceSource | null | undefined): number {
  if (!plan) return 0
  const mode = planPayoutMode(plan)
  const duration = Math.max(0, Number(plan.duration_days ?? 0))
  if (mode === 'upfront') return 0

  const explicit = Number(plan.settlement_interval_days ?? 0)
  if (explicit > 0) return explicit
  if (mode === 'daily') return 1
  if (mode === 'weekly') return 7
  if (mode === 'biweekly') return 14
  if (mode === 'monthly') return 30
  if (mode === 'semiannual') return 90
  return duration
}

export function firstSettlementDay(plan: CadenceSource | null | undefined): number | null {
  if (!plan) return null
  const mode = planPayoutMode(plan)
  const duration = Math.max(0, Number(plan.duration_days ?? 0))
  if (mode === 'upfront') return 0

  const explicit = Number(plan.first_settlement_day ?? 0)
  if (explicit > 0) return duration > 0 ? Math.min(explicit, duration) : explicit
  const interval = settlementIntervalDays(plan)
  if (interval > 0) return duration > 0 ? Math.min(interval, duration) : interval
  return duration > 0 ? duration : null
}

export function settlementDayOfMonth(plan: CadenceSource | null | undefined): number {
  const explicit = Number(plan?.settlement_day_of_month ?? 0)
  return explicit >= 1 && explicit <= 31 ? explicit : MONTHLY_SETTLEMENT_DAY
}

/** Monthly plans clamp the configured day to the last day of shorter months (for example, February). */
export function settlementDayLabel(plan: CadenceSource | null | undefined): string {
  const day = settlementDayOfMonth(plan)
  return day >= 29
    ? `${ordinal(day)} of each month (or the last day when the month is shorter)`
    : `${ordinal(day)} of each month`
}

export function settlementDayShortLabel(plan: CadenceSource | null | undefined): string {
  const day = settlementDayOfMonth(plan)
  return day >= 29 ? `${ordinal(day)} / month-end` : `${ordinal(day)} of each month`
}

export function cadenceLabel(plan: CadenceSource | null | undefined): string {
  const mode = planPayoutMode(plan)
  if (mode === 'daily' || mode === 'weekly' || mode === 'biweekly') {
    const interval = settlementIntervalDays(plan)
    const standard = mode === 'daily' ? 1 : mode === 'weekly' ? 7 : 14
    if (interval > 0 && interval !== standard) {
      if (interval === 1) return 'Daily'
      if (interval === 7) return 'Weekly'
      if (interval === 14) return 'Biweekly'
      return `Every ${interval} days`
    }
  }
  switch (mode) {
    case 'upfront': return 'Upfront'
    case 'daily': return 'Daily'
    case 'weekly': return 'Weekly'
    case 'biweekly': return 'Biweekly'
    case 'monthly': return 'Monthly'
    case 'semiannual': return 'Semiannual'
    default: return 'At maturity'
  }
}

export function firstPayoutLabel(plan: CadenceSource | null | undefined): string {
  const mode = planPayoutMode(plan)
  if (mode === 'upfront') return 'At deposit'
  if (mode === 'monthly') return settlementDayShortLabel(plan)
  if (mode === 'at_maturity') return 'At maturity'
  const first = firstSettlementDay(plan)
  return first == null ? 'Per plan terms' : `Day ${first}`
}

export function payoutSummary(plan: CadenceSource | null | undefined): string {
  const mode = planPayoutMode(plan)
  if (mode === 'upfront') return 'Interest paid upfront'
  if (mode === 'at_maturity') return 'Accrues daily · pays at maturity'
  if (mode === 'semiannual') return 'Accrues daily · pays every 90 days'
  return `Accrues daily · pays ${cadenceLabel(plan).toLowerCase()}`
}

export function cadenceDescription(plan: CadenceSource | null | undefined): string {
  if (!plan) return 'Settlement schedule is set by the plan.'
  const mode = planPayoutMode(plan)
  const interval = settlementIntervalDays(plan)
  const first = firstSettlementDay(plan)
  switch (mode) {
    case 'upfront':
      return 'Interest is paid at deposit. Principal stays locked until maturity. No early withdrawal.'
    case 'daily':
      return interval > 1 ? `Accrues daily and settles every ${interval} days.` : 'Accrues daily and settles every day.'
    case 'weekly':
    case 'biweekly':
      return interval === 1
        ? `Accrues daily and settles every day${first ? `, first on day ${first}` : ''}.`
        : `Accrues daily and settles every ${interval} days${first ? `, first on day ${first}` : ''}.`
    case 'monthly':
      return `Accrues daily and settles on the ${settlementDayLabel(plan)}, with the final settlement at maturity.`
    case 'semiannual':
      return `Accrues daily and settles every ${interval || 90} days, with the final settlement at maturity.`
    default:
      return 'Accrues daily and settles once at maturity.'
  }
}

export type SettlementClock = {
  startAt?: number | null
  maturityAt?: number | null
  now?: number
  nextPayoutAt?: number | null
  lastSettlementAt?: number | null
}

export type SettlementCycle = {
  startAt: number
  endAt: number
  days: number
  mode: PayoutMode
}

const DAY_MS = 86_400_000

const finiteTime = (value: number | null | undefined): number | null =>
  value != null && Number.isFinite(value) ? value : null

function monthlySettlementAfter(plan: CadenceSource | null | undefined, anchor: number): number {
  const day = settlementDayOfMonth(plan)
  const atDay = (year: number, month: number) => {
    const lastDay = new Date(year, month + 1, 0).getDate()
    return new Date(year, month, Math.min(day, lastDay)).getTime()
  }
  const start = new Date(anchor)
  let year = start.getFullYear()
  let month = start.getMonth()
  let candidate = atDay(year, month)
  if (candidate <= anchor) {
    month += 1
    if (month > 11) { month = 0; year += 1 }
    candidate = atDay(year, month)
  }
  return candidate
}

/**
 * The settlement window currently open for a position. Unlike nextSettlementAt,
 * this can return an end date in the past: that means the cycle is full and the
 * ledger is waiting to credit it. After the credit, last_settlement_at moves and
 * the next cycle starts from there.
 */
export function currentSettlementCycle(
  plan: CadenceSource | null | undefined,
  { startAt, maturityAt, now = Date.now(), lastSettlementAt }: SettlementClock = {},
): SettlementCycle | null {
  const mode = planPayoutMode(plan)
  if (mode === 'upfront') return null

  const start = finiteTime(startAt)
  const maturity = finiteTime(maturityAt)
  const last = finiteTime(lastSettlementAt)

  if (mode === 'at_maturity') {
    if (maturity == null) return null
    const cycleStart = last ?? start ?? now
    if (maturity <= cycleStart) return null
    return {
      startAt: cycleStart,
      endAt: maturity,
      days: Math.max(1, Math.round((maturity - cycleStart) / DAY_MS)),
      mode,
    }
  }

  if (mode === 'daily' || mode === 'weekly' || mode === 'biweekly' || mode === 'semiannual') {
    const interval = Math.max(1, settlementIntervalDays(plan))
    const anchor = last ?? start
    if (anchor == null) return null
    const first = last == null ? Math.max(1, firstSettlementDay(plan) ?? interval) : interval
    const endAt = Math.min(anchor + first * DAY_MS, maturity ?? Number.POSITIVE_INFINITY)
    if (endAt <= anchor) return null
    return {
      startAt: anchor,
      endAt,
      days: Math.max(1, Math.round((endAt - anchor) / DAY_MS)),
      mode,
    }
  }

  if (mode !== 'monthly') return null
  const anchor = last ?? start
  if (anchor == null) return null
  const endAt = Math.min(monthlySettlementAfter(plan, anchor), maturity ?? Number.POSITIVE_INFINITY)
  if (endAt <= anchor) return null
  return {
    startAt: anchor,
    endAt,
    days: Math.max(1, Math.round((endAt - anchor) / DAY_MS)),
    mode,
  }
}

/** Next interest settlement date, or the maturity date for at-maturity plans. */
export function nextSettlementAt(
  plan: CadenceSource | null | undefined,
  { startAt, maturityAt, now = Date.now(), nextPayoutAt }: SettlementClock = {},
): number | null {
  const explicit = nextPayoutAt != null && Number.isFinite(nextPayoutAt) ? nextPayoutAt : null
  if (explicit != null && explicit > now) return explicit

  const mode = planPayoutMode(plan)
  const maturity = maturityAt != null && Number.isFinite(maturityAt) ? maturityAt : null
  if (mode === 'upfront') return null
  if (mode === 'at_maturity') return maturity != null && maturity > now ? maturity : null

  if (mode === 'daily' || mode === 'weekly' || mode === 'biweekly' || mode === 'semiannual') {
    if (startAt == null || !Number.isFinite(startAt)) return maturity != null && maturity > now ? maturity : null
    const interval = Math.max(1, settlementIntervalDays(plan))
    const first = Math.max(1, firstSettlementDay(plan) ?? interval)
    const firstAt = startAt + first * DAY_MS
    if (firstAt > now) return maturity != null && firstAt > maturity ? (maturity > now ? maturity : null) : firstAt
    const elapsedIntervals = Math.floor((now - firstAt) / DAY_MS / interval)
    const next = firstAt + (elapsedIntervals + 1) * interval * DAY_MS
    return maturity != null && next > maturity ? (maturity > now ? maturity : null) : next
  }

  if (mode !== 'monthly') return null
  if (startAt == null || !Number.isFinite(startAt)) return maturity != null && maturity > now ? maturity : null

  const day = settlementDayOfMonth(plan)
  const atDay = (year: number, month: number) => {
    const lastDay = new Date(year, month + 1, 0).getDate()
    return new Date(year, month, Math.min(day, lastDay)).getTime()
  }
  const start = new Date(startAt)
  let year = start.getFullYear()
  let month = start.getMonth()
  let next = atDay(year, month)
  if (next <= startAt) {
    month += 1
    if (month > 11) { month = 0; year += 1 }
    next = atDay(year, month)
  }
  while (next <= now) {
    month += 1
    if (month > 11) { month = 0; year += 1 }
    next = atDay(year, month)
  }
  if (maturity != null && next > maturity) return maturity > now ? maturity : null
  return next
}

export function rolloverOfferOpen(maturity: number | null | undefined, now = Date.now()): boolean {
  if (maturity == null || !Number.isFinite(maturity)) return false
  const remaining = maturity - now
  return remaining > 0 && remaining <= ROLLOVER_OFFER_DAYS_BEFORE * 86_400_000
}

export function rolloverOfferRateBps(baseBps: number, bonusBps = 0): number {
  return Math.max(0, Number(baseBps) || 0) + bonusBps
}

export function growthModeRateBps(baseBps: number, bonusBps = 0): number {
  return Math.max(0, Number(baseBps) || 0) + bonusBps
}

export function rolloverOfferTerms(planName?: string, bonusBps = 0): string {
  const plan = planName?.trim() || 'the same tier'
  return `Roll into ${plan} at +${(bonusBps / 100).toFixed(2)}%/day for one term. Your principal stays in place.`
}

export function lockBoostRateBps(baseBps: number, bonusBps = 0): number {
  return Math.max(0, Number(baseBps) || 0) + bonusBps
}

export function lockBoostTerms(extensionDays: number, bonusBps = 0): string {
  return `Extend this term by ${extensionDays} ${extensionDays === 1 ? 'day' : 'days'} at +${(bonusBps / 100).toFixed(2)}%/day on the extension. Your current term stays unchanged.`
}

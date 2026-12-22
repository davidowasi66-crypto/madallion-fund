import type { Plan } from '@/lib/investment-api'

export type ReferralRewardTier = { plan: string; amount: number }

export const REFERRAL_CLAWBACK_DAYS = 7
export const SELF_REFERRAL_MAX_LINKED_ACCOUNTS = 3
export const SELF_REFERRAL_ALLOWED_PER_CLUSTER = 1
export const ONE_TIME_DEVICE_FINGERPRINT_LIMIT = 1
export const REFERRAL_DAILY_CREDITED_LIMIT = 3
export const REFERRAL_CLUSTER_SIGNALS = ['ip', 'device_fingerprint', 'funding_wallet'] as const

const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100

/**
 * Referral rewards are in USDT and are selected by the plan the invitee funds.
 * The live plan catalogue is the only source of truth.
 */
const REWARD_METADATA_KEYS = [
  'referral_reward',
  'referral_reward_amount',
  'referral_commission',
] as const

function rewardFromMetadata(plan: Partial<Plan>): number | null {
  const metadata =
    plan.metadata && typeof plan.metadata === 'object' ? (plan.metadata as Record<string, unknown>) : null
  if (!metadata) return null
  for (const key of REWARD_METADATA_KEYS) {
    const raw = metadata[key]
    if (raw == null || raw === '') continue
    const amount = Number(raw)
    if (Number.isFinite(amount) && amount >= 0) return amount
  }
  return null
}

/** Referral reward for a plan, taken only from the live catalogue. */
export function referralRewardForPlan(plan: Partial<Plan> | null | undefined): number {
  if (!plan) return 0
  const direct = Number(plan.referral_reward)
  if (plan.referral_reward != null && Number.isFinite(direct) && direct >= 0) return direct
  const fromMetadata = rewardFromMetadata(plan)
  return fromMetadata ?? 0
}

/** Reward table for the live catalogue. */
export function referralRewardTiers(plans?: Array<Partial<Plan>> | null): ReferralRewardTier[] {
  return (plans ?? [])
    .map((plan) => ({ plan: String(plan.name ?? '').trim(), amount: referralRewardForPlan(plan) }))
    .filter((tier) => tier.plan.length > 0)
}

/** Positive reward band for a tier table, used by copy that cannot know the invitee's plan. */
export function referralRewardRange(tiers: ReferralRewardTier[]): { min: number; max: number } {
  const amounts = tiers.map((tier) => tier.amount).filter((amount) => amount > 0)
  return amounts.length
    ? { min: Math.min(...amounts), max: Math.max(...amounts) }
    : { min: 0, max: 0 }
}

const money = (value: number) => `${Math.round(value).toLocaleString('en-US')} USDT`

/** "500 USDT–3,000 USDT" style label used in copy that cannot know the invitee's plan yet. */
export function referralRewardRangeLabel(range: { min: number; max: number }): string {
  if (range.max <= 0) return 'no referral reward published'
  if (range.min === range.max) return money(range.max)
  return `${money(range.min)}–${money(range.max)}`
}

export const REFERRAL_POLICY_RULES = [
  'Paid on activation, once per referred user per tier. Only the first activation in a tier pays, so cycling deposit → withdraw → redeposit does not earn again.',
  'The reward amount is set by the plan the invitee activates and is shown in the live plan catalogue.',
  `One-time plans are limited to ${ONE_TIME_DEVICE_FINGERPRINT_LIMIT} per device fingerprint, not one per wallet.`,
  'Principal on a one-time plan stays locked for the term shown on its live plan card.',
  `Clawback applies if the referred position exits within ${REFERRAL_CLAWBACK_DAYS} days.`,
  `Linked accounts are clustered on IP, device fingerprint, and funding wallet. Self-referral is allowed once per wallet cluster and is flagged for review above ${SELF_REFERRAL_MAX_LINKED_ACCOUNTS}.`,
  `More than ${REFERRAL_DAILY_CREDITED_LIMIT} new credited referrals in a day triggers manual review.`,
] as const

export const REFERRAL_QUALIFICATION_RULES = [
  ...REFERRAL_POLICY_RULES,
  'Registration alone does not qualify; the referred member must activate an investment.',
  'The ledger qualifies the referral and posts the credit to the referrer wallet as “Referral payment”.',
  'Never calculate or post referral credits from browser storage.',
] as const

/** Idempotency key for “once per referred user per tier”. */
export function referralRewardKey(
  referrerId: string | number,
  referredUserId: string | number,
  planId: string | number,
): string {
  return `${referrerId}:${referredUserId}:${planId}`
}

export type CommissionCapResult = {
  paid: number
  shortfall: number
  capped: boolean
  remaining: number
}

/** A cap pays the cap and records the shortfall; a cap of 0 means no cap. */
export function applyCommissionCap(amount: number, cap: number, alreadyPaid = 0): CommissionCapResult {
  const value = Math.max(0, Number(amount) || 0)
  const capValue = Math.max(0, Number(cap) || 0)
  if (!(capValue > 0)) return { paid: value, shortfall: 0, capped: false, remaining: 0 }
  const used = Math.max(0, Number(alreadyPaid) || 0)
  const remaining = Math.max(0, capValue - used)
  const paid = round2(Math.min(value, remaining))
  return {
    paid,
    shortfall: round2(value - paid),
    capped: value > paid,
    remaining: round2(remaining - paid),
  }
}

export type MonthlyCapEntry = { id: string; amount: number }
export type MonthlyAffiliateCapResult = {
  entries: Array<MonthlyCapEntry & { paid: number }>
  totalPaid: number
  shortfall: number
  carryForward: number
  expired: number
  scale: number
  capped: boolean
}

/**
 * Monthly affiliate cap: pay the cap pro-rata across the month's commissions,
 * carry this month's remainder once, and expire any carry that missed its month.
 */
export function applyMonthlyAffiliateCap(
  entries: MonthlyCapEntry[],
  cap: number,
  carriedFromPreviousMonth = 0,
): MonthlyAffiliateCapResult {
  const normalized = entries.map((entry) => ({
    id: entry.id,
    amount: Math.max(0, Number(entry.amount) || 0),
  }))
  const total = round2(normalized.reduce((sum, entry) => sum + entry.amount, 0))
  const carryIn = Math.max(0, Number(carriedFromPreviousMonth) || 0)
  const capValue = Math.max(0, Number(cap) || 0)
  if (!(capValue > 0)) {
    return {
      entries: normalized.map((entry) => ({ ...entry, paid: entry.amount })),
      totalPaid: round2(total + carryIn),
      shortfall: 0,
      carryForward: 0,
      expired: 0,
      scale: 1,
      capped: false,
    }
  }
  const totalPaid = round2(Math.min(round2(total + carryIn), capValue))
  const carryPaid = round2(Math.min(carryIn, totalPaid))
  const expired = round2(carryIn - carryPaid)
  const forEntries = round2(totalPaid - carryPaid)
  const scale = total > 0 ? forEntries / total : 0
  let allocated = 0
  const paidEntries = normalized.map((entry) => {
    const paid = round2(entry.amount * scale)
    allocated = round2(allocated + paid)
    return { ...entry, paid }
  })
  // Keep rounding from creating or destroying a cent against the cap.
  if (paidEntries.length && allocated !== forEntries) {
    const last = paidEntries[paidEntries.length - 1]
    last.paid = round2(Math.max(0, last.paid + round2(forEntries - allocated)))
  }
  const paidToEntries = round2(paidEntries.reduce((sum, entry) => sum + entry.paid, 0))
  const shortfall = round2(Math.max(0, total - paidToEntries))
  return {
    entries: paidEntries,
    totalPaid,
    shortfall,
    carryForward: shortfall,
    expired,
    scale,
    capped: shortfall > 0 || expired > 0,
  }
}

export function selfReferralAllowed(priorSelfReferrals: number): boolean {
  return Math.max(0, Number(priorSelfReferrals) || 0) < SELF_REFERRAL_ALLOWED_PER_CLUSTER
}

export function selfReferralReviewRequired(linkedAccounts: number): boolean {
  return Math.max(0, Number(linkedAccounts) || 0) > SELF_REFERRAL_MAX_LINKED_ACCOUNTS
}

/** One-time plans are limited to one per device fingerprint, not one per wallet. */
export function oneTimeAllowedForDevice(priorOneTimeOnDevice: number): boolean {
  return Math.max(0, Number(priorOneTimeOnDevice) || 0) < ONE_TIME_DEVICE_FINGERPRINT_LIMIT
}

/** More than three newly credited referrals in a day goes to manual review. */
export function affiliateBlastReviewRequired(dailyCreditedReferrals: number): boolean {
  return Math.max(0, Number(dailyCreditedReferrals) || 0) > REFERRAL_DAILY_CREDITED_LIMIT
}

export type ReferralAbuseCheck = {
  priorOneTimeOnDevice?: number
  dailyCreditedReferrals?: number
  linkedAccounts?: number
  firstActivationInTier?: boolean
  exitedWithinClawback?: boolean
}

/** Returns the review reasons for a referral; an empty list means it passes the published controls. */
export function referralAbuseReasons(input: ReferralAbuseCheck): string[] {
  const reasons: string[] = []
  if (!oneTimeAllowedForDevice(input.priorOneTimeOnDevice ?? 0)) {
    reasons.push(`A one-time plan was already used on this device fingerprint (limit ${ONE_TIME_DEVICE_FINGERPRINT_LIMIT}).`)
  }
  if (input.firstActivationInTier === false) {
    reasons.push('This referred user already earned a commission in this tier.')
  }
  if (input.exitedWithinClawback) {
    reasons.push(`The referred position exited inside the ${REFERRAL_CLAWBACK_DAYS}-day clawback window.`)
  }
  if (affiliateBlastReviewRequired(input.dailyCreditedReferrals ?? 0)) {
    reasons.push(`More than ${REFERRAL_DAILY_CREDITED_LIMIT} credited referrals in one day.`)
  }
  if (selfReferralReviewRequired(input.linkedAccounts ?? 0)) {
    reasons.push(`More than ${SELF_REFERRAL_MAX_LINKED_ACCOUNTS} linked accounts in this cluster.`)
  }
  return reasons
}

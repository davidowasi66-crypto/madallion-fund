import type { Plan } from '@/lib/investment-api'
import { TRIAL_MAX_DAYS, isTrialPlan } from '@/lib/payout-cadence'

export type ReferralRewardTier = { plan: string; amount: number }

export const REFERRAL_TRIAL_FLAT_USDT = 1
export const REFERRAL_CLAWBACK_DAYS = 7
export const SECOND_LEVEL_BPS = 100
export const SECOND_LEVEL_MIN_TIER = 'Silver'
export const SECOND_LEVEL_MIN_AMOUNT = 500
export const SELF_REFERRAL_MAX_LINKED_ACCOUNTS = 3
export const SELF_REFERRAL_ALLOWED_PER_CLUSTER = 1
export const TRIAL_DEVICE_FINGERPRINT_LIMIT = 1
export const REFERRAL_DAILY_CREDITED_LIMIT = 3
export const REFERRAL_CLUSTER_SIGNALS = ['ip', 'device_fingerprint', 'funding_wallet'] as const

const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100

/**
 * Referral rewards are in USDT and are selected by the plan the invitee funds.
 * This schedule mirrors the ledger backend and is used whenever the live plan
 * catalogue does not carry its own referral reward.
 */
export const REFERRAL_REWARDS_NGN: readonly ReferralRewardTier[] = [
  { plan: 'Trial', amount: REFERRAL_TRIAL_FLAT_USDT },
  { plan: 'Starter', amount: 10 },
  { plan: 'Bronze', amount: 20 },
  { plan: 'Silver', amount: 35 },
  { plan: 'Gold', amount: 50 },
  { plan: 'Platinum', amount: 75 },
  { plan: 'Diamond', amount: 100 },
] as const

const REWARD_METADATA_KEYS = [
  'referral_reward',
  'referral_reward_ngn',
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

/** Referral reward for a plan: live plan value first, then the configured schedule. */
export function referralRewardForPlan(plan: Partial<Plan> | null | undefined): number {
  if (!plan) return 0
  if (isTrialPlan(plan)) return REFERRAL_TRIAL_FLAT_USDT
  const direct = Number(plan.referral_reward)
  if (plan.referral_reward != null && Number.isFinite(direct) && direct >= 0) return direct
  const fromMetadata = rewardFromMetadata(plan)
  if (fromMetadata != null) return fromMetadata
  const name = String(plan.name ?? '').trim().toLowerCase()
  if (!name) return 0
  return REFERRAL_REWARDS_NGN.find((tier) => tier.plan.toLowerCase() === name)?.amount ?? 0
}

/** Reward table for the live catalogue, falling back to the configured schedule. */
export function referralRewardTiers(plans?: Array<Partial<Plan>> | null): ReferralRewardTier[] {
  const rows = (plans ?? [])
    .map((plan) => ({ plan: String(plan.name ?? '').trim(), amount: referralRewardForPlan(plan) }))
    .filter((tier) => tier.plan.length > 0)
  // Plan names that match nothing in the schedule would read as "no reward"; keep the
  // known schedule until the catalogue carries at least one positive reward.
  if (rows.some((tier) => tier.amount > 0)) return rows
  return REFERRAL_REWARDS_NGN.map((tier) => ({ ...tier }))
}

const positiveRewards = REFERRAL_REWARDS_NGN.map((tier) => tier.amount).filter((amount) => amount > 0)

export const REFERRAL_REWARD_RANGE_NGN = {
  min: positiveRewards.length ? Math.min(...positiveRewards) : 0,
  max: positiveRewards.length ? Math.max(...positiveRewards) : 0,
}

/** Positive reward band for a tier table, used by copy that cannot know the invitee's plan. */
export function referralRewardRange(tiers: ReferralRewardTier[]): { min: number; max: number } {
  const amounts = tiers.map((tier) => tier.amount).filter((amount) => amount > 0)
  return amounts.length
    ? { min: Math.min(...amounts), max: Math.max(...amounts) }
    : { ...REFERRAL_REWARD_RANGE_NGN }
}

const money = (value: number) => `${Math.round(value).toLocaleString('en-NG')} USDT`

/** "500 USDT–3,000 USDT" style label used in copy that cannot know the invitee's plan yet. */
export function referralRewardRangeLabel(
  range: { min: number; max: number } = REFERRAL_REWARD_RANGE_NGN,
): string {
  if (range.min === range.max) return money(range.max)
  return `${money(range.min)}–${money(range.max)}`
}

export const REFERRAL_POLICY_RULES = [
  'Paid on activation, once per referred user per tier. Only the first activation in a tier pays, so cycling deposit → withdraw → redeposit does not earn again.',
  `Trial pays a flat ${REFERRAL_TRIAL_FLAT_USDT} USDT.`,
  `Trial is limited to ${TRIAL_DEVICE_FINGERPRINT_LIMIT} per device fingerprint, not one per wallet.`,
  `Trial principal is locked for the full ${TRIAL_MAX_DAYS} days with no early exit.`,
  `Clawback applies if the referred position exits within ${REFERRAL_CLAWBACK_DAYS} days.`,
  `Second level pays ${SECOND_LEVEL_BPS / 100}% of the first-level reward for ${SECOND_LEVEL_MIN_TIER}+ plans. It is paid out of the first-level amount, not on top.`,
  `Linked accounts are clustered on IP, device fingerprint, and funding wallet. Self-referral is allowed once per wallet cluster and is flagged for review above ${SELF_REFERRAL_MAX_LINKED_ACCOUNTS}.`,
  `More than ${REFERRAL_DAILY_CREDITED_LIMIT} new credited referrals in a day triggers manual review.`,
  'Commission above a cap pays the cap and records the shortfall.',
  'The affiliate monthly cap pays pro-rata and carries the remainder to the next month once, then expires.',
] as const

export const REFERRAL_QUALIFICATION_RULES = [
  ...REFERRAL_POLICY_RULES,
  'Registration alone does not qualify; the referred member must activate an investment.',
  'The ledger qualifies the referral and posts the credit to the referrer wallet as “Referral payment”.',
  'Never calculate or post referral credits from browser storage.',
] as const

const TIER_ORDER = ['trial', 'starter', 'bronze', 'silver', 'gold', 'platinum', 'diamond'] as const

/** Tier rank used by second-level eligibility; unknown plans fall back to their minimum. */
export function referralTierIndex(plan: Partial<Plan> | null | undefined): number {
  const name = String(plan?.name ?? '').trim().toLowerCase()
  const byName = (TIER_ORDER as readonly string[]).indexOf(name)
  if (byName >= 0) return byName
  const minimum = Number(plan?.min_amount ?? 0)
  if (minimum >= 5_000) return (TIER_ORDER as readonly string[]).indexOf('diamond')
  if (minimum >= 2_500) return (TIER_ORDER as readonly string[]).indexOf('platinum')
  if (minimum >= 1_000) return (TIER_ORDER as readonly string[]).indexOf('gold')
  if (minimum >= SECOND_LEVEL_MIN_AMOUNT) return (TIER_ORDER as readonly string[]).indexOf('silver')
  if (minimum >= 150) return (TIER_ORDER as readonly string[]).indexOf('bronze')
  if (minimum >= 50) return (TIER_ORDER as readonly string[]).indexOf('starter')
  return 0
}

export function secondLevelEligible(plan: Partial<Plan> | null | undefined): boolean {
  return referralTierIndex(plan) >= (TIER_ORDER as readonly string[]).indexOf('silver')
}

export type ReferralRewardSplit = {
  gross: number
  firstLevelNet: number
  secondLevel: number
  secondLevelEligible: boolean
}

/** The second-level cut comes out of the first-level reward, so the two are not additive. */
export function splitReferralReward(
  firstLevelAmount: number,
  referredPlan?: Partial<Plan> | null,
): ReferralRewardSplit {
  const gross = Math.max(0, Number(firstLevelAmount) || 0)
  const eligible = secondLevelEligible(referredPlan)
  const secondLevel = eligible ? round2(gross * (SECOND_LEVEL_BPS / 10_000)) : 0
  return {
    gross,
    firstLevelNet: round2(gross - secondLevel),
    secondLevel,
    secondLevelEligible: eligible,
  }
}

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

/** Trial is one per device fingerprint, not one per wallet. */
export function trialAllowedForDevice(priorTrialsOnDevice: number): boolean {
  return Math.max(0, Number(priorTrialsOnDevice) || 0) < TRIAL_DEVICE_FINGERPRINT_LIMIT
}

/** More than three newly credited referrals in a day goes to manual review. */
export function affiliateBlastReviewRequired(dailyCreditedReferrals: number): boolean {
  return Math.max(0, Number(dailyCreditedReferrals) || 0) > REFERRAL_DAILY_CREDITED_LIMIT
}

export type ReferralAbuseCheck = {
  priorTrialsOnDevice?: number
  dailyCreditedReferrals?: number
  linkedAccounts?: number
  firstActivationInTier?: boolean
  exitedWithinClawback?: boolean
}

/** Returns the review reasons for a referral; an empty list means it passes the published controls. */
export function referralAbuseReasons(input: ReferralAbuseCheck): string[] {
  const reasons: string[] = []
  if (!trialAllowedForDevice(input.priorTrialsOnDevice ?? 0)) {
    reasons.push(`Trial already used on this device fingerprint (limit ${TRIAL_DEVICE_FINGERPRINT_LIMIT}).`)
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

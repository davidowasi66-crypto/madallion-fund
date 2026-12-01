import type { Plan } from '@/lib/investment-api'

export type ReferralRewardTier = { plan: string; amount: number }

/**
 * Referral rewards are in USDT and are selected by the plan the invitee funds.
 * This schedule mirrors the ledger backend and is used whenever the live plan
 * catalogue does not carry its own referral reward.
 */
export const REFERRAL_REWARDS_NGN: readonly ReferralRewardTier[] = [
  { plan: 'Tester', amount: 0 },
  { plan: 'Starter', amount: 500 },
  { plan: 'Bronze', amount: 1_000 },
  { plan: 'Silver', amount: 1_500 },
  { plan: 'Gold', amount: 3_000 },
  { plan: 'Platinum', amount: 3_000 },
  { plan: 'Diamond', amount: 3_000 },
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

export const REFERRAL_QUALIFICATION_RULES = [
  'Rewards are denominated in USDT and depend on the plan selected and funded by the referred member.',
  'Registration alone does not qualify; the referred member must complete an investment.',
  'The ledger qualifies the referral and posts the credit to the referrer wallet as “Referral payment”.',
  'Each referral pays once; the backend keeps an idempotent investment/referral record.',
  'Never calculate or post referral credits from browser storage.',
] as const

import type { Plan } from '@/lib/investment-api'

export type ReferralRewardTier = { plan: string; amount: number }

/**
 * Keys the ledger may use to publish a plan's referral reward. The value is read
 * from the plan record only — the app never invents an amount of its own.
 */
const REWARD_METADATA_KEYS = [
  'referral_reward',
  'referral_reward_ngn',
  'referral_reward_amount',
  'referral_commission',
] as const

export const REFERRAL_REWARD_UNSET_LABEL = 'a plan-based reward'

function metadataObject(plan: Partial<Plan>): Record<string, unknown> | null {
  const raw = plan.metadata as unknown
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw)
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null
    } catch {
      return null
    }
  }
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : null
}

/** Naira reward configured on the plan record, or null when the catalogue does not define one. */
export function referralRewardForPlan(plan: Partial<Plan> | null | undefined): number | null {
  if (!plan) return null
  if (plan.referral_reward != null) {
    const amount = Number(plan.referral_reward)
    if (Number.isFinite(amount) && amount >= 0) return amount
  }
  const metadata = metadataObject(plan)
  if (!metadata) return null
  for (const key of REWARD_METADATA_KEYS) {
    const raw = metadata[key]
    if (raw == null || raw === '') continue
    const amount = Number(raw)
    if (Number.isFinite(amount) && amount >= 0) return amount
  }
  return null
}

/** Plans that publish a reward, in catalogue order. Empty when the backend has set none. */
export function referralRewardTiers(plans?: Array<Partial<Plan>> | null): ReferralRewardTier[] {
  return (plans ?? []).flatMap((plan) => {
    const name = String(plan.name ?? '').trim()
    const amount = referralRewardForPlan(plan)
    return name && amount != null ? [{ plan: name, amount }] : []
  })
}

/** Positive reward band across a tier table, or null when no tier publishes a reward. */
export function referralRewardRange(tiers: ReferralRewardTier[]): { min: number; max: number } | null {
  const amounts = tiers.map((tier) => tier.amount).filter((amount) => amount > 0)
  return amounts.length ? { min: Math.min(...amounts), max: Math.max(...amounts) } : null
}

const ngn = (value: number) => `₦${Math.round(value).toLocaleString('en-NG')}`

/**
 * "₦500–₦3,000" for copy that cannot know the invitee's plan, or a neutral phrase
 * when the plan catalogue has not published any reward.
 */
export function referralRewardRangeLabel(range?: { min: number; max: number } | null): string {
  if (!range) return REFERRAL_REWARD_UNSET_LABEL
  if (range.min === range.max) return ngn(range.max)
  return `${ngn(range.min)}–${ngn(range.max)}`
}

export const REFERRAL_QUALIFICATION_RULES = [
  'Rewards are denominated in naira and depend on the plan selected and funded by the referred member.',
  'Registration alone does not qualify; the referred member must complete an investment.',
  'The ledger qualifies the referral and posts the credit to the referrer wallet as “Referral payment”.',
  'Each referral pays once; the backend keeps an idempotent investment/referral record.',
  'Never calculate or post referral credits from browser storage.',
] as const

// Public plan terms used when the live catalogue has not loaded yet.
// Amount bands are denominated in USDT.
import type { Plan } from './investment-api'
import { cadenceDescription, type PayoutMode } from './payout-cadence'

const plan = (input: {
  id: number
  name: string
  min: number
  max: number
  dailyRate: number
  days: number
  simpleInterest: number
  payout: string
  payoutMode: PayoutMode
  settlementIntervalDays?: number
  firstSettlementDay?: number
  settlementDayOfMonth?: number
  earlyExitAllowed?: boolean
  description: string
  referralReward: number
  featured?: boolean
}): Plan => {
  const cadence = cadenceDescription({
    id: input.id,
    name: input.name,
    duration_days: input.days,
    payout_mode: input.payoutMode,
    payout_cadence: input.payout,
    settlement_interval_days: input.settlementIntervalDays,
    first_settlement_day: input.firstSettlementDay,
    settlement_day_of_month: input.settlementDayOfMonth,
    early_exit_allowed: input.earlyExitAllowed,
    early_exit_penalty_bps: 500,
  })
  return {
    id: input.id,
    name: input.name,
    description: `${input.description} ${cadence} Approx. simple interest: ${input.simpleInterest.toFixed(2)}% over ${input.days} days. Principal returns automatically at maturity.`,
    daily_rate_bps: Math.round(input.dailyRate * 100),
    duration_days: input.days,
    min_amount: input.min,
    max_amount: input.max,
    principal_returned: true,
    payout_cadence: input.payout,
    payout_mode: input.payoutMode,
    settlement_interval_days: input.settlementIntervalDays,
    first_settlement_day: input.firstSettlementDay,
    settlement_day_of_month: input.settlementDayOfMonth,
    early_exit_allowed: input.earlyExitAllowed ?? input.payoutMode !== 'upfront',
    early_exit_penalty_bps: 500,
    referral_reward: input.referralReward,
    lock_period_days: input.days,
    currency: 'NGN',
    status: 'active',
    featured: input.featured,
  }
}

export const DEFAULT_PLANS: Plan[] = [
  plan({ id: -1, name: 'Trial', min: 10, max: 49, dailyRate: 0.4, days: 30, simpleInterest: 12, payout: 'Interest paid at deposit; principal locked until maturity', payoutMode: 'upfront', earlyExitAllowed: false, description: 'Trial access, capped at 49 USDT and 30 days.', referralReward: 1 }),
  plan({ id: -2, name: 'Starter', min: 50, max: 150, dailyRate: 0.4, days: 30, simpleInterest: 12, payout: 'Weekly settlement, first on day 7', payoutMode: 'weekly', settlementIntervalDays: 7, firstSettlementDay: 7, description: 'Build your base.', referralReward: 10 }),
  plan({ id: -3, name: 'Bronze', min: 150, max: 500, dailyRate: 0.39, days: 32, simpleInterest: 12.48, payout: 'Weekly settlement, first on day 7', payoutMode: 'weekly', settlementIntervalDays: 7, firstSettlementDay: 7, description: 'A 32-day investment term.', referralReward: 20 }),
  plan({ id: -4, name: 'Silver', min: 500, max: 1_000, dailyRate: 0.34, days: 90, simpleInterest: 30.6, payout: 'Biweekly settlement, first on day 14', payoutMode: 'biweekly', settlementIntervalDays: 14, firstSettlementDay: 14, description: 'A 90-day investment term.', referralReward: 35 }),
  plan({ id: -5, name: 'Gold', min: 1_000, max: 2_500, dailyRate: 0.31, days: 120, simpleInterest: 37.2, payout: 'Monthly settlement on the 30th; final at maturity', payoutMode: 'monthly', settlementIntervalDays: 30, settlementDayOfMonth: 30, description: 'A 120-day investment term.', referralReward: 50, featured: true }),
  plan({ id: -6, name: 'Platinum', min: 2_500, max: 5_000, dailyRate: 0.29, days: 150, simpleInterest: 43.5, payout: 'Monthly settlement on the 30th; final at maturity', payoutMode: 'monthly', settlementIntervalDays: 30, settlementDayOfMonth: 30, description: 'A 150-day investment term.', referralReward: 75 }),
  plan({ id: -7, name: 'Diamond', min: 5_000, max: 0, dailyRate: 0.3, days: 305, simpleInterest: 91.5, payout: 'Monthly settlement on the 30th; final at maturity', payoutMode: 'monthly', settlementIntervalDays: 30, settlementDayOfMonth: 30, description: 'A 305-day investment term with no upper funding cap.', referralReward: 100 }),
]

// Public plan terms used when the live catalogue has not loaded yet.
// Amount bands are expressed in USDT; the source schedule lists them in thousands.
import type { Plan } from './investment-api'

const plan = (input: {
  id: number
  name: string
  min: number
  max: number
  dailyRate: number
  days: number
  simpleInterest: number
  payout: string
  description: string
  referralReward: number
  featured?: boolean
}): Plan => ({
  id: input.id,
  name: input.name,
  description: `${input.description} Approx. simple interest: ${input.simpleInterest.toFixed(2)}% over ${input.days} days. Payout schedule: ${input.payout}. Principal is locked until maturity and returned then.`,
  daily_rate_bps: Math.round(input.dailyRate * 100),
  duration_days: input.days,
  min_amount: input.min,
  max_amount: input.max,
  principal_returned: true,
  payout_cadence: input.payout,
  referral_reward: input.referralReward,
  lock_period_days: input.days,
  currency: 'NGN',
  status: 'active',
  featured: input.featured,
})

export const DEFAULT_PLANS: Plan[] = [
  plan({ id: -1, name: 'Tester', min: 15_000, max: 50_000, dailyRate: 0.4, days: 30, simpleInterest: 12, payout: 'Interest upfront', description: 'Starter access.', referralReward: 0 }),
  plan({ id: -2, name: 'Starter', min: 51_000, max: 100_000, dailyRate: 0.4, days: 30, simpleInterest: 12, payout: 'Interest upfront', description: 'Build your base.', referralReward: 500 }),
  plan({ id: -3, name: 'Bronze', min: 101_000, max: 400_000, dailyRate: 0.39, days: 32, simpleInterest: 12.48, payout: 'Interest paid to your wallet upfront; full principal returned at maturity', description: 'A 32-day investment term. The estimated 12.48% simple interest is credited to your wallet at investment start for immediate use; the full principal remains locked and is returned at maturity.', referralReward: 1_000 }),
  plan({ id: -4, name: 'Silver', min: 401_000, max: 800_000, dailyRate: 0.34, days: 90, simpleInterest: 30.6, payout: '2 installments: days 45 and 90', description: 'A 90-day investment term.', referralReward: 1_500 }),
  plan({ id: -5, name: 'Gold', min: 801_000, max: 1_000_000, dailyRate: 0.31, days: 120, simpleInterest: 37.2, payout: '2 installments: days 60 and 120', description: 'A 120-day investment term.', referralReward: 3_000, featured: true }),
  plan({ id: -6, name: 'Platinum', min: 1_001_000, max: 5_000_000, dailyRate: 0.29, days: 150, simpleInterest: 43.5, payout: 'Days 65, 130, and 150', description: 'A 150-day investment term.', referralReward: 3_000 }),
  plan({ id: -7, name: 'Diamond', min: 5_001_000, max: 10_000_000, dailyRate: 0.3, days: 305, simpleInterest: 91.5, payout: 'Four quarterly installments: days 76, 152, 229, and 305', description: 'A 305-day investment term.', referralReward: 3_000 }),
]

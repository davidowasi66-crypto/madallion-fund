// Referral rewards are in NGN (naira), and are selected by the funded plan.
// null means the source schedule did not specify a reward; do not infer one.
export const REFERRAL_REWARDS_NGN = [
  { plan: 'Tester', amount: 0 },
  { plan: 'Starter', amount: 500 },
  { plan: 'Bronze', amount: 1_000 },
  { plan: 'Silver', amount: 1_500 },
  { plan: 'Gold', amount: 3_000 },
  { plan: 'Platinum', amount: null },
  { plan: 'Diamond', amount: null },
] as const

export const REFERRAL_QUALIFICATION_RULES = [
  'Rewards are denominated in naira and depend on the plan selected and funded by the referred member.',
  'Registration alone does not qualify; the referred member must complete an investment.',
  'Credit immediately upon qualification with no referral-credit payout floor.',
  'Post the credit to the referrer wallet and transaction history as “Referral payment”.',
  'Pay each referral once using an idempotent investment/referral record in the backend ledger.',
  'Never calculate or post referral credits from browser storage.',
] as const

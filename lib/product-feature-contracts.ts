import type { PlanSoftLimit } from '@/lib/investment-api'

export type ReferralCreditStatus = 'pending_hold' | 'available' | 'redeemed' | 'reversed'

export type ReferralCredit = {
  id: string
  referral_id: string
  amount: number
  currency: string
  status: ReferralCreditStatus
  hold_until: string
  created_at: string
  ledger_entry_id?: string
  level?: 1 | 2
  clawback_until?: string
}

export type ReferralSummary = {
  referral_code: string
  referral_url: string
  available_credit: number
  pending_credit: number
  lifetime_credit: number
  credit_cap: number
  credit_currency: string
  hold_days: number
  credits: ReferralCredit[]
  monthly_credit_cap?: number
  carry_forward_credit?: number
  second_level_credit?: number
}

export type NotificationCategory = 'investment' | 'payment' | 'referral' | 'security' | 'product'

export type Notification = {
  id: string
  category: NotificationCategory
  title: string
  body: string
  created_at: string
  read_at: string | null
  action_url?: string
}

/** Mirrors the nine boolean delivery flags returned by GET /notification-preferences. */
export type NotificationPreferences = {
  email_alerts: boolean
  sms_alerts: boolean
  push_notifications: boolean
  deposit_confirmation: boolean
  withdrawal_updates: boolean
  maturity_reminders: boolean
  daily_accrual_digest: boolean
  security_alerts: boolean
  marketing_emails: boolean
  updated_at?: string
}

export type WaitlistSettings = {
  mode: 'open' | 'invite_only'
  registration_enabled: boolean
  waitlist_enabled: boolean
  updated_at: string
}

export type PublicInvestmentShare = {
  share_id: string
  title: string
  plan_name: string
  principal: number
  net_accrued_total: number
  currency: string
  accrued_as_of: string
  expires_at?: string
}

export type CreatePublicInvestmentShareRequest = {
  investment_id: string
  expires_at?: string
}

export type WaitlistSettingsUpdate = {
  mode: WaitlistSettings['mode']
  registration_enabled: boolean
  waitlist_enabled: boolean
  expected_updated_at?: string
}

export type InvestmentFeeType =
  | 'management'
  | 'performance'
  | 'withdrawal'
  | 'early_exit'
  | 'referral_commission'

export type InvestmentLedgerAccountCategory =
  | 'investment_principal'
  | 'investment_yield'
  | 'management_fee_payable'
  | 'performance_fee_payable'
  | 'withdrawal_fee_payable'
  | 'early_exit_fee_payable'
  | 'referral_commission_payable'

/** GET /investments/{investment_id}/fees returns a settlement calculation, not a ledger list. */
export type InvestmentFeeSummary = {
  investment_id?: string
  currency: string
  principal?: number
  accrued_total?: number
  is_early_exit?: boolean
  early_exit_fee?: number
  withdrawal_fee?: number
  management_fee?: number
  rollover_fee?: number
  total_fees?: number
  net_payout?: number
}

export type InvestmentFeePolicy = {
  currency: string
  management_fee_bps?: number
  withdrawal_fee_bps?: number
  withdrawal_fee_pct?: number
  deposit_fee_bps?: number
  rollover_fee_bps?: number
  early_exit_fee_bps?: number
  early_exit_penalty_pct?: number
  min_withdrawal_fee?: number
  max_withdrawal_fee?: number
  maturity_principal_fee_bps?: number
  scheduled_settlement_fee_bps?: number
  scheduled_settlement_min_amount?: number
  first_withdrawal_fee_bps?: number
  first_withdrawal_min_amount?: number
  on_demand_withdrawal_fee_bps?: number
  on_demand_withdrawal_min_amount?: number
  effective_from?: string
}

export type FeeScheduleChannel =
  | 'maturity_principal'
  | 'scheduled_settlement'
  | 'first_withdrawal'
  | 'on_demand_withdrawal'

export type FeeScheduleEntry = {
  channel: FeeScheduleChannel
  fee_bps: number
  minimum_amount: number
}

export type FeeSchedule = Record<FeeScheduleChannel, FeeScheduleEntry>

export type ReferralPolicy = {
  one_time_flat_reward: number
  tier_rewards: Record<string, number>
  clawback_days: number
  second_level_bps: number
  second_level_min_tier: string
  self_referral_max_linked_accounts: number
  one_time_device_fingerprint_limit: number
  daily_credited_referral_limit: number
  cluster_signals: string[]
  one_time_lock_days: number
  commission_cap_behavior: 'pay_cap_record_shortfall'
  monthly_cap_behavior: 'pro_rata_carry_once_expire'
}

export type CohortAssignment = {
  investment_id: string
  cohort_id: string
  cohort_start_at: string
  accrual_start_at: string
  maturity_at: string
  source: 'server'
}

export type AutoRolloverPreference = {
  investment_id: string
  enabled: boolean
  effective_at: string
  source: 'server'
}

export type AutoRolloverPreferenceRequest = {
  enabled: boolean
  expected_updated_at?: string
}

export type MaturityResolutionRequest = {
  action: 'withdraw' | 'rollover'
  idempotency_key: string
}

export type ProductPlanLimit = PlanSoftLimit & {
  warning_threshold?: number
  enforcement: 'soft' | 'hard'
}

export type InvestmentSchedule = {
  investment_id: string
  cohort_start_at: string
  accrual_start_at: string
  maturity_at: string
  withdrawal_window_ends_at?: string
  rollover_enabled: boolean
  next_rollover_at?: string
  currency: string
}

export const PRODUCT_FEATURE_API_CONTRACT = {
  referralSummary: { method: 'GET', path: '/api:ledger-api/referral/me' },
  referralCredits: { method: 'GET', path: '/api:ledger-api/referral/credits' },
  notificationList: { method: 'GET|POST', path: '/api:ledger-api/notifications' },
  notificationPreferences: { method: 'GET|PUT', path: '/api:ledger-api/notification-preferences' },
  publicInvestmentShare: { method: 'POST', path: '/api:ledger-api/public-shares' },
  publicInvestmentShareRevoke: { method: 'DELETE', path: '/api:ledger-api/public-shares/{share_id}' },
  planLimitFields: {
    source: 'GET /api:ledger-api/plans',
    fields: ['featured', 'availability_status', 'soft_limits'] as const,
  },
  autoRolloverPreference: {
    method: 'GET|PATCH',
    path: '/api:ledger-api/investments/{investment_id}/rollover',
    fields: ['rollover_enabled', 'rollover_mode', 'growth', 'rollover_terms', 'cancel_before_days'] as const,
  },
  topUp: {
    method: 'POST',
    path: '/api:ledger-api/investments/{investment_id}/topup',
    fields: ['amount', 'source', 'idempotency_key'] as const,
  },
  lockBoost: {
    method: 'POST',
    path: '/api:ledger-api/investments/{investment_id}/lock-boost',
    fields: ['extension_days', 'idempotency_key'] as const,
  },
  rolloverOffer: {
    method: 'GET|POST',
    path: '/api:ledger-api/investments/{investment_id}/rollover/offer',
    fields: ['rollover_terms', 'cancel_before_days', 'growth'] as const,
  },
  growthMode: {
    method: 'PATCH',
    path: '/api:ledger-api/investments/{investment_id}/rollover',
    fields: ['rollover_enabled', 'rollover_mode', 'growth', 'growth_mode'] as const,
  },
  maturityResolution: { method: 'POST', path: '/api:ledger-api/investments/{investment_id}/maturity-resolution' },
  earlyExit: { method: 'POST', path: '/api:ledger-api/investments/{investment_id}/early-exit' },
  investmentTierMigration: { method: 'POST', path: '/api:ledger-api/investments/{investment_id}/migrate' },
  withdrawalCertificate: { method: 'GET|POST', path: '/api:ledger-api/withdrawals/{id}/certificate' },
  withdrawalProof: { method: 'GET|POST', path: '/api:ledger-api/withdrawal/proof' },
  feePolicy: { method: 'GET', path: '/api:ledger-api/fee-policy' },
  feeSchedule: {
    method: 'GET',
    path: '/api:ledger-api/fee-policy',
    fields: [
      'maturity_principal_fee_bps',
      'scheduled_settlement_fee_bps',
      'scheduled_settlement_min_amount',
      'first_withdrawal_fee_bps',
      'first_withdrawal_min_amount',
      'on_demand_withdrawal_fee_bps',
      'on_demand_withdrawal_min_amount',
    ] as const,
  },
  referralPolicy: { method: 'GET', path: '/api:ledger-api/referral/policy' },
  investmentFeeSummary: { method: 'GET', path: '/api:ledger-api/investments/{investment_id}/fees' },
  signupReferralAttribution: {
    source: 'POST /api:auth/signup',
    field: 'referral_code',
  },
  referralCreditHistory: { method: 'GET', path: '/api:ledger-api/referral/credits' },
  depositProof: { method: 'POST', path: '/api:ledger-api/deposit/proof' },
  approvalDecision: { method: 'POST', path: '/api:yYNRHo4K/fn_approval_decision' },
} as const

export const PRODUCT_FEATURE_BACKEND_STATUS = {
  referrals: 'live',
  notifications: 'live',
  notificationCreate: 'live',
  notificationPreferences: 'live',
  publicInvestmentShares: 'live',
  cohorts: 'not-in-current-api',
  rollover: 'live',
  rolloverOffer: 'live',
  growthMode: 'live',
  topUp: 'live',
  lockBoost: 'live',
  maturityResolution: 'live',
  earlyExit: 'live',
  feePolicy: 'live',
  feeSchedule: 'contract-defined',
  referralPolicy: 'not-in-current-api',
  referralClawback: 'contract-defined',
  referralSecondLevel: 'contract-defined',
  referralCaps: 'contract-defined',
  oneTimeDeviceLimit: 'contract-defined',
  referralVelocityReview: 'contract-defined',
  linkedAccountClustering: 'contract-defined',
  oneTimePrincipalLock: 'contract-defined',
  feePosting: 'live',
  planLimits: 'read-only-when-present-in-plan-response',
  planTierCaps: 'metadata-backed',
  referralCreditHistory: 'live',
  depositProof: 'live',
  withdrawalProof: 'live',
  approvalDecisions: 'live',
  investmentTierMigration: 'live',
  withdrawalCertificateShare: 'live',
  maturityPayoutWorkflow: 'live',
} as const

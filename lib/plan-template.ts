import { createAdminPlan, updateAdminPlan, type AdminPlan } from '@/lib/admin-plans-api'
import type { PayoutMode } from '@/lib/payout-cadence'

export type StandardPlan = {
  name: string
  daily_rate_bps: number
  duration_days: number
  min_amount: number
  max_amount: number
  payout_mode: PayoutMode
  settlement_interval_days: number
  first_settlement_day: number
  settlement_day_of_month?: number
  early_exit_allowed: boolean
  referral_reward: number
  featured: boolean
  is_trial: boolean
  one_time: boolean
  total_yield_percent: number
}

export const STANDARD_PLANS: StandardPlan[] = [
  { name: 'Trial', daily_rate_bps: 40, duration_days: 30, min_amount: 10, max_amount: 50, payout_mode: 'upfront', settlement_interval_days: 0, first_settlement_day: 0, early_exit_allowed: false, referral_reward: 0, featured: false, is_trial: true, one_time: true, total_yield_percent: 12 },
  { name: 'Starter', daily_rate_bps: 42, duration_days: 30, min_amount: 50, max_amount: 150, payout_mode: 'daily', settlement_interval_days: 1, first_settlement_day: 1, early_exit_allowed: true, referral_reward: 2, featured: false, is_trial: false, one_time: false, total_yield_percent: 12.6 },
  { name: 'Bronze', daily_rate_bps: 45, duration_days: 45, min_amount: 150, max_amount: 500, payout_mode: 'daily', settlement_interval_days: 1, first_settlement_day: 1, early_exit_allowed: true, referral_reward: 6, featured: false, is_trial: false, one_time: false, total_yield_percent: 20.25 },
  { name: 'Silver', daily_rate_bps: 50, duration_days: 60, min_amount: 500, max_amount: 1000, payout_mode: 'daily', settlement_interval_days: 1, first_settlement_day: 1, early_exit_allowed: true, referral_reward: 18, featured: false, is_trial: false, one_time: false, total_yield_percent: 30 },
  { name: 'Gold', daily_rate_bps: 55, duration_days: 90, min_amount: 1000, max_amount: 2500, payout_mode: 'monthly', settlement_interval_days: 30, first_settlement_day: 30, settlement_day_of_month: 30, early_exit_allowed: true, referral_reward: 40, featured: true, is_trial: false, one_time: false, total_yield_percent: 49.5 },
  { name: 'Platinum', daily_rate_bps: 60, duration_days: 120, min_amount: 2500, max_amount: 5000, payout_mode: 'monthly', settlement_interval_days: 30, first_settlement_day: 30, settlement_day_of_month: 30, early_exit_allowed: true, referral_reward: 90, featured: false, is_trial: false, one_time: false, total_yield_percent: 72 },
  { name: 'Diamond', daily_rate_bps: 65, duration_days: 180, min_amount: 5000, max_amount: 25000, payout_mode: 'at_maturity', settlement_interval_days: 180, first_settlement_day: 180, early_exit_allowed: true, referral_reward: 150, featured: false, is_trial: false, one_time: false, total_yield_percent: 117 },
]

function planDescription(plan: StandardPlan): string {
  const range = `${plan.min_amount.toLocaleString('en-US')} - ${plan.max_amount.toLocaleString('en-US')} USDT`
  const cadence = plan.payout_mode === 'upfront' ? 'upfront' : plan.payout_mode.replace('_', ' ')
  return `${plan.name} investment tier (${range}, ${plan.duration_days} days, ${(plan.daily_rate_bps / 100).toFixed(2)}% daily · ${cadence} · ${plan.total_yield_percent}% yield)`
}

function payloadFor(plan: StandardPlan): Omit<AdminPlan, 'id' | 'active_investments' | 'total_aum_cents'> {
  const payoutCadence = plan.payout_mode === 'at_maturity' ? 'at maturity' : plan.payout_mode
  return {
    name: plan.name,
    daily_rate_bps: plan.daily_rate_bps,
    duration_days: plan.duration_days,
    principal_returned: true,
    min_amount: plan.min_amount,
    max_amount: plan.max_amount,
    payout_mode: plan.payout_mode,
    payout_cadence: payoutCadence,
    settlement_interval_days: plan.settlement_interval_days,
    first_settlement_day: plan.first_settlement_day,
    ...(plan.settlement_day_of_month ? { settlement_day_of_month: plan.settlement_day_of_month } : {}),
    early_exit_allowed: plan.early_exit_allowed,
    referral_reward: plan.referral_reward,
    featured: plan.featured,
    is_trial: plan.is_trial,
    one_time: plan.one_time,
    description: planDescription(plan),
    metadata: {
      currency: 'USDT',
      description: planDescription(plan),
      featured: plan.featured,
      one_time: plan.one_time,
      is_trial: plan.is_trial,
      min_amount: plan.min_amount,
      max_amount: plan.max_amount,
      min_deposit_cents: Math.round(plan.min_amount * 100),
      max_deposit_cents: Math.round(plan.max_amount * 100),
      payout_mode: plan.payout_mode,
      payout_cadence: payoutCadence,
      settlement_interval_days: plan.settlement_interval_days,
      first_settlement_day: plan.first_settlement_day,
      ...(plan.settlement_day_of_month ? { settlement_day_of_month: plan.settlement_day_of_month } : {}),
      early_exit_allowed: plan.early_exit_allowed,
      referral_reward: plan.referral_reward,
      lock_period_days: plan.duration_days,
      total_yield: `${plan.total_yield_percent}%`,
      yield_display: `${plan.total_yield_percent}%`,
      yield_percent: plan.total_yield_percent,
      total_yield_percent: plan.total_yield_percent,
    },
  }
}

const normalizedName = (name: string) => name.trim().toLowerCase()

function matchesTemplate(plan: AdminPlan, template: StandardPlan): boolean {
  const current = normalizedName(plan.name)
  const target = normalizedName(template.name)
  return current === target || (target === 'trial' && current === 'trail')
}

const sameNumber = (a: unknown, b: unknown) => Math.abs(Number(a ?? 0) - Number(b ?? 0)) < 0.000001

function matchesCurrent(plan: AdminPlan, template: StandardPlan): boolean {
  return (
    normalizedName(plan.name) === normalizedName(template.name) &&
    sameNumber(plan.daily_rate_bps, template.daily_rate_bps) &&
    sameNumber(plan.duration_days, template.duration_days) &&
    sameNumber(plan.min_amount, template.min_amount) &&
    sameNumber(plan.max_amount, template.max_amount) &&
    plan.payout_mode === template.payout_mode &&
    sameNumber(plan.settlement_interval_days, template.settlement_interval_days) &&
    sameNumber(plan.first_settlement_day, template.first_settlement_day) &&
    sameNumber(plan.settlement_day_of_month, template.settlement_day_of_month) &&
    Boolean(plan.early_exit_allowed) === template.early_exit_allowed &&
    Boolean(plan.one_time) === template.one_time &&
    Boolean(plan.is_trial) === template.is_trial &&
    Boolean(plan.featured) === template.featured &&
    sameNumber(plan.referral_reward, template.referral_reward)
  )
}

export async function applyStandardPlanTemplate(plans: AdminPlan[]) {
  let created = 0
  let updated = 0
  let unchanged = 0
  for (const template of STANDARD_PLANS) {
    const existing = plans.find((plan) => matchesTemplate(plan, template))
    if (!existing) {
      await createAdminPlan(payloadFor(template))
      created += 1
    } else if (matchesCurrent(existing, template)) {
      unchanged += 1
    } else {
      const payload = payloadFor(template)
      payload.metadata = { ...(existing.metadata ?? {}), ...(payload.metadata ?? {}) }
      await updateAdminPlan(existing.id, payload)
      updated += 1
    }
  }
  return { created, updated, unchanged, total: STANDARD_PLANS.length }
}

'use client'

import { xanoAdminFunctionRequest } from '@/lib/xano-auth'
import { isTrialPlan, normalizePayoutMode, type PayoutMode } from '@/lib/payout-cadence'

export type AdminPlan = {
  id: number
  name: string
  daily_rate_bps: number
  duration_days: number
  principal_returned: boolean
  min_amount?: number
  max_amount?: number
  payout_cadence?: string
  payout_mode?: PayoutMode
  settlement_interval_days?: number
  first_settlement_day?: number
  settlement_day_of_month?: number
  early_exit_allowed?: boolean
  lock_period_days?: number
  currency?: string
  featured?: boolean
  referral_reward?: number
  lock_boost_bps?: number
  growth_bonus_bps?: number
  t3_bonus_bps?: number
  cancel_before_days?: number
  referral_fee_pct?: number
  max_referrals?: number
  min_referral_amount?: number
  one_time?: boolean
  is_trial?: boolean
  active_investments: number
  total_aum_cents: number
  description?: string
  status?: 'active' | 'paused' | 'archived' | string
  is_paused?: boolean
  metadata?: Record<string, unknown>
}

type PlansResponse = AdminPlan[] | { items?: AdminPlan[]; plans?: AdminPlan[]; data?: AdminPlan[] }

function normalizeAdminPlan(plan: AdminPlan): AdminPlan {
  const rawMetadata = typeof plan.metadata === 'string'
    ? (() => { try { return JSON.parse(plan.metadata as string) } catch { return null } })()
    : plan.metadata
  const metadata = rawMetadata && typeof rawMetadata === 'object' && !Array.isArray(rawMetadata) ? rawMetadata : {}
  const cleanMetadata = { ...metadata }
  delete cleanMetadata.referral_reward
  delete cleanMetadata.referral_reward_ngn
  delete cleanMetadata.early_exit_penalty_bps
  delete cleanMetadata.early_exit_fee_bps
  const cents = (value: unknown) => {
    const parsed = Number(value)
    return Number.isFinite(parsed) && parsed >= 0 ? parsed / 100 : undefined
  }
  const cap = (direct: unknown, metaValue: unknown, metaCents: unknown) => {
    const parsed = Number(direct ?? metaValue)
    if (Number.isFinite(parsed) && parsed >= 0) return parsed
    return cents(metaCents)
  }
  const numberField = (value: unknown): number | undefined => {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : undefined
  }
  const boolField = (value: unknown): boolean | undefined => {
    if (value === true || value === 'true' || value === 1 || value === '1') return true
    if (value === false || value === 'false' || value === 0 || value === '0') return false
    return undefined
  }
  const trial = isTrialPlan({
    id: plan.id,
    name: plan.name,
    is_trial: boolField(plan.is_trial ?? metadata.is_trial),
  })
  return {
    ...plan,
    metadata: cleanMetadata,
    min_amount: cap(plan.min_amount ?? (plan as any).minimum_amount, metadata.min_amount ?? metadata.minimum_amount, metadata.min_deposit_cents),
    max_amount: cap(plan.max_amount ?? (plan as any).maximum_amount, metadata.max_amount ?? metadata.maximum_amount, metadata.max_deposit_cents),
    featured: plan.featured ?? (metadata.featured == null ? undefined : Boolean(metadata.featured)),
    referral_reward: (() => {
      const reward = Number(plan.referral_reward ?? metadata.referral_reward)
      return Number.isFinite(reward) && reward >= 0 ? reward : undefined
    })(),
    payout_cadence: trial ? 'upfront' : (plan.payout_cadence ?? (plan as any).payout_frequency ?? (plan as any).payout_schedule ?? (typeof metadata.payout_cadence === 'string' ? metadata.payout_cadence : undefined)),
    payout_mode: trial ? 'upfront' : normalizePayoutMode(plan.payout_mode ?? (plan as any).settlement_mode ?? metadata.payout_mode ?? plan.payout_cadence ?? metadata.payout_cadence),
    settlement_interval_days: trial ? 0 : numberField(plan.settlement_interval_days ?? metadata.settlement_interval_days),
    first_settlement_day: trial ? 0 : numberField(plan.first_settlement_day ?? metadata.first_settlement_day),
    settlement_day_of_month: trial ? undefined : numberField(plan.settlement_day_of_month ?? metadata.settlement_day_of_month),
    early_exit_allowed: trial ? false : (boolField(plan.early_exit_allowed ?? metadata.early_exit_allowed) ?? true),
    lock_period_days: plan.lock_period_days ?? (plan as any).lock_days ?? (metadata.lock_period_days == null ? undefined : Number(metadata.lock_period_days)),
    lock_boost_bps: numberField(plan.lock_boost_bps ?? metadata.lock_boost_bps),
    growth_bonus_bps: numberField(plan.growth_bonus_bps ?? metadata.growth_bonus_bps),
    t3_bonus_bps: numberField(plan.t3_bonus_bps ?? metadata.t3_bonus_bps),
    cancel_before_days: numberField(plan.cancel_before_days ?? metadata.cancel_before_days),
    referral_fee_pct: numberField(plan.referral_fee_pct ?? metadata.referral_fee_pct),
    max_referrals: numberField(plan.max_referrals ?? metadata.max_referrals),
    min_referral_amount: numberField(plan.min_referral_amount ?? metadata.min_referral_amount),
    one_time: boolField(plan.one_time ?? metadata.one_time),
    is_trial: trial ? true : boolField(plan.is_trial ?? metadata.is_trial),
    currency: plan.currency ?? (typeof metadata.currency === 'string' ? metadata.currency : undefined),
  }
}

function unwrapPlans(payload: PlansResponse): AdminPlan[] {
  if (Array.isArray(payload)) return payload.map(normalizeAdminPlan)
  return (payload.items ?? payload.plans ?? payload.data ?? []).map(normalizeAdminPlan)
}

export async function getAdminPlans() {
  return unwrapPlans(await xanoAdminFunctionRequest<PlansResponse>('/fn_admin_plans'))
}

export async function createAdminPlan(payload: Omit<AdminPlan, 'id' | 'active_investments' | 'total_aum_cents'>) {
  return xanoAdminFunctionRequest<AdminPlan>('/fn_admin_plan_create', { method: 'POST', body: JSON.stringify(payload) })
}

export async function updateAdminPlan(id: number, payload: Partial<Omit<AdminPlan, 'id' | 'active_investments' | 'total_aum_cents'>> & { is_paused?: boolean; status?: string }) {
  return xanoAdminFunctionRequest<AdminPlan>(`/fn_admin_plan/${id}`, { method: 'PATCH', body: JSON.stringify(payload) })
}

export async function deleteAdminPlan(id: number) {
  return xanoAdminFunctionRequest<{ ok?: boolean }>(`/fn_admin_plan/${id}`, { method: 'DELETE' })
}

export async function pauseAdminPlan(id: number) {
  return updateAdminPlan(id, { is_paused: true, status: 'paused' })
}

export async function resumeAdminPlan(id: number) {
  return updateAdminPlan(id, { is_paused: false, status: 'active' })
}

/** POST /fn_admin_sync_plans — confirm the live catalogue without applying templates. */
export async function syncAdminPlans() {
  return xanoAdminFunctionRequest<{ success?: string; message?: string; plans?: unknown }>('/fn_admin_sync_plans', { method: 'POST' })
}

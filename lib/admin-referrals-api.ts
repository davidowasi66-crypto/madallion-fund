'use client'

import { xanoAdminFunctionRequest } from '@/lib/xano-auth'

export type AdminReferralStatus = 'pending' | 'qualified' | 'settled' | 'rejected' | string

export type AdminReferral = {
  id: number | string
  referrer_user_id?: number
  referrer_name?: string
  referrer_email?: string
  referred_user_id?: number
  referred_name?: string
  referred_email?: string
  plan_id?: number
  plan_name?: string
  investment_id?: number | null
  reward_amount?: number
  currency?: string
  status?: AdminReferralStatus
  created_at?: number | string
  qualified_at?: number | string
  settled_at?: number | string
  clawback_until?: number | string
  [key: string]: unknown
}

export type AdminReferralCreateInput = {
  referrer_user_id: number
  referred_user_id: number
  plan_id: number
  investment_id?: number
  reward_amount: number
  status?: AdminReferralStatus
  credit_wallet?: boolean
}

export type AdminReferralUpdateInput = {
  status?: AdminReferralStatus
  reward_amount?: number
}

type ReferralsResponse =
  | AdminReferral[]
  | {
      items?: AdminReferral[]
      referrals?: AdminReferral[]
      rows?: AdminReferral[]
      data?: AdminReferral[] | { items?: AdminReferral[]; referrals?: AdminReferral[]; rows?: AdminReferral[] }
    }

const asRecord = (value: unknown): Record<string, any> =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, any>) : {}

const numberField = (value: unknown): number | undefined => {
  if (value == null || value === '') return undefined
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : undefined
}

const textField = (value: unknown): string | undefined => {
  if (value == null || value === '') return undefined
  return String(value)
}

function normalizeReferral(row: AdminReferral): AdminReferral {
  const record = asRecord(row)
  const referrer = asRecord(record.referrer ?? record.referrer_user ?? record.user)
  const referred = asRecord(record.referred ?? record.referred_user ?? record.invitee)
  const plan = asRecord(record.plan)
  const investment = asRecord(record.investment)
  return {
    ...record,
    id: record.id ?? record.referral_id ?? '',
    referrer_user_id: numberField(
      record.referrer_user_id ?? record.referrer_id ?? referrer.id ?? referrer.user_id,
    ),
    referrer_name: textField(
      record.referrer_name ??
        record.referrer_display_name ??
        referrer.name ??
        referrer.full_name ??
        referrer.email,
    ),
    referrer_email: textField(record.referrer_email ?? referrer.email),
    referred_user_id: numberField(
      record.referred_user_id ?? record.referred_id ?? referred.id ?? referred.user_id,
    ),
    referred_name: textField(
      record.referred_name ??
        record.referred_display_name ??
        referred.name ??
        referred.full_name ??
        referred.email,
    ),
    referred_email: textField(record.referred_email ?? referred.email),
    plan_id: numberField(record.plan_id ?? plan.id),
    plan_name: textField(record.plan_name ?? plan.name),
    investment_id: numberField(record.investment_id ?? investment.id) ?? null,
    reward_amount: numberField(record.reward_amount ?? record.amount ?? record.reward),
    currency: textField(record.currency) ?? 'NGN',
    status: textField(record.status) ?? 'pending',
    created_at: record.created_at ?? record.inserted_at,
    qualified_at: record.qualified_at,
    settled_at: record.settled_at,
    clawback_until: record.clawback_until,
  }
}

function unwrapReferrals(payload: ReferralsResponse): AdminReferral[] {
  if (Array.isArray(payload)) return payload.map(normalizeReferral)
  const data = payload.data
  const dataRecord = asRecord(data)
  const rows = Array.isArray(data)
    ? data
    : payload.items ?? payload.referrals ?? payload.rows ?? dataRecord.items ?? dataRecord.referrals ?? dataRecord.rows ?? []
  return rows.map(normalizeReferral)
}

/** GET /api:yYNRHo4K/fn_admin_referrals */
export async function getAdminReferrals(): Promise<AdminReferral[]> {
  return unwrapReferrals(await xanoAdminFunctionRequest<ReferralsResponse>('/fn_admin_referrals'))
}

/** POST /api:yYNRHo4K/fn_admin_referral_create — reward amounts are in minor units. */
export async function createAdminReferral(input: AdminReferralCreateInput) {
  return xanoAdminFunctionRequest<{ success?: string; transaction?: unknown }>('/fn_admin_referral_create', {
    method: 'POST',
    body: JSON.stringify(input),
  })
}

/** PATCH /api:yYNRHo4K/fn_admin_referral/{id} — reward amounts are in minor units. */
export async function updateAdminReferral(id: number | string, input: AdminReferralUpdateInput) {
  return xanoAdminFunctionRequest<{ success?: string; transaction?: unknown }>(
    `/fn_admin_referral/${encodeURIComponent(String(id))}`,
    { method: 'PATCH', body: JSON.stringify(input) },
  )
}

/** DELETE /api:yYNRHo4K/fn_admin_referral/{id} */
export async function deleteAdminReferral(id: number | string) {
  return xanoAdminFunctionRequest<{ success?: string; deleted_id?: string }>(
    `/fn_admin_referral/${encodeURIComponent(String(id))}`,
    { method: 'DELETE' },
  )
}

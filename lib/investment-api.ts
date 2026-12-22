import { xanoAdminFunctionRequest, xanoPaymentRequest, xanoRequest } from '@/lib/xano-auth'
import { isPendingRoute } from '@/lib/pending-route'
import { fromMinorUnits, normalizeLedgerAccount, normalizeLedgerTransaction } from '@/lib/xano-client'
import { getPublicPlans } from '@/lib/api'
import { normalizePayoutMode, type PayoutMode } from '@/lib/payout-cadence'
import type { CryptoNetwork, PayoutDestinationInput, Stablecoin } from '@/lib/stablecoins'

export type PlanSoftLimit = {
  key: string
  label: string
  limit: number
  used?: number
  unit?: string
}

export type Plan = {
  id?: number
  name: string
  description?: string
  daily_rate_bps?: number
  daily_percent?: number
  roi_percent?: number
  /** USDT reward paid to the referrer when an invitee funds this plan. */
  referral_reward?: number
  lock_boost_bps?: number
  growth_bonus_bps?: number
  t3_bonus_bps?: number
  cancel_before_days?: number
  referral_fee_pct?: number
  max_referrals?: number
  min_referral_amount?: number
  one_time?: boolean
  duration_days: number
  min_amount?: number
  max_amount?: number
  principal_returned?: boolean
  status?: 'active' | 'paused' | 'archived' | string
  is_paused?: boolean
  featured?: boolean
  sold_out?: boolean
  availability_status?: 'available' | 'sold_out' | 'paused' | string
  soft_limits?: PlanSoftLimit[]
  plan_url?: string
  url?: string
  currency?: string
  active_investments?: number
  total_aum?: number
  total_aum_cents?: number
  payout_cadence?: 'daily' | 'at_maturity' | string
  payout_mode?: PayoutMode
  settlement_interval_days?: number
  first_settlement_day?: number
  settlement_day_of_month?: number
  early_exit_allowed?: boolean
  lock_period_days?: number
  capacity?: number
  capacity_used?: number
  capacity_percent?: number
  metadata?: Record<string, unknown>
}

export type Investment = {
  id?: number | string
  plan?: Plan
  plan_id?: number
  plan_name?: string
  principal: number
  accrued_total?: number
  settled_interest_total?: number
  net_accrued_total?: number
  earned_today?: number
  earned_today_as_of?: number | string
  accrued_as_of?: number | string
  daily_rate_bps?: number
  status?: string
  currency?: string
  created_at?: number | string
  started_at?: number | string
  scheduled_start_at?: number | string
  cohort_start_at?: number | string
  start_date?: number | string
  ends_at?: number | string
  end_date?: number | string
  maturity_at?: number | string
  maturity_date?: number | string
  matures_at?: number | string
  withdrawal_window_ends_at?: number | string
  rollover_enabled?: boolean
  rollover_mode?: 'both' | 'principal_only' | 'growth'
  auto_compound_enabled?: boolean
  auto_compound?: boolean
  next_rollover_at?: number | string
  next_payout_at?: number | string
  next_payout_date?: number | string
  fee_total?: number
  fee_breakdown?: Array<{ type: string; amount: number; currency?: string }>
  progress?: number
  metadata?: Record<string, unknown>
}

export const PLANS_KEY = 'madallion-plans'
export type PlanCatalogue = { plans: Plan[]; source: 'live' | 'unavailable' }

const list = (value: any, keys: string[] = []): any[] => {
  if (Array.isArray(value)) return value
  if (!value || typeof value !== 'object') return []
  for (const key of keys) {
    const candidate = key.split('.').reduce((acc: any, part) => acc?.[part], value)
    if (Array.isArray(candidate)) return candidate
  }
  for (const key of ['items', 'data', 'plans', 'rows', 'users', 'transactions', 'investments', 'leaders']) {
    if (Array.isArray(value[key])) return value[key]
  }
  if (value.items && Array.isArray(value.items.items)) return value.items.items
  if (value.inv_page && Array.isArray(value.inv_page.items)) return value.inv_page.items
  if (typeof value.items === 'string') {
    try {
      const parsed = JSON.parse(value.items)
      if (Array.isArray(parsed)) return parsed
    } catch {}
  }
  return []
}

export const unwrapList = list

export const planDailyRate = (plan: Partial<Plan> | undefined | null): number => {
  if (!plan) return 0
  const bps = Number(plan.daily_rate_bps ?? 0)
  if (bps > 0) return bps / 100
  const roi = Number(plan.roi_percent ?? 0)
  return Number.isFinite(roi) ? roi : 0
}

export const planIsPaused = (plan: Partial<Plan> | undefined | null): boolean => {
  if (!plan) return false
  if (plan.is_paused === true) return true
  const status = String(plan.status ?? '').toLowerCase()
  return status === 'paused' || status === 'archived'
}

export const normalizePlan = (row: any): Plan | null => {
  if (!row || typeof row !== 'object') return null
  const name = String(row.name ?? '').trim()
  const duration = Number(row.duration_days ?? 0)
  if (!name || duration <= 0) return null
  const rawMetadata = typeof row.metadata === 'string'
    ? (() => { try { return JSON.parse(row.metadata) } catch { return null } })()
    : row.metadata
  const metadata = rawMetadata && typeof rawMetadata === 'object' && !Array.isArray(rawMetadata) ? rawMetadata : {}
  const cleanMetadata = { ...metadata }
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
  const reward = Number(row.referral_reward ?? metadata.referral_reward)
  const currency = row.currency ?? metadata.currency
  const description = row.description ?? metadata.description
  const numberField = (value: unknown): number | undefined => {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : undefined
  }
  const boolField = (value: unknown): boolean | undefined => {
    if (value === true || value === 'true' || value === 1 || value === '1') return true
    if (value === false || value === 'false' || value === 0 || value === '0') return false
    return undefined
  }
  return {
    id: typeof row.id === 'number' ? row.id : undefined,
    name,
    description: description == null || description === '' ? undefined : String(description),
    daily_rate_bps: row.daily_rate_bps == null ? undefined : Number(row.daily_rate_bps),
    daily_percent: row.daily_percent == null ? undefined : Number(row.daily_percent),
    referral_reward: Number.isFinite(reward) && reward >= 0 ? reward : undefined,
    lock_boost_bps: numberField(row.lock_boost_bps ?? metadata.lock_boost_bps),
    growth_bonus_bps: numberField(row.growth_bonus_bps ?? metadata.growth_bonus_bps),
    t3_bonus_bps: numberField(row.t3_bonus_bps ?? metadata.t3_bonus_bps),
    cancel_before_days: numberField(row.cancel_before_days ?? metadata.cancel_before_days),
    referral_fee_pct: numberField(row.referral_fee_pct ?? metadata.referral_fee_pct),
    max_referrals: numberField(row.max_referrals ?? metadata.max_referrals),
    min_referral_amount: numberField(row.min_referral_amount ?? metadata.min_referral_amount),
    one_time: boolField(row.one_time ?? metadata.one_time),
    roi_percent: row.roi_percent == null ? undefined : Number(row.roi_percent),
    duration_days: duration,
    min_amount: cap(row.min_amount ?? row.minimum_amount, metadata.min_amount ?? metadata.minimum_amount, metadata.min_deposit_cents),
    max_amount: cap(row.max_amount ?? row.maximum_amount, metadata.max_amount ?? metadata.maximum_amount, metadata.max_deposit_cents),
    principal_returned: row.principal_returned == null ? undefined : Boolean(row.principal_returned),
    status: row.status == null ? undefined : String(row.status),
    is_paused: row.is_paused == null ? undefined : Boolean(row.is_paused),
    featured: (row.featured ?? metadata.featured) == null ? undefined : Boolean(row.featured ?? metadata.featured),
    sold_out: row.sold_out == null && row.is_sold_out == null ? undefined : Boolean(row.sold_out ?? row.is_sold_out),
    availability_status: row.availability_status == null && row.availability == null ? undefined : String(row.availability_status ?? row.availability),
    soft_limits: Array.isArray(row.soft_limits ?? row.limits)
      ? (row.soft_limits ?? row.limits).flatMap((limit: any, index: number) => {
          const name = String(limit?.label ?? limit?.name ?? '').trim()
          const value = Number(limit?.limit ?? limit?.max ?? limit?.included)
          if (!name || !Number.isFinite(value) || value < 0) return []
          return [{ key: String(limit.key ?? limit.id ?? `${name}-${index}`), label: name, limit: value, used: Number.isFinite(Number(limit.used)) ? Number(limit.used) : undefined, unit: limit.unit == null ? undefined : String(limit.unit) }]
        })
      : undefined,
    plan_url: row.plan_url ?? row.url ?? undefined,
    url: row.url ?? row.plan_url ?? undefined,
    currency: currency == null || currency === '' ? undefined : String(currency),
    active_investments: row.active_investments == null ? undefined : Number(row.active_investments),
    total_aum: row.total_aum == null ? undefined : Number(row.total_aum),
    total_aum_cents: row.total_aum_cents == null ? undefined : Number(row.total_aum_cents),
    payout_cadence: row.payout_cadence ?? row.payout_frequency ?? row.payout_schedule ?? metadata.payout_cadence ?? undefined,
    payout_mode: normalizePayoutMode(row.payout_mode ?? row.settlement_mode ?? metadata.payout_mode ?? row.payout_cadence ?? metadata.payout_cadence),
    settlement_interval_days: numberField(row.settlement_interval_days ?? metadata.settlement_interval_days),
    first_settlement_day: numberField(row.first_settlement_day ?? metadata.first_settlement_day),
    settlement_day_of_month: numberField(row.settlement_day_of_month ?? metadata.settlement_day_of_month),
    early_exit_allowed: boolField(row.early_exit_allowed ?? metadata.early_exit_allowed) ?? true,
    lock_period_days: numberField(row.lock_period_days ?? row.lock_days ?? metadata.lock_period_days),
    capacity: row.capacity == null && row.capacity_amount == null ? undefined : Number(row.capacity ?? row.capacity_amount),
    capacity_used: row.capacity_used == null && row.total_aum == null ? undefined : Number(row.capacity_used ?? row.total_aum),
    capacity_percent: row.capacity_percent == null ? undefined : Number(row.capacity_percent),
    metadata: cleanMetadata,
  }
}

const rateLimitOrAuth = (cause: unknown) =>
  /(?:^|\D)(401|403|429)(?:\D|$)|rate limit|too many requests/i.test(
    cause instanceof Error ? cause.message : String(cause ?? ''),
  )

export const getPlans = async (): Promise<PlanCatalogue> => {
  if (typeof window !== 'undefined') {
    let bffAnswered = false
    try {
      const payload: any = await getPublicPlans()
      bffAnswered = true
      const plans = list(payload, ['plans', 'items', 'data'])
        .map(normalizePlan)
        .filter((plan): plan is Plan => plan !== null)
      if (plans.length && payload?.source === 'live') return { plans, source: 'live' }
      if (payload?.source === 'unavailable') throw new Error('503: plan catalogue unavailable')
    } catch (cause) {
      if (bffAnswered) throw cause
    }
    // The BFF already tried the public URL and the service token. Only try the
    // direct endpoint when the BFF itself failed, never when it reported that
    // the ledger is unavailable.
    if (!bffAnswered) {
      try {
        const plans = list(await xanoRequest('/api:ledger-api/public/plans', { method: 'GET' }), ['plans', 'items', 'data'])
          .map(normalizePlan)
          .filter((plan): plan is Plan => plan !== null)
        if (plans.length) return { plans, source: 'live' }
      } catch (cause) {
        if (rateLimitOrAuth(cause)) throw cause
      }
    }
  }
  return { plans: [], source: 'unavailable' }
}

export const createPlan = (payload: Partial<Plan>) =>
  xanoAdminFunctionRequest('/fn_admin_plan_create', { method: 'POST', body: JSON.stringify(payload) })

export const updatePlan = (id: number, payload: Partial<Plan>) =>
  xanoAdminFunctionRequest(`/fn_admin_plan/${id}`, { method: 'PATCH', body: JSON.stringify(payload) })

export const pausePlan = (id: number) => updatePlan(id, { is_paused: true, status: 'paused' })
export const resumePlan = (id: number) => updatePlan(id, { is_paused: false, status: 'active' })
export const deletePlan = (id: number) =>
  xanoAdminFunctionRequest(`/fn_admin_plan/${id}`, { method: 'DELETE' })

/** Member investments — include every lifecycle state so the UI can filter it. */
export const normalizeInvestment = (row: any): Investment => {
  const accrued_total = row.accrued_total == null ? undefined : fromMinorUnits(row.accrued_total)
  const settled_interest_total =
    row.settled_interest_total != null
      ? fromMinorUnits(row.settled_interest_total)
      : row.metadata?.settled_interest_total != null
        ? fromMinorUnits(row.metadata.settled_interest_total)
        : undefined
  const net_accrued_total =
    row.net_accrued_total != null
      ? fromMinorUnits(row.net_accrued_total)
      : accrued_total != null
        ? Math.max(0, accrued_total - (settled_interest_total ?? 0))
        : undefined
  return {
    ...row,
    principal: fromMinorUnits(row.principal ?? 0),
    accrued_total,
    settled_interest_total,
    net_accrued_total,
    earned_today: row.earned_today == null ? undefined : fromMinorUnits(row.earned_today),
  }
}

export const getMyInvestments = async (): Promise<Investment[]> => {
  const paths = [
    '/api:ledger-api/investments?status=all&page=1&per_page=100',
    '/api:ledger-api/investments?per_page=100',
    '/api:ledger-api/investments',
  ]
  let lastError: unknown
  for (const path of paths) {
    try {
      const payload = await xanoRequest(path, { method: 'GET' }, { auth: true })
      return list(payload, [
        'investments',
        'items',
        'data.investments',
        'data.items',
        'data.rows',
        'rows',
        'inv_page.items',
      ]).map(normalizeInvestment)
    } catch (cause) {
      lastError = cause
      const message = cause instanceof Error ? cause.message : String(cause)
      if (/(?:^|\D)(401|403|429)(?:\D|$)/.test(message)) break
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Unable to load investments')
}

export const createInvestment = async (payload: {
  plan_id: number
  principal: number
  currency?: string
  rollover_enabled?: boolean
  rollover_mode?: 'both' | 'principal_only' | 'growth'
  growth?: boolean
  rollover_terms?: 'one_term' | 'continuous' | string
  cancel_before_days?: number
  metadata?: Record<string, unknown>
  idempotency_key?: string
}) => {
  const idempotency_key =
    payload.idempotency_key ??
    (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.randomUUID === 'function'
      ? globalThis.crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`)
  try {
    return await xanoRequest('/api:ledger-api/investments', { method: 'POST', body: JSON.stringify({ ...payload, idempotency_key }) }, { auth: true })
  } catch (cause) {
    if (isPendingRoute(cause)) return null
    throw cause
  }
}

export const getMyWallet = async (): Promise<Record<string, any>[]> =>
  (list(await xanoRequest('/api:ledger-api/accounts', {}, { auth: true }), ['accounts', 'items', 'data']) as Record<string, any>[]).map(normalizeLedgerAccount)
export const getMyCashflow = async (): Promise<Record<string, any>[]> =>
  (list(await xanoRequest('/api:ledger-api/transactions', {}, { auth: true }), ['transactions', 'items', 'data']) as Record<string, any>[]).map(normalizeLedgerTransaction)
export const initializeDeposit = (payload: { amount: number; currency?: Stablecoin; network?: CryptoNetwork; idempotency_key?: string }) => xanoPaymentRequest('/deposit/initialize', { method: 'POST', body: JSON.stringify(payload) }, true)
export type WithdrawalRequest = {
  amount: number
  currency?: Stablecoin
  network?: CryptoNetwork
  account_id?: number
  withdrawal_type?: 'first' | 'on_demand'
  is_first_withdrawal?: boolean
  idempotency_key?: string
}
export const requestWithdrawal = (payload: WithdrawalRequest) => xanoPaymentRequest('/withdrawal/request', { method: 'POST', body: JSON.stringify(payload) }, true)
export type { PayoutDestinationInput }
const payoutFallback = (cause: unknown) => {
  const message = cause instanceof Error ? cause.message : String(cause ?? '')
  return /(?:^|\D)(404|502)(?:\D|$)|not found|not configured/i.test(message)
}

export const getPayoutDestination = async () => {
  try {
    return await xanoPaymentRequest<Record<string, any>>('/payout-destination', { method: 'GET' }, true)
  } catch (cause) {
    if (!payoutFallback(cause)) throw cause
    return xanoRequest<Record<string, any>>('/api:ledger-api/payout-destination', { method: 'GET' }, { auth: true })
  }
}

export const allowlistPayoutDestination = () =>
  xanoPaymentRequest('/payout-destination/allowlist', { method: 'POST', body: JSON.stringify({}) }, true)

export const savePayoutDestination = async (payload: PayoutDestinationInput) => {
  try {
    return await xanoPaymentRequest<Record<string, any>>('/payout-destination', { method: 'PUT', body: JSON.stringify(payload) }, true)
  } catch (cause) {
    if (!payoutFallback(cause)) throw cause
    return xanoRequest<Record<string, any>>('/api:ledger-api/payout-destination', { method: 'PUT', body: JSON.stringify(payload) }, { auth: true })
  }
}

export const getReferralLeaderboard = async (): Promise<{ rows: Record<string, any>[]; available: boolean }> => {
  for (const path of ['/api:yYNRHo4K/fn_referral_leaderboard', '/api:ledger-api/fn_referral_leaderboard']) {
    try {
      const rows = list(await xanoRequest(path, { method: 'GET' }, { auth: true }), ['leaders', 'items', 'data', 'rows'])
      if (rows.length) return { rows, available: true }
    } catch {}
  }
  return { rows: [], available: false }
}

// Confirmed Swagger member routes — see lib/member-routes.ts
export {
  getReferralCredits,
  getReferralMe,
  getInvestmentCertificate,
  memberSafeError,
  type ReferralCredits,
  type ReferralMe,
  type InvestmentCertificatePayload,
} from '@/lib/member-routes'

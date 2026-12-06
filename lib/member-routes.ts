import { apiRequest } from '@/lib/api'
import { localReferralCreditSummary, markLocalReferralCreditsSynced } from '@/lib/referral-local'

/** GET /api:ledger-api/referral/credits */
export type ReferralCredits = {
  available: number
  pending_hold: number
  lifetime: number
  cap: number
  currency: string
  qualified?: number | boolean | string
  referrals?: number
  monthly_cap?: number
  carry_forward?: number
  second_level?: number
}

/** GET /api:ledger-api/referral/me */
export type ReferralMe = {
  referral_code?: string
  invite_url?: string
  qualified?: number | boolean | string
  available?: number
  pending_hold?: number
  lifetime?: number
  cap?: number
  credits?: number
  referrals?: number
  monthly_cap?: number
  carry_forward?: number
  second_level?: number
}

/** GET /api:ledger-api/investments/{investment_id}/certificate */
export type InvestmentCertificatePayload = {
  certificate_id?: string | number
  investment_id?: string | number
  user_name?: string
  member_name?: string
  investor_name?: string
  plan_name?: string
  principal?: number | string
  display_principal?: string
  daily_rate_bps?: number | string
  duration_days?: number | string
  expected_return?: number | string
  expected_return_amount?: number | string
  expected_return_display?: string
  currency?: string
  issued_at?: number | string
  maturity_at?: number | string
  share_url?: string
  signed_share_url?: string
  is_verified?: boolean | string
  cta?: string
  og_metadata?: Record<string, unknown> | string
  [key: string]: unknown
}

function numField(value: unknown, fallback = 0): number {
  const n = Number(value)
  return Number.isFinite(n) ? n : fallback
}

function unwrapObject(response: unknown): Record<string, any> {
  if (!response || typeof response !== 'object') return {}
  const r = response as Record<string, any>
  return (r.data && typeof r.data === 'object' && !Array.isArray(r.data) ? r.data : r) as Record<string, any>
}

/** Xano returns "409: message"; the status prefix is noise in the member UI. */
export function backendMessage(cause: unknown): string {
  return (cause instanceof Error ? cause.message : String(cause ?? ''))
    .replace(/^\s*\d{3}\s*:\s*/, '')
    .trim()
}

/** Xano enforces one active position per plan tier; this detects its rejection. */
export function isActiveTierConflict(cause: unknown): boolean {
  return /already have an active (position|investment|deposit)|active position in (that|this) tier/i.test(backendMessage(cause))
}

/** Member-facing friendly error — never surface backend/provider names or raw stack. */
export function memberSafeError(cause: unknown, fallback = 'Something went wrong. Please try again.'): string {
  const raw = backendMessage(cause)
  if (!raw) return fallback
  if (/(?:^|\D)401(?:\D|$)|unauthenticated|not authenticated|invalid token|token expired/i.test(raw)) {
    return 'Your session expired. Please sign in again.'
  }
  if (/(?:^|\D)403(?:\D|$)|forbidden|access denied/i.test(raw)) {
    return 'You do not have permission for this action.'
  }
  if (/(?:^|\D)404(?:\D|$)|not found/i.test(raw)) {
    return 'That record was not found.'
  }
  if (/(?:^|\D)429(?:\D|$)|rate limit|too many/i.test(raw)) {
    return 'Too many requests. Please wait a moment and try again.'
  }
  if (/xano|sample|stack|traceback|exception|sqlstate|postgres|unable to locate var/i.test(raw)) {
    return fallback
  }
  const cleaned = raw.replace(/\s+/g, ' ').trim()
  return cleaned.length > 140 ? fallback : cleaned
}

function creditsFromReferralMe(me: ReferralMe | null): ReferralCredits | null {
  if (!me) return null
  const available = me.available ?? me.credits
  const hasCreditData =
    available != null ||
    me.pending_hold != null ||
    me.lifetime != null ||
    me.cap != null ||
    me.referrals != null ||
    me.qualified != null
  if (!hasCreditData) return null
  return {
    available: numField(available),
    pending_hold: numField(me.pending_hold),
    lifetime: numField(me.lifetime),
    cap: numField(me.cap),
    currency: 'NGN',
    qualified: me.qualified,
    referrals: me.referrals,
    monthly_cap: me.monthly_cap != null ? numField(me.monthly_cap) : undefined,
    carry_forward: me.carry_forward != null ? numField(me.carry_forward) : undefined,
    second_level: me.second_level != null ? numField(me.second_level) : undefined,
  }
}

function creditsFromLocal(): ReferralCredits | null {
  const local = localReferralCreditSummary()
  if (local.available <= 0) return null
  return {
    available: local.available,
    pending_hold: 0,
    lifetime: local.available,
    cap: 0,
    currency: 'NGN',
    qualified: local.count,
    referrals: local.count,
  }
}

export async function getReferralCredits(): Promise<ReferralCredits | null> {
  try {
    const body = unwrapObject(await apiRequest('/referral/credits', { method: 'GET' }))
    // The route answered (no 404): no credit record yet means zero earned.
    if (!body || (body.available == null && body.lifetime == null && body.cap == null)) {
      return creditsFromLocal() ?? { available: 0, pending_hold: 0, lifetime: 0, cap: 0, currency: 'NGN' }
    }
    const credit: ReferralCredits = {
      available: numField(body.available),
      pending_hold: numField(body.pending_hold ?? body.pendingHold),
      lifetime: numField(body.lifetime),
      cap: numField(body.cap),
      currency: String(body.currency ?? 'NGN'),
      qualified: body.qualified,
      referrals: body.referrals != null ? numField(body.referrals) : undefined,
      monthly_cap: body.monthly_cap != null ? numField(body.monthly_cap) : undefined,
      carry_forward: body.carry_forward != null ? numField(body.carry_forward) : undefined,
      second_level: body.second_level != null ? numField(body.second_level) : undefined,
    }
    if (credit.available > 0) {
      markLocalReferralCreditsSynced('xano-referral-credits')
      return credit
    }
    return creditsFromLocal() ?? credit
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : String(cause)
    // A missing credit record is not an error for a new member; show zero rather than "unavailable".
    if (/(?:^|\D)404(?:\D|$)|not found/i.test(message)) {
      return creditsFromLocal() ?? { available: 0, pending_hold: 0, lifetime: 0, cap: 0, currency: 'NGN', qualified: 0, referrals: 0 }
    }
    const local = creditsFromLocal()
    if (local) return local
    const fallback = creditsFromReferralMe(await getReferralMe().catch(() => null))
    if (fallback) return fallback
    throw cause
  }
}

/** POST /api:ledger-api/referral/qualify — qualifies an invitee and credits the referrer server-side. */
export type ReferralQualification = {
  qualified?: boolean | number | string
  reward?: number | string
  amount?: number | string
  currency?: string
  [key: string]: unknown
}

export async function qualifyReferral(input: { plan_id: number; amount_invested?: number; referral_code?: string }): Promise<ReferralQualification> {
  return unwrapObject(await apiRequest('/referral/qualify', { method: 'POST', body: JSON.stringify(input) })) as ReferralQualification
}

export async function getReferralMe(): Promise<ReferralMe | null> {
  try {
    const body = unwrapObject(await apiRequest('/referral/me', { method: 'GET' }))
    if (!body || typeof body !== 'object') return null
    return {
      referral_code: body.referral_code != null ? String(body.referral_code) : undefined,
      invite_url: body.invite_url != null ? String(body.invite_url) : undefined,
      qualified: body.qualified,
      available: body.available != null ? numField(body.available) : undefined,
      pending_hold: body.pending_hold != null ? numField(body.pending_hold) : undefined,
      lifetime: body.lifetime != null ? numField(body.lifetime) : undefined,
      cap: body.cap != null ? numField(body.cap) : undefined,
      credits: body.credits != null ? numField(body.credits) : undefined,
      referrals:
        body.referrals != null || body.referrals_count != null
          ? numField(body.referrals ?? body.referrals_count)
          : undefined,
      monthly_cap: body.monthly_cap != null ? numField(body.monthly_cap) : undefined,
      carry_forward: body.carry_forward != null ? numField(body.carry_forward) : undefined,
      second_level: body.second_level != null ? numField(body.second_level) : undefined,
    }
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : String(cause)
    if (/(?:^|\D)404(?:\D|$)|not found/i.test(message)) return null
    throw cause
  }
}

export async function getInvestmentCertificate(
  investmentId: string | number,
): Promise<InvestmentCertificatePayload | null> {
  const id = encodeURIComponent(String(investmentId))
  try {
    const body = unwrapObject(
      await apiRequest(`/investments/${id}/certificate`, { method: 'GET' }),
    )
    if (!body || (body.share_url == null && body.signed_share_url == null && body.certificate_id == null)) {
      return null
    }
    return body as InvestmentCertificatePayload
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : String(cause)
    if (/(?:^|\D)404(?:\D|$)|not found/i.test(message)) return null
    throw cause
  }
}

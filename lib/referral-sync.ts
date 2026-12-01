export const REFERRAL_SWR_KEYS = [
  'referral-credits',
  'referral-info',
  'referral-downline',
  'referral-leaderboard',
  'referral-credit-summary',
] as const

export function isReferralSwrKey(key: unknown): boolean {
  const value = Array.isArray(key) ? key[0] : key
  return typeof value === 'string' && REFERRAL_SWR_KEYS.some((prefix) => value.startsWith(prefix))
}

export type ReferralPayout = {
  qualified?: boolean | number | string
  reward?: number | string
  amount?: number | string
  currency?: string
  [key: string]: unknown
}

/**
 * POST /api:ledger-api/investments qualifies the invitee on the server and returns
 * `referral_payout` when a reward was credited. Older responses omit the field.
 */
export function referralPayoutFrom(result: unknown): ReferralPayout | null {
  if (!result || typeof result !== 'object') return null
  const payload = result as Record<string, unknown>
  const body =
    payload.data && typeof payload.data === 'object' && !Array.isArray(payload.data)
      ? (payload.data as Record<string, unknown>)
      : payload
  const raw = body.referral_payout
  if (raw === true) return {}
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  return raw as ReferralPayout
}

import { getXanoSession } from '@/lib/xano-auth'

const DOWNLINE_KEY = 'madallion_referral_downline_v1'
const OWN_CODE_KEY = 'madallion_referral_own_code_v1'
const INVITEE_KEY = 'madallion_referral_invitee_v1'

export type LocalDownlineEntry = {
  id: string
  referrer_code: string
  name: string
  joined_at: number
  status: 'pending' | 'qualified'
}

function readArray<T>(key: string): T[] {
  if (typeof window === 'undefined') return []
  try {
    const parsed = JSON.parse(window.localStorage.getItem(key) ?? '[]')
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function writeArray<T>(key: string, rows: T[]) {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(key, JSON.stringify(rows.slice(-200)))
  } catch {
    // Browser storage is only a local downline display, never the wallet ledger.
  }
}

function readObject<T>(key: string): T | null {
  if (typeof window === 'undefined') return null
  try {
    const parsed = JSON.parse(window.localStorage.getItem(key) ?? 'null')
    return parsed && typeof parsed === 'object' ? (parsed as T) : null
  } catch {
    return null
  }
}

function writeObject(key: string, value: unknown) {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // Ignore blocked browser storage.
  }
}

function memberKey(userId?: string | null, email?: string | null) {
  return String(userId || email || '').trim().toLowerCase() || 'browser'
}

function displayName(value: string) {
  const parts = value.trim().split(/\s+/).filter(Boolean)
  if (parts.length < 2) return parts[0] || 'Referred member'
  return `${parts[0]} ${parts[parts.length - 1].slice(0, 1).toUpperCase()}.`
}

/** Captures an invitee-visible signup locally for display only. */
export function recordLocalReferralSignup(input: {
  referralCode?: string | null
  name: string
  userId?: string | null
  email?: string | null
}) {
  const code = input.referralCode?.trim()
  if (!code) return
  const id = `${code.toLowerCase()}|${memberKey(input.userId, input.email)}`
  const rows = readArray<LocalDownlineEntry>(DOWNLINE_KEY)
  if (rows.some((row) => row.id === id)) return
  rows.push({ id, referrer_code: code, name: displayName(input.name), joined_at: Date.now(), status: 'pending' })
  writeArray(DOWNLINE_KEY, rows)
  if (input.userId) {
    writeObject(INVITEE_KEY, { referrer_code: code, entry_id: id, user_id: String(input.userId), joined_at: Date.now() })
  }
}

export function rememberOwnReferralCode(referralCode?: string | null) {
  if (typeof window === 'undefined') return
  const code = referralCode?.trim()
  if (!code) return
  try {
    window.localStorage.setItem(OWN_CODE_KEY, code)
  } catch {
    // Ignore blocked storage.
  }
}

export function ownReferralCode(): string | undefined {
  if (typeof window === 'undefined') return undefined
  try {
    return window.localStorage.getItem(OWN_CODE_KEY)?.trim() || undefined
  } catch {
    return undefined
  }
}

export function localDownlineFor(referralCode?: string | null): LocalDownlineEntry[] {
  const code = referralCode?.trim().toLowerCase()
  if (!code) return []
  return readArray<LocalDownlineEntry>(DOWNLINE_KEY).filter((row) => row.referrer_code.toLowerCase() === code)
}

/**
 * Legacy compatibility only: browser state may update a local display after an
 * investment request succeeds, but it must never calculate or post a reward.
 * Qualification and the idempotent wallet credit belong to the backend ledger.
 */
export function markCurrentInvestorReferralQualified(): null {
  const invitee = readObject<{ entry_id: string; user_id: string }>(INVITEE_KEY)
  const session = getXanoSession()
  if (!invitee?.entry_id || !session?.authenticated || !session.user_id || String(session.user_id) !== String(invitee.user_id)) return null
  writeArray(
    DOWNLINE_KEY,
    readArray<LocalDownlineEntry>(DOWNLINE_KEY).map((row) =>
      row.id === invitee.entry_id ? { ...row, status: 'qualified' as const } : row,
    ),
  )
  try {
    window.localStorage.removeItem(INVITEE_KEY)
  } catch {
    // Ignore blocked storage.
  }
  return null
}

/** Browser-local referral receipts are deliberately not wallet credits. */
export function localReferralCreditSummary() {
  return { available: 0, count: 0, latest: null }
}

/** Legacy no-op: referral credits are exclusively owned by the backend ledger. */
export function markLocalReferralCreditsSynced(_xanoReference?: string) {}

/** Legacy no-op: referral credits are exclusively owned by the backend ledger. */
export function markLocalReferralCreditSynced(_idempotencyKey: string, _xanoReference?: string) {}

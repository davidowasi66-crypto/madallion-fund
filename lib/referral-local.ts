import { getXanoSession } from '@/lib/xano-auth'
import { REFERRAL_REWARD_NGN } from '@/lib/program-limits'

const DOWNLINE_KEY = 'madallion_referral_downline_v1'
const CREDIT_KEY = 'madallion_referral_credit_receipts_v1'
const OWN_CODE_KEY = 'madallion_referral_own_code_v1'
const INVITEE_KEY = 'madallion_referral_invitee_v1'

export type LocalDownlineEntry = {
  id: string
  referrer_code: string
  name: string
  joined_at: number
  status: 'pending' | 'qualified'
}

export type LocalReferralCredit = {
  id: string
  idempotency_key: string
  amount: number
  currency: string
  status: 'saved' | 'synced'
  created_at: number
  xano_reference?: string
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
    /* storage can be blocked; the live Xano connection remains the primary source */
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
    /* ignore blocked storage */
  }
}

function stableKey(value: string) {
  let hash = 2166136261
  for (let index = 0; index < value.length; index++) {
    hash = Math.imul(hash ^ value.charCodeAt(index), 16777619)
  }
  return (hash >>> 0).toString(36)
}

function memberKey(userId?: string | null, email?: string | null) {
  return String(userId || email || '').trim().toLowerCase() || 'browser'
}

function displayName(value: string) {
  const parts = value.trim().split(/\s+/).filter(Boolean)
  if (parts.length < 2) return parts[0] || 'Referred member'
  return `${parts[0]} ${parts[parts.length - 1].slice(0, 1).toUpperCase()}.`
}

/** Captures an invitee-visible signup locally so the referrer can see a downline on this device. */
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
  rows.push({
    id,
    referrer_code: code,
    name: displayName(input.name),
    joined_at: Date.now(),
    status: 'pending',
  })
  writeArray(DOWNLINE_KEY, rows)
  if (input.userId) {
    writeObject(INVITEE_KEY, {
      referrer_code: code,
      entry_id: id,
      user_id: String(input.userId),
      joined_at: Date.now(),
    })
  }
}

export function rememberOwnReferralCode(referralCode?: string | null) {
  if (typeof window === 'undefined') return
  const code = referralCode?.trim()
  if (!code) return
  try {
    window.localStorage.setItem(OWN_CODE_KEY, code)
  } catch {
    /* ignore blocked storage */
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

/** Idempotent receipt for referral credit. The same member/amount/currency yields one receipt. */
export function recordLocalReferralCredit(input: {
  amount: number
  currency?: string
  referralCode?: string | null
  sourceId?: string
}): LocalReferralCredit | null {
  if (!Number.isFinite(input.amount) || input.amount <= 0) return null
  const session = getXanoSession()
  const userId = session?.authenticated ? session.user_id : ''
  const currency = String(input.currency ?? 'NGN').toUpperCase()
  const seed = `${memberKey(userId, '')}|${input.referralCode ?? ''}|${input.sourceId ?? 'summary'}|${input.amount}|${currency}`
  const id = `ref-credit-${stableKey(seed)}`
  const rows = readArray<LocalReferralCredit>(CREDIT_KEY)
  const existing = rows.find((row) => row.id === id)
  if (existing) return existing
  const receipt: LocalReferralCredit = {
    id,
    idempotency_key: `xano-${id}`,
    amount: input.amount,
    currency,
    status: 'saved',
    created_at: Date.now(),
  }
  rows.push(receipt)
  writeArray(CREDIT_KEY, rows)
  return receipt
}

export function markCurrentInvestorReferralQualified(): LocalReferralCredit | null {
  const invitee = readObject<{ referrer_code: string; entry_id: string; user_id: string; joined_at: number }>(INVITEE_KEY)
  const session = getXanoSession()
  if (!invitee?.referrer_code || !invitee.entry_id || !session?.authenticated || !session.user_id) return null
  if (String(session.user_id) !== String(invitee.user_id)) return null

  const rows = readArray<LocalDownlineEntry>(DOWNLINE_KEY)
  const next = rows.map((row) =>
    row.id === invitee.entry_id ? { ...row, status: 'qualified' as const } : row,
  )
  writeArray(DOWNLINE_KEY, next)
  try {
    window.localStorage.removeItem(INVITEE_KEY)
  } catch {
    /* ignore */
  }
  return recordLocalReferralCredit({
    amount: REFERRAL_REWARD_NGN,
    currency: 'NGN',
    referralCode: invitee.referrer_code,
    sourceId: invitee.entry_id,
  })
}

export function localReferralCreditSummary() {
  const receipts = readArray<LocalReferralCredit>(CREDIT_KEY).filter((row) => row.status === 'saved')
  return {
    available: receipts.reduce((sum, row) => sum + (Number.isFinite(row.amount) ? row.amount : 0), 0),
    count: receipts.length,
    latest: receipts[receipts.length - 1] ?? null,
  }
}

export function markLocalReferralCreditsSynced(xanoReference?: string) {
  const rows = readArray<LocalReferralCredit>(CREDIT_KEY)
  writeArray(
    CREDIT_KEY,
    rows.map((row) =>
      row.status === 'saved' ? { ...row, status: 'synced' as const, xano_reference: xanoReference } : row,
    ),
  )
}

export function markLocalReferralCreditSynced(idempotencyKey: string, xanoReference?: string) {
  const rows = readArray<LocalReferralCredit>(CREDIT_KEY)
  const next = rows.map((row) =>
    row.idempotency_key === idempotencyKey
      ? { ...row, status: 'synced' as const, xano_reference: xanoReference }
      : row,
  )
  writeArray(CREDIT_KEY, next)
}

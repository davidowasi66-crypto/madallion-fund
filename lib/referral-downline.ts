import { xanoRequest } from '@/lib/xano-auth'
import { getMemberTransactions } from '@/lib/xano-ledger'
import {
  localDownlineFor,
  localReferralCreditSummary,
  ownReferralCode,
  rememberOwnReferralCode,
  type LocalReferralCredit,
} from '@/lib/referral-local'

export type ReferralDownlineStatus = 'qualified' | 'pending' | 'joined' | 'unknown'

export type ReferralDownlineRow = {
  key: string
  name: string
  status: ReferralDownlineStatus
  joined_at?: number | string
  earned?: number
}

export type ReferralDownlineResult = {
  rows: ReferralDownlineRow[]
  count: number
  available: boolean
  detailAvailable: boolean
  localCredit?: LocalReferralCredit | null
}

const objectOf = (value: unknown): Record<string, any> =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, any>) : {}

function listFrom(value: unknown, keys: string[]): Record<string, any>[] {
  if (Array.isArray(value)) return value.filter((row) => row && typeof row === 'object')
  if (!value || typeof value !== 'object') return []
  for (const key of keys) {
    const candidate = key.split('.').reduce<any>((current, part) => current?.[part], value)
    if (Array.isArray(candidate)) return candidate.filter((row) => row && typeof row === 'object')
  }
  return []
}

function firstValue(...values: unknown[]) {
  return values.find((value) => value != null && value !== '')
}

function numeric(value: unknown): number | undefined {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : undefined
}

function maskEmail(email: string) {
  const [local, domain] = email.split('@')
  if (!local || !domain) return email
  return `${local.slice(0, 2)}***@${domain}`
}

function referralStatus(row: Record<string, any>, source: string): ReferralDownlineStatus {
  const raw = String(row.status ?? row.qualification_status ?? row.referral_status ?? row.state ?? '').toLowerCase()
  if (row.qualified === true || row.is_qualified === true) return 'qualified'
  if (/qualif|credit|paid|approved|active|complete|settled/.test(raw)) return 'qualified'
  if (/pending|hold|invit|signup|registered|review/.test(raw)) return 'pending'
  if (/joined|created/.test(raw)) return 'joined'
  if (source === 'transaction' || source === 'event') return 'qualified'
  return 'unknown'
}

function normalizeRow(row: Record<string, any>, source: string): ReferralDownlineRow | null {
  const metadata = objectOf(row.metadata)
  const merged = { ...metadata, ...row }
  const explicitId = firstValue(
    merged.referred_user_id,
    merged.invitee_id,
    merged.invited_user_id,
    merged.referred_id,
    merged.referral_id,
  )
  const id = explicitId ?? (source === 'summary' ? firstValue(merged.member_id, merged.user_id, merged.id) : undefined)
  const email = firstValue(merged.referred_email, merged.invitee_email, merged.email)
  const explicitName = firstValue(
    merged.referred_user_name,
    merged.invitee_name,
    merged.member_name,
    merged.display_name,
    merged.username,
    email ? maskEmail(String(email)) : undefined,
  )
  const name = explicitName ?? (source === 'summary' ? merged.name ?? merged.full_name : undefined)
  if (id == null && name == null) return null
  const key = String(id ?? name)
  return {
    key,
    name: String(name ?? `Member #${id}`),
    status: referralStatus(merged, source),
    joined_at: firstValue(
      merged.joined_at,
      merged.created_at,
      merged.signup_at,
      merged.registered_at,
      merged.date_joined,
    ) as number | string | undefined,
    earned: numeric(
      firstValue(merged.referral_earned, merged.commission_amount, merged.commission, merged.earned),
    ),
  }
}

function mergeRows(rows: ReferralDownlineRow[]) {
  const byKey = new Map<string, ReferralDownlineRow>()
  for (const row of rows) {
    const current = byKey.get(row.key)
    if (!current) {
      byKey.set(row.key, row)
      continue
    }
    byKey.set(row.key, {
      ...current,
      name: current.name.startsWith('Member #') ? row.name : current.name,
      status: row.status === 'qualified' ? 'qualified' : current.status,
      joined_at: current.joined_at ?? row.joined_at,
      earned: current.earned ?? row.earned,
    })
  }
  return [...byKey.values()]
}

function numericCount(...values: unknown[]) {
  for (const value of values) {
    const count = numeric(value)
    if (count != null) return count
  }
  return undefined
}

/**
 * Builds the member-facing downline from the referral summary plus any
 * invitee-level data present in ledger activity or event-log connections.
 */
export async function getReferralDownline(): Promise<ReferralDownlineResult> {
  const [summary, feed, events, transactions] = await Promise.allSettled([
    xanoRequest<Record<string, any>>('/api:ledger-api/referral/me', { method: 'GET' }, { auth: true }),
    xanoRequest<Record<string, any>>('/api:ledger-api/activity/feed', { method: 'GET' }, { auth: true }),
    xanoRequest<Record<string, any>>('/api:IkEAMc9L/logs/user/my_events', { method: 'GET' }, { auth: true }),
    getMemberTransactions(),
  ])

  const summaryBody = summary.status === 'fulfilled' ? objectOf(summary.value) : {}
  const feedBody = feed.status === 'fulfilled' ? feed.value : null
  const eventsBody = events.status === 'fulfilled' ? events.value : null
  const transactionsBody = transactions.status === 'fulfilled' ? transactions.value : null

  const rows: ReferralDownlineRow[] = []

  const summaryLists = [
    ...listFrom(summaryBody, [
      'downline',
      'referrals_list',
      'invitees',
      'members',
      'data.downline',
      'data.referrals_list',
      'data.invitees',
    ]),
    ...(Array.isArray(summaryBody.referrals) ? summaryBody.referrals : []),
  ]
  for (const row of summaryLists) {
    const normalized = normalizeRow(row, 'summary')
    if (normalized) rows.push(normalized)
  }

  const referralCode = summaryBody.referral_code != null ? String(summaryBody.referral_code) : undefined
  if (referralCode) rememberOwnReferralCode(referralCode)
  const cachedCode = referralCode ?? ownReferralCode()
  const localEntries = localDownlineFor(cachedCode)
  if (rows.length === 0) {
    for (const entry of localEntries) {
      rows.push({
        key: `local-${entry.id}`,
        name: entry.name,
        status: entry.status,
        joined_at: entry.joined_at,
      })
    }
  }

  for (const row of listFrom(feedBody, ['items', 'events', 'activity', 'feed', 'data.items', 'data.events', 'data'])) {
    const combined = JSON.stringify(row).toLowerCase()
    if (!/referral|commission|invite|referred|downline/.test(combined)) continue
    const normalized = normalizeRow(row, 'event')
    if (normalized) rows.push(normalized)
  }

  for (const row of listFrom(eventsBody, ['items', 'events', 'logs', 'data.items', 'data.events', 'data'])) {
    const combined = JSON.stringify(row).toLowerCase()
    if (!/referral|commission|invite|referred|downline/.test(combined)) continue
    const normalized = normalizeRow(row, 'event')
    if (normalized) rows.push(normalized)
  }

  for (const row of listFrom(transactionsBody, ['transactions', 'items', 'data.transactions', 'data.items', 'data'])) {
    const combined = JSON.stringify(row).toLowerCase()
    if (!/referral|commission|invite bonus/.test(combined)) continue
    const normalized = normalizeRow(row, 'transaction')
    if (normalized) rows.push(normalized)
  }

  const merged = mergeRows(rows)
  const count =
    Math.max(
      numericCount(
        summaryBody.referrals_count,
        typeof summaryBody.referrals === 'number' ? summaryBody.referrals : undefined,
        summaryBody.qualified,
      ) ?? 0,
      merged.length,
      localEntries.length,
    )

  const { latest: localCredit } = localReferralCreditSummary()

  return {
    rows: merged,
    count,
    available:
      summary.status === 'fulfilled' ||
      feed.status === 'fulfilled' ||
      events.status === 'fulfilled' ||
      transactions.status === 'fulfilled' ||
      merged.length > 0,
    detailAvailable: merged.length > 0,
    localCredit,
  }
}

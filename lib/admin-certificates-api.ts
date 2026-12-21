import { xanoRequest } from '@/lib/xano-auth'
import { isPendingRoute } from '@/lib/pending-route'
import { certificateIsVerified, investmentCertificateIsVerified } from '@/lib/certificate-verification'
import { getInvestmentCertificate } from '@/lib/member-routes'
import { safeShareUrl } from '@/lib/share-api'
import { getWithdrawalCertificate } from '@/lib/withdrawal-certificate-api'
import { getAdminInvestments, getAdminPending } from '@/lib/xano-admin'

export type AdminCertificateKind = 'withdrawal' | 'investment' | 'deposit'

export type AdminCertificateRecord = {
  kind: AdminCertificateKind
  id: string
  certificateId: string
  status: string
  verified: boolean
  amount?: number
  currency?: string
  holder?: string
  reference?: string
  issuedAt?: string
  signedShareUrl?: string
  expiresAt?: string
  raw: Record<string, unknown>
}

export type AdminCertificateShare = {
  shareId: string
  url: string
  expiresAt?: string
}

const asRecord = (value: unknown): Record<string, unknown> => {
  const body = value as Record<string, unknown> | null
  return body && typeof body === 'object' && !Array.isArray(body) ? body : {}
}

const unwrap = (value: unknown) => {
  const body = asRecord(value)
  return asRecord(body.data ?? body)
}

const optionalString = (value: unknown): string | undefined =>
  value == null || value === '' ? undefined : String(value)

const optionalNumber = (value: unknown): number | undefined => {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : undefined
}

function normalizeDepositCertificate(id: string, payload: Record<string, any> | null): AdminCertificateRecord | null {
  if (!payload) return null
  const status = String(payload.status ?? '')
  return {
    kind: 'deposit',
    id,
    certificateId: String(payload.reference ?? payload.id ?? id),
    status,
    verified: /credited|paid|completed|settled|approved|success/i.test(status),
    amount: optionalNumber(payload.amount),
    currency: optionalString(payload.currency) ?? 'USDT',
    holder: optionalString(payload.user_name ?? payload.member_name ?? payload.user?.name ?? payload.user?.email),
    reference: optionalString(payload.reference ?? payload.method ?? payload.channel),
    issuedAt: optionalString(payload.settled_at ?? payload.approved_at ?? payload.created_at),
    raw: payload,
  }
}

function normalizeInvestmentCertificate(id: string, payload: Record<string, any> | null): AdminCertificateRecord | null {
  if (!payload) return null
  const status = String(payload.status ?? '')
  return {
    kind: 'investment',
    id,
    certificateId: String(payload.certificate_id ?? payload.investment_id ?? id),
    status,
    verified: investmentCertificateIsVerified(payload.is_verified, status),
    amount: optionalNumber(payload.principal ?? payload.amount),
    currency: optionalString(payload.currency),
    holder: optionalString(payload.user_name ?? payload.member_name ?? payload.investor_name),
    reference: optionalString(payload.reference ?? payload.plan_name),
    issuedAt: optionalString(payload.issued_at ?? payload.created_at),
    signedShareUrl: safeShareUrl(payload.signed_share_url ?? payload.share_url) || undefined,
    expiresAt: optionalString(payload.expires_at),
    raw: payload,
  }
}

/** Loads any certificate by ID for an administrator. Ownership is enforced by the ledger for member routes. */
export async function loadAdminCertificate(
  kind: AdminCertificateKind,
  id: string,
): Promise<AdminCertificateRecord | null> {
  if (!/^\d+$/.test(id)) throw new Error('Enter a numeric certificate record ID.')

  if (kind === 'withdrawal') {
    const certificate = await getWithdrawalCertificate(id)
    if (!certificate) return null
    const raw = certificate as unknown as Record<string, unknown>
    return {
      kind,
      id,
      certificateId: certificate.certificate_id ?? id,
      status: certificate.status ?? '',
      verified: certificateIsVerified(certificate.is_verified, certificate.status),
      amount: certificate.amount,
      currency: certificate.currency,
      holder: certificate.masked_member_name ?? certificate.member_alias,
      reference: certificate.reference ?? certificate.payout_reference,
      issuedAt: certificate.created_at ?? certificate.settled_at,
      signedShareUrl: safeShareUrl(certificate.signed_share_url ?? certificate.share_url) || undefined,
      expiresAt: certificate.expires_at,
      raw,
    }
  }

  if (kind === 'deposit') {
    const [settled, pending] = await Promise.all([
      getAdminPending({ p_kind: 'deposits', p_status: 'settled', per_page: 100 }),
      getAdminPending({ p_kind: 'deposits', per_page: 100 }),
    ])
    const row = [...settled.items, ...pending.items].find((item) => String(item.id) === id)
    return normalizeDepositCertificate(id, row ? row as unknown as Record<string, any> : null)
  }

  return normalizeInvestmentCertificate(id, await getInvestmentCertificate(id))
}

/** POST /api:ledger-api/admin/certificates/share — admin-only signed share for any record. */
export async function createAdminCertificateShare(
  kind: AdminCertificateKind,
  id: string,
  durationDays = 30,
): Promise<AdminCertificateShare | null> {
  if (kind === 'deposit') return null
  try {
    const body = unwrap(
      await xanoRequest(
        '/api:ledger-api/admin/certificates/share',
        {
          method: 'POST',
          body: JSON.stringify({
            certificate_type: kind,
            record_id: Number(id),
            duration_days: durationDays,
          }),
        },
        { auth: true },
      ),
    )
    const url = safeShareUrl(body.share_url ?? body.signed_share_url ?? body.url)
    if (!url) return null
    return {
      shareId: String(body.id ?? body.share_id ?? ''),
      url,
      expiresAt: optionalString(body.expires_at),
    }
  } catch (cause) {
    if (isPendingRoute(cause)) return null
    throw cause
  }
}

function isoFromTimestamp(value: unknown): string | undefined {
  if (value == null || value === '') return undefined
  const numeric = Number(value)
  if (Number.isFinite(numeric) && numeric > 0) {
    const ms = numeric < 1e12 ? numeric * 1000 : numeric
    return new Date(ms).toISOString()
  }
  const parsed = Date.parse(String(value))
  return Number.isNaN(parsed) ? undefined : new Date(parsed).toISOString()
}

function normalizeRecentWithdrawal(row: Record<string, unknown>): AdminCertificateRecord {
  const user = (row.user ?? {}) as Record<string, unknown>
  const status = String(row.status ?? 'pending')
  return {
    kind: 'withdrawal',
    id: String(row.id ?? ''),
    certificateId: String(row.certificate_id ?? row.reference ?? row.id ?? ''),
    status,
    verified: certificateIsVerified(row.is_verified, status),
    amount: optionalNumber(row.amount),
    currency: optionalString(row.currency) ?? 'USDT',
    holder: optionalString(row.user_name ?? row.user_email ?? user.name ?? user.email ?? row.masked_member_name ?? row.member_alias),
    reference: optionalString(row.reference ?? row.gateway_ref ?? row.tx_hash),
    issuedAt: isoFromTimestamp(row.settled_at ?? row.created_at),
    raw: row,
  }
}

function normalizeRecentDeposit(row: Record<string, unknown>): AdminCertificateRecord {
  const user = (row.user ?? {}) as Record<string, unknown>
  const status = String(row.status ?? 'pending')
  return {
    kind: 'deposit',
    id: String(row.id ?? ''),
    certificateId: String(row.reference ?? row.id ?? ''),
    status,
    verified: /credited|paid|completed|settled|approved|success/i.test(status),
    amount: optionalNumber(row.amount),
    currency: optionalString(row.currency) ?? 'USDT',
    holder: optionalString(row.user_name ?? row.user_email ?? user.name ?? user.email ?? row.member_name),
    reference: optionalString(row.reference ?? row.method ?? row.channel),
    issuedAt: isoFromTimestamp(row.settled_at ?? row.approved_at ?? row.created_at),
    raw: row,
  }
}

function normalizeRecentInvestment(row: Record<string, unknown>): AdminCertificateRecord {
  const user = (row.user ?? {}) as Record<string, unknown>
  const plan = (row.plan ?? {}) as Record<string, unknown>
  const status = String(row.status ?? '')
  return {
    kind: 'investment',
    id: String(row.id ?? ''),
    certificateId: String(row.certificate_id ?? row.id ?? ''),
    status,
    verified: investmentCertificateIsVerified(row.is_verified, status),
    amount: optionalNumber(row.principal ?? row.amount),
    currency: optionalString(row.currency) ?? 'USDT',
    holder: optionalString(user.name ?? user.email),
    reference: optionalString(plan.name ?? row.plan_name),
    issuedAt: isoFromTimestamp(row.created_at),
    raw: row,
  }
}

/** Recent withdrawal, deposit, and investment records, normalized for the certificate console. */
export async function loadRecentAdminCertificates(limit = 8): Promise<AdminCertificateRecord[]> {
  const [settledWithdrawals, pendingWithdrawals, settledDeposits, pendingDeposits, investments] = await Promise.all([
    getAdminPending({ p_kind: 'withdrawals', p_status: 'settled', per_page: limit }),
    getAdminPending({ p_kind: 'withdrawals', per_page: limit }),
    getAdminPending({ p_kind: 'deposits', p_status: 'settled', per_page: limit }),
    getAdminPending({ p_kind: 'deposits', per_page: limit }),
    getAdminInvestments({ per_page: limit }),
  ])
  const withdrawals = settledWithdrawals.items.length ? settledWithdrawals : pendingWithdrawals
  const deposits = settledDeposits.items.length ? settledDeposits : pendingDeposits
  return [
    ...withdrawals.items.map((row) => normalizeRecentWithdrawal(row as unknown as Record<string, unknown>)),
    ...deposits.items.map((row) => normalizeRecentDeposit(row as unknown as Record<string, unknown>)),
    ...investments.items.map((row) => normalizeRecentInvestment(row as unknown as Record<string, unknown>)),
  ]
    .filter((record) => record.id)
    .sort((a, b) => (Date.parse(b.issuedAt ?? '') || 0) - (Date.parse(a.issuedAt ?? '') || 0))
    .slice(0, limit)
}

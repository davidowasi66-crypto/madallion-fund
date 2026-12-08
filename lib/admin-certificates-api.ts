import { xanoRequest } from '@/lib/xano-auth'
import { isPendingRoute } from '@/lib/pending-route'
import { certificateIsVerified, investmentCertificateIsVerified } from '@/lib/certificate-verification'
import { getInvestmentCertificate } from '@/lib/member-routes'
import { safeShareUrl } from '@/lib/share-api'
import { getWithdrawalCertificate } from '@/lib/withdrawal-certificate-api'

export type AdminCertificateKind = 'withdrawal' | 'investment'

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

  return normalizeInvestmentCertificate(id, await getInvestmentCertificate(id))
}

/** POST /api:ledger-api/admin/certificates/share — admin-only signed share for any record. */
export async function createAdminCertificateShare(
  kind: AdminCertificateKind,
  id: string,
  durationDays = 30,
): Promise<AdminCertificateShare | null> {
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

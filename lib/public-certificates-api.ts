import { xanoRequest } from '@/lib/xano-auth'
import { isPendingRoute } from '@/lib/pending-route'
import type { InvestmentCertificatePayload } from '@/lib/member-routes'

function unwrap(value: unknown): Record<string, any> {
  if (!value || typeof value !== 'object') return {}
  const body = value as Record<string, any>
  return body.data && typeof body.data === 'object' && !Array.isArray(body.data) ? body.data : body
}

/** GET /api:ledger-api/investments/{id}/certificate — public verification record. */
export async function getPublicInvestmentCertificate(
  investmentId: string | number,
): Promise<InvestmentCertificatePayload | null> {
  try {
    const body = unwrap(
      await xanoRequest(
        `/api:ledger-api/investments/${encodeURIComponent(String(investmentId))}/certificate`,
        { method: 'GET' },
        { auth: false },
      ),
    )
    if (!body || body.certificate_id == null) return null
    return body as InvestmentCertificatePayload
  } catch (cause) {
    if (isPendingRoute(cause)) return null
    throw cause
  }
}

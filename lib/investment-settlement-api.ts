import { xanoRequest } from '@/lib/xano-auth'
import { isPendingRoute } from '@/lib/pending-route'

export type InvestmentSettlement = {
  success?: boolean
  status?: string
  message?: string
  investment_id?: string
  [key: string]: unknown
}

/** POST /api:ledger-api/investments/{investment_id}/settle. Backend must make settlement idempotent. */
export async function settleInvestment(investmentId: string | number): Promise<InvestmentSettlement | null> {
  try {
    const response = await xanoRequest<Record<string, unknown>>(
      `/api:ledger-api/investments/${encodeURIComponent(String(investmentId))}/settle`,
      { method: 'POST' },
      { auth: true },
    )
    const outer = response && typeof response === 'object' ? response : {}
    const body = outer.data && typeof outer.data === 'object' && !Array.isArray(outer.data)
      ? outer.data as Record<string, unknown>
      : outer
    if (!Object.keys(body).length) {
      return { success: true, status: 'settled', investment_id: String(investmentId) }
    }
    return {
      ...body,
      success: body.success === false || body.success === 'false' ? false : body.success === true || body.success === 'true' ? true : undefined,
      status: body.status == null ? undefined : String(body.status),
      message: body.message == null ? undefined : String(body.message),
      investment_id: body.investment_id == null ? String(investmentId) : String(body.investment_id),
    }
  } catch (cause) {
    if (isPendingRoute(cause)) return null
    throw cause
  }
}

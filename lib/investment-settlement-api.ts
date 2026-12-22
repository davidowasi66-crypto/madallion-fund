import { xanoRequest } from '@/lib/xano-auth'
import { fromMinorUnits } from '@/lib/xano-client'
import { isPendingRoute } from '@/lib/pending-route'

export type InvestmentSettlement = {
  success?: boolean
  status?: string
  message?: string
  investment_id?: string
  [key: string]: unknown
}

export type InterestSettlement = {
  success?: boolean
  status?: string
  message?: string
  settled_amount?: number
  wallet_balance?: number
  net_accrued_total?: number
  next_settlement_at?: number | null
  [key: string]: unknown
}

/** POST /api:ledger-api/investments/{investment_id}/settle with mode=interest. */
export async function settleInterestCycle(investmentId: string | number): Promise<InterestSettlement | null> {
  try {
    const response = await xanoRequest<Record<string, unknown>>(
      `/api:ledger-api/investments/${encodeURIComponent(String(investmentId))}/settle`,
      { method: 'POST', body: JSON.stringify({ mode: 'interest' }) },
      { auth: true },
    )
    const outer = response && typeof response === 'object' ? response : {}
    const body = outer.data && typeof outer.data === 'object' && !Array.isArray(outer.data)
      ? outer.data as Record<string, unknown>
      : outer
    return {
      ...body,
      success: body.success === false || body.success === 'false' ? false : body.success === true || body.success === 'true' ? true : undefined,
      status: body.status == null ? undefined : String(body.status),
      message: body.message == null ? undefined : String(body.message),
      settled_amount: body.settled_amount == null ? undefined : fromMinorUnits(body.settled_amount),
      wallet_balance: body.wallet_balance == null ? undefined : fromMinorUnits(body.wallet_balance),
      net_accrued_total: body.net_accrued_total == null ? undefined : fromMinorUnits(body.net_accrued_total),
      next_settlement_at: body.next_settlement_at == null ? null : Number(body.next_settlement_at),
    }
  } catch (cause) {
    if (isPendingRoute(cause)) return null
    throw cause
  }
}

/** POST /api:ledger-api/investments/{investment_id}/settle. Backend must make settlement idempotent. */
export async function settleInvestment(investmentId: string | number): Promise<InvestmentSettlement | null> {
  try {
    const response = await xanoRequest<Record<string, unknown>>(
      `/api:ledger-api/investments/${encodeURIComponent(String(investmentId))}/settle`,
      { method: 'POST', body: JSON.stringify({ mode: 'maturity' }) },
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

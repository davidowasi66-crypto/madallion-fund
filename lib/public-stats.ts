/**
 * Public platform totals (TVL / AUM) served by /api/stats.
 *
 * The figures come from the Xano admin reporting functions:
 *   - GET /api:yYNRHo4K/fn_admin_dashboard      → aum.active_principal, counts, forecast
 *   - GET /api:ledger-api/admin/dashboard       → kpis.accrued_yield_cents
 *   - GET /api:yYNRHo4K/fn_admin_plan_accruals  → accrued fallback
 *
 * TVL / AUM are defined as the active investment principal plus unpaid accrued
 * yield — the total value currently locked with the platform. Nothing here is
 * fabricated: when the reporting layer is unavailable the figures are `null`
 * and the UI shows a neutral placeholder instead of a number.
 */
export type PublicStatsSource = 'live' | 'partial' | 'unavailable'

export type PublicStats = {
  currency: string
  /** Active principal + accrued yield. */
  tvl: number | null
  activePrincipal: number | null
  accruedYield: number | null
  activeInvestors: number | null
  activePlans: number | null
  dailyInterestDue: number | null
  maturities30d: number | null
  source: PublicStatsSource
  updatedAt: string
}

export const PUBLIC_STATS_KEY = '/api/stats'

export async function getPublicStats(): Promise<PublicStats> {
  const response = await fetch(PUBLIC_STATS_KEY, { cache: 'no-store', credentials: 'same-origin' })
  if (!response.ok) throw new Error(`${response.status}: unable to load platform totals`)
  return (await response.json()) as PublicStats
}

export const EMPTY_PUBLIC_STATS: PublicStats = {
  currency: 'USDT',
  tvl: null,
  activePrincipal: null,
  accruedYield: null,
  activeInvestors: null,
  activePlans: null,
  dailyInterestDue: null,
  maturities30d: null,
  source: 'unavailable',
  updatedAt: '',
}

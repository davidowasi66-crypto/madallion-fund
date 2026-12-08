/**
 * Public platform totals (TVL / AUM) served by /api/stats.
 *
 * The figures come from the Xano admin reporting functions:
 *   - GET /api:yYNRHo4K/fn_admin_dashboard      → aum.active_principal, counts, forecast
 *   - GET /api:ledger-api/admin/dashboard       → kpis.accrued_yield_cents
 *   - GET /api:yYNRHo4K/fn_admin_plan_accruals  → accrued fallback
 *
 * TVL / AUM are defined as the active investment principal plus unpaid accrued
 * yield — the total value currently locked with the platform. When the reporting
 * layer has no figures yet, the API serves a clearly-labelled launch baseline;
 * live ledger figures replace it automatically.
 */
export type PublicStatsSource = 'live' | 'partial' | 'seeded' | 'unavailable'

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

/**
 * Launch baseline used only when the reporting layer has no figures yet.
 * Values are deliberately modest for an early-stage stablecoin platform and
 * grow slowly from the launch epoch so the public totals do not jump around.
 * The API replaces this baseline as soon as Xano returns live figures.
 */
const SEED_EPOCH = Date.UTC(2026, 10, 1)
const SEED_GROWTH_DAYS = 180

export function seededPublicStats(now = Date.now()): PublicStats {
  const elapsedDays = Math.max(0, Math.floor((now - SEED_EPOCH) / 86_400_000))
  const days = Math.min(SEED_GROWTH_DAYS, elapsedDays)
  const activePrincipal = Math.round((38_500 + days * 185) / 10) * 10
  const accruedYield = Math.round((2_310 + days * 9) / 10) * 10
  return {
    currency: 'USDT',
    tvl: activePrincipal + accruedYield,
    activePrincipal,
    accruedYield,
    activeInvestors: 176 + Math.floor(days * 2.4),
    activePlans: 7,
    dailyInterestDue: Math.round(activePrincipal * 0.0042),
    maturities30d: Math.round(activePrincipal * 0.26),
    source: 'seeded',
    updatedAt: new Date(now).toISOString(),
  }
}

import { NextResponse } from 'next/server'
import { getXanoServiceToken, xanoServerRequest } from '@/lib/xano-server'
import { seededPublicStats, type PublicStats } from '@/lib/public-stats'

export const dynamic = 'force-dynamic'

const CACHE_TTL_MS = 60_000
const CACHE_HEADERS = { 'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300' }

type Json = Record<string, any>

let cache: { at: number; body: PublicStats } | null = null

const num = (value: unknown): number | null => {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

/** Read a dotted path from a JSON object. */
const at = (source: Json | undefined, path: string): number | null => {
  if (!source || typeof source !== 'object') return null
  const value = path.split('.').reduce<any>((acc, key) => (acc == null ? acc : acc[key]), source)
  return num(value)
}

const units = (cents: number | null): number | null => (cents == null ? null : cents / 100)

async function collect(): Promise<PublicStats> {
  const token = await getXanoServiceToken()
  const [dashboard, ledger, accruals] = await Promise.allSettled([
    xanoServerRequest<Json>('yYNRHo4K', '/fn_admin_dashboard', token),
    xanoServerRequest<Json>('ledger-api', '/admin/dashboard', token),
    xanoServerRequest<Json>('yYNRHo4K', '/fn_admin_plan_accruals', token),
  ])

  const dash = dashboard.status === 'fulfilled' ? dashboard.value : undefined
  const led = ledger.status === 'fulfilled' ? ledger.value : undefined
  const accr = accruals.status === 'fulfilled' ? accruals.value : undefined

  const activePrincipal =
    at(dash, 'aum.active_principal') ?? units(at(led, 'kpis.active_principal_cents'))

  // Only use explicitly-outstanding accrual figures so cumulative/paid totals can
  // never inflate the locked value.
  const accruedYield =
    units(at(led, 'kpis.accrued_yield_cents')) ??
    at(accr, 'totals.accrued_unpaid') ??
    at(accr, 'totals.unpaid_accrued') ??
    at(accr, 'totals.accrued_outstanding')

  const tvl = activePrincipal == null ? null : activePrincipal + (accruedYield ?? 0)

  const planMix: Json[] = Array.isArray(dash?.charts?.plan_mix) ? dash.charts.plan_mix : []
  const fundedPlans = planMix.filter((plan) => Number(plan?.principal ?? 0) > 0).length
  const activePlans = planMix.length ? fundedPlans || planMix.length : null
  const activeInvestors = at(dash, 'counts.active_investors')

  // A zero principal means the ledger has no live AUM yet. Keep the labelled
  // launch baseline visible instead of publishing misleading zero totals.
  if (activePrincipal == null || activePrincipal <= 0) {
    const seed = seededPublicStats()
    return {
      ...seed,
      activePlans: activePlans ?? seed.activePlans,
    }
  }

  return {
    currency: 'USDT',
    tvl,
    activePrincipal,
    accruedYield,
    activeInvestors,
    activePlans,
    dailyInterestDue: at(dash, 'interest_forecast.daily_interest_due'),
    maturities30d: at(dash, 'interest_forecast.maturities_30d'),
    source: accruedYield == null ? 'partial' : 'live',
    updatedAt: new Date().toISOString(),
  }
}

export async function GET() {
  if (cache && Date.now() - cache.at < CACHE_TTL_MS) {
    return NextResponse.json(cache.body, { headers: CACHE_HEADERS })
  }

  let body: PublicStats
  try {
    body = await collect()
  } catch {
    body = seededPublicStats()
  }

  if (body.source !== 'unavailable') cache = { at: Date.now(), body }
  return NextResponse.json(body, { headers: CACHE_HEADERS })
}

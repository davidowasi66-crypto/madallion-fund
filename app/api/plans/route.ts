import { NextResponse } from 'next/server'
import { normalizePlan, unwrapList, type Plan } from '@/lib/investment-api'
import { getXanoServiceToken, xanoServerRequest } from '@/lib/xano-server'

function publicPlansUrl(): string {
  return (process.env.XANO_PUBLIC_PLANS_URL ?? process.env.NEXT_PUBLIC_XANO_PUBLIC_PLANS_URL ?? '').trim()
}

function normalizeCatalogue(payload: unknown): Plan[] {
  return unwrapList(payload, ['plans', 'items', 'data'])
    .map(normalizePlan)
    .filter((plan): plan is Plan => plan !== null)
}

async function fetchPlans(url: string): Promise<Plan[]> {
  const response = await fetch(url, {
    cache: 'no-store',
    signal: AbortSignal.timeout(8000),
  })
  if (!response.ok) return []
  return normalizeCatalogue(await response.json())
}

export const dynamic = 'force-dynamic'

const PUBLIC_PLANS_TTL_MS = 60_000
const SERVICE_PLANS_TTL_MS = 5 * 60_000
let publicPlans: { at: number; plans: Plan[] } | null = null
let servicePlans: { at: number; plans: Plan[] } | null = null

async function publicCatalogue(url: string): Promise<Plan[]> {
  if (publicPlans && Date.now() - publicPlans.at < PUBLIC_PLANS_TTL_MS) return publicPlans.plans
  const plans = await fetchPlans(url)
  if (plans.length) publicPlans = { at: Date.now(), plans }
  return plans
}

async function serviceCatalogue(): Promise<Plan[]> {
  if (servicePlans && Date.now() - servicePlans.at < SERVICE_PLANS_TTL_MS) return servicePlans.plans
  try {
    const token = await getXanoServiceToken().catch(() => '')
    const plans = normalizeCatalogue(await xanoServerRequest('ledger-api', '/public/plans', token))
    if (plans.length) servicePlans = { at: Date.now(), plans }
    return plans
  } catch {
    return []
  }
}

export async function GET() {
  const publicUrl = publicPlansUrl()
  if (publicUrl) {
    try {
      const plans = await publicCatalogue(publicUrl)
      if (plans.length) {
        return NextResponse.json(
          { plans, source: 'live', updated_at: new Date().toISOString() },
          { headers: { 'Cache-Control': 'public, max-age=30, s-maxage=30, stale-while-revalidate=120' } },
        )
      }
    } catch {}
  }

  const plans = await serviceCatalogue()
  if (plans.length) {
    return NextResponse.json(
      { plans, source: 'live', updated_at: new Date().toISOString() },
      { headers: { 'Cache-Control': 'public, max-age=30, s-maxage=30, stale-while-revalidate=120' } },
    )
  }

  return NextResponse.json(
    {
      plans: [],
      source: 'unavailable',
      updated_at: new Date().toISOString(),
      note: 'The live plan catalogue is temporarily unavailable.',
    },
    { headers: { 'Cache-Control': 'no-store' } },
  )
}

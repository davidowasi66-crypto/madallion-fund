import { NextResponse } from 'next/server'
import { EARLY_EXIT_FEE_BPS, EARLY_EXIT_FEE_PCT } from '@/lib/fee-schedule'
import { xanoGroupBase } from '@/lib/xano-server'

const TTL_MS = 5 * 60_000
const STALE_MS = 60 * 60_000

type Policy = Record<string, unknown>
type Cached = { at: number; body: Policy }

const cache = new Map<string, Cached>()
const inflight = new Map<string, Promise<Policy | null>>()

// Money fields mirror Xano fee_settings minor units; getFeePolicy converts them for display.
const FALLBACK: Policy = {
  currency: 'USDT',
  supported_currencies: ['USDT', 'USDC'],
  deposit_fee_bps: 0,
  withdrawal_fee_bps: 150,
  withdrawal_fee_pct: 1.5,
  min_withdrawal_fee: 35,
  max_withdrawal_fee: 0,
  first_withdrawal_fee_bps: 0,
  first_withdrawal_min_amount: 0,
  first_withdrawal_min_fee: 0,
  first_withdrawal_max_fee: 0,
  on_demand_withdrawal_fee_bps: 150,
  on_demand_withdrawal_min_amount: 1000,
  on_demand_withdrawal_min_fee: 35,
  on_demand_withdrawal_max_fee: 0,
  early_exit_fee_bps: EARLY_EXIT_FEE_BPS,
  early_exit_penalty_bps: EARLY_EXIT_FEE_BPS,
  early_exit_penalty_pct: EARLY_EXIT_FEE_PCT,
  early_exit_min_amount: 1000,
  early_exit_min_fee: 0,
  early_exit_max_fee: 0,
  scheduled_settlement_fee_bps: 50,
  scheduled_settlement_min_amount: 500,
  maturity_principal_fee_bps: 0,
  management_fee_bps: 0,
  rollover_fee_bps: 0,
}

function enforceEarlyExit(policy: Policy): Policy {
  const upstream = Number(policy.early_exit_fee_bps ?? policy.early_exit_penalty_bps)
  if (Number.isFinite(upstream) && upstream !== EARLY_EXIT_FEE_BPS) {
    console.warn(`[fee-policy] Xano early_exit ${upstream} bps overridden to ${EARLY_EXIT_FEE_BPS} bps`)
  }
  return {
    ...policy,
    early_exit_fee_bps: EARLY_EXIT_FEE_BPS,
    early_exit_penalty_bps: EARLY_EXIT_FEE_BPS,
    early_exit_penalty_pct: EARLY_EXIT_FEE_PCT,
    early_exit_min_fee: 0,
    early_exit_max_fee: 0,
  }
}

function ledgerBase(): string {
  try {
    return xanoGroupBase('ledger-api')
  } catch {
    return ''
  }
}

function cacheKey(asset: string, network: string): string {
  return `${asset || 'ALL'}:${network || 'ALL'}`
}

async function fetchPolicy(asset: string, network: string): Promise<Policy | null> {
  const base = ledgerBase()
  if (!base) return null
  const query = new URLSearchParams()
  if (asset) query.set('asset', asset)
  if (network) query.set('network', network)
  try {
    const response = await fetch(`${base}/api:ledger-api/fee-policy${query.size ? `?${query.toString()}` : ''}`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
    })
    if (!response.ok) return null
    const body = await response.json().catch(() => null)
    return body && typeof body === 'object' ? (body as Policy) : null
  } catch {
    return null
  }
}

export async function GET(request: Request) {
  const url = new URL(request.url)
  const asset = String(url.searchParams.get('asset') ?? '').trim().toUpperCase()
  const network = String(url.searchParams.get('network') ?? '').trim().toUpperCase()
  const key = cacheKey(asset, network)
  const now = Date.now()
  const cached = cache.get(key)

  if (cached && now - cached.at < TTL_MS) {
    return NextResponse.json(enforceEarlyExit(cached.body), {
      headers: { 'Cache-Control': 'public, max-age=60, s-maxage=300, stale-while-revalidate=600', 'X-Fee-Policy': 'hit' },
    })
  }

  let pending = inflight.get(key)
  if (!pending) {
    pending = fetchPolicy(asset, network).finally(() => inflight.delete(key))
    inflight.set(key, pending)
  }
  const fresh = await pending
  if (fresh) {
    const enforced = enforceEarlyExit(fresh)
    cache.set(key, { at: now, body: enforced })
    return NextResponse.json(enforced, {
      headers: { 'Cache-Control': 'public, max-age=60, s-maxage=300, stale-while-revalidate=600', 'X-Fee-Policy': 'miss' },
    })
  }
  if (cached && now - cached.at < STALE_MS) {
    return NextResponse.json(enforceEarlyExit(cached.body), {
      headers: { 'Cache-Control': 'public, max-age=30, s-maxage=60, stale-while-revalidate=600', 'X-Fee-Policy': 'stale' },
    })
  }
  return NextResponse.json(
    enforceEarlyExit({ ...FALLBACK, asset: asset || 'ALL', network: network || 'ALL', fallback: true }),
    { headers: { 'Cache-Control': 'public, max-age=30, s-maxage=60, stale-while-revalidate=600', 'X-Fee-Policy': 'fallback' } },
  )
}

export const dynamic = 'force-dynamic'

import { NextRequest, NextResponse } from 'next/server'
import { maskMemberName } from '@/lib/shareable-image'
import { explorerTxUrl, resolveCryptoNetwork } from '@/lib/stablecoins'
import { getXanoLoginToken, getXanoServiceToken, xanoServerRequest } from '@/lib/xano-server'

export const dynamic = 'force-dynamic'

type XanoWithdrawal = Record<string, unknown>

type Settlement = {
  id: string
  amount: number
  currency: string
  status: string
  member: string
  reference: string
  network: string | null
  tx_hash: string | null
  explorer_url: string | null
  created_at: number | null
  settled_at: number | null
}

const CACHE_HEADER = 'public, s-maxage=60, stale-while-revalidate=300'

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function timestamp(value: unknown): number | null {
  if (value == null || value === '') return null
  if (typeof value === 'number' && Number.isFinite(value)) return value < 1e12 ? value * 1000 : value
  const numeric = Number(value)
  if (Number.isFinite(numeric) && numeric > 0) return numeric < 1e12 ? numeric * 1000 : numeric
  const parsed = Date.parse(String(value))
  return Number.isFinite(parsed) ? parsed : null
}

function maskReference(value: string): string {
  if (!value) return ''
  if (value.length <= 8) return `${value.slice(0, 2)}***`
  return `${value.slice(0, 4)}…${value.slice(-4)}`
}

function txHashFor(row: XanoWithdrawal): string | null {
  const candidate = text(row.payout_reference) || text(row.partner_reference)
  if (!candidate) return null
  if (/^0x[a-fA-F0-9]{64}$/.test(candidate)) return candidate
  if (/^[a-fA-F0-9]{64}$/.test(candidate)) return candidate
  if (/^[1-9A-HJ-NP-Za-km-z]{64,88}$/.test(candidate)) return candidate
  return null
}

function settlementFrom(row: XanoWithdrawal): Settlement {
  const networkRaw = text(row.network) || text(row.partner_name) || text(row.method) || text(row.channel)
  const network = resolveCryptoNetwork(networkRaw)
  const txHash = txHashFor(row)
  const amount = Number(row.amount ?? 0)

  return {
    id: String(row.id ?? ''),
    amount: Number.isFinite(amount) ? amount : 0,
    currency: (text(row.currency) || 'USDT').toUpperCase(),
    status: text(row.status) || 'settled',
    member: maskMemberName(row.user_name ?? row.member_name),
    reference: maskReference(text(row.reference)),
    network,
    tx_hash: txHash,
    explorer_url: network && txHash ? explorerTxUrl(network, txHash) : null,
    created_at: timestamp(row.created_at),
    settled_at: timestamp(row.settled_at ?? row.created_at),
  }
}

async function fetchSettlements(page: number, perPage: number, token: string) {
  const params = new URLSearchParams({
    p_kind: 'withdrawals',
    p_status: 'settled',
    page: String(page),
    per_page: String(perPage),
  })
  const payload = await xanoServerRequest<Record<string, unknown>>(
    'yYNRHo4K',
    `/fn_admin_pending?${params.toString()}`,
    token,
  )
  const rows = Array.isArray(payload.items) ? payload.items as XanoWithdrawal[] : []
  return {
    items: rows.map(settlementFrom).filter((row) => row.id),
    total: Number(payload.total_count ?? payload.total ?? rows.length) || 0,
  }
}

function authFailure(cause: unknown): boolean {
  const message = cause instanceof Error ? cause.message : String(cause)
  return /401|expired|unauthorized|token/i.test(message)
}

export async function GET(request: NextRequest) {
  const url = new URL(request.url)
  const page = Math.max(1, Math.min(50, Number(url.searchParams.get('page')) || 1))
  const perPage = Math.max(1, Math.min(100, Number(url.searchParams.get('per_page')) || 50))

  try {
    const token = await getXanoServiceToken()
    let result
    try {
      result = await fetchSettlements(page, perPage, token)
    } catch (cause) {
      if (!authFailure(cause)) throw cause
      result = await fetchSettlements(page, perPage, await getXanoLoginToken(true))
    }
    return NextResponse.json(
      {
        items: result.items,
        page,
        per_page: perPage,
        total_count: result.total,
        has_more: result.items.length === perPage && page * perPage < result.total,
      },
      { headers: { 'Cache-Control': CACHE_HEADER } },
    )
  } catch (cause) {
    console.error('[public/settlements] unavailable', cause instanceof Error ? cause.message : cause)
    return NextResponse.json(
      { error: 'The settlement ledger is temporarily unavailable.', items: [], total_count: 0 },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    )
  }
}

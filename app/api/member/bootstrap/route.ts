import { NextRequest, NextResponse } from 'next/server'
import { getXanoSessionUser } from '@/lib/xano-session'
import { xanoServerRequest } from '@/lib/xano-server'

export const dynamic = 'force-dynamic'

const SNAPSHOT_TTL_MS = 10_000
const snapshotCache = new Map<string, { at: number; body: Record<string, unknown> }>()

export async function GET(request: NextRequest) {
  const session = await getXanoSessionUser(request)
  if (!session) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })

  const fresh = request.nextUrl.searchParams.get('fresh') === '1'
  const cached = snapshotCache.get(session.token)
  if (!fresh && cached && Date.now() - cached.at < SNAPSHOT_TTL_MS) {
    return NextResponse.json(cached.body, { headers: { 'x-madallion-cache': 'hit' } })
  }

  const [accounts, transactions, investments] = await Promise.allSettled([
    xanoServerRequest<Record<string, unknown>>('ledger-api', '/accounts', session.token),
    xanoServerRequest<Record<string, unknown>>('ledger-api', '/transactions', session.token),
    xanoServerRequest<Record<string, unknown>>('ledger-api', '/investments?status=all&per_page=100', session.token),
  ])

  const errors: Record<string, string> = {}
  if (accounts.status === 'rejected') errors.accounts = accounts.reason instanceof Error ? accounts.reason.message : 'Accounts unavailable'
  if (transactions.status === 'rejected') errors.transactions = transactions.reason instanceof Error ? transactions.reason.message : 'Transactions unavailable'
  if (investments.status === 'rejected') errors.investments = investments.reason instanceof Error ? investments.reason.message : 'Investments unavailable'

  const { password: _password, password_reset: _passwordReset, ...profile } = session.user as Record<string, unknown>

  const body = {
    profile,
    accounts: accounts.status === 'fulfilled' ? accounts.value : null,
    transactions: transactions.status === 'fulfilled' ? transactions.value : null,
    investments: investments.status === 'fulfilled' ? investments.value : null,
    errors,
  }
  snapshotCache.set(session.token, { at: Date.now(), body })
  if (snapshotCache.size > 100) {
    const oldest = snapshotCache.keys().next().value
    if (oldest != null) snapshotCache.delete(oldest)
  }
  return NextResponse.json(body, { headers: { 'x-madallion-cache': 'miss' } })
}

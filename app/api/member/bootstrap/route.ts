import { NextRequest, NextResponse } from 'next/server'
import { getXanoSessionUser } from '@/lib/xano-session'
import { xanoServerRequest } from '@/lib/xano-server'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  const session = await getXanoSessionUser(request)
  if (!session) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })

  const [accounts, transactions] = await Promise.allSettled([
    xanoServerRequest<Record<string, unknown>>('ledger-api', '/accounts', session.token),
    xanoServerRequest<Record<string, unknown>>('ledger-api', '/transactions', session.token),
  ])

  const errors: Record<string, string> = {}
  if (accounts.status === 'rejected') errors.accounts = accounts.reason instanceof Error ? accounts.reason.message : 'Accounts unavailable'
  if (transactions.status === 'rejected') errors.transactions = transactions.reason instanceof Error ? transactions.reason.message : 'Transactions unavailable'

  const { password: _password, password_reset: _passwordReset, ...profile } = session.user as Record<string, unknown>

  return NextResponse.json({
    profile,
    accounts: accounts.status === 'fulfilled' ? accounts.value : null,
    transactions: transactions.status === 'fulfilled' ? transactions.value : null,
    errors,
  })
}

import { NextRequest, NextResponse } from 'next/server'
import { getXanoSessionUser, isAdminRole } from '@/lib/xano-session'
import { readCronHeartbeat } from '@/lib/cron-heartbeat'

export const dynamic = 'force-dynamic'

const JOBS = ['accrual-run', 'payment-ops', 'maturity-notices'] as const

export async function GET(request: NextRequest) {
  const session = await getXanoSessionUser(request)
  if (!session) return NextResponse.json({ error: 'Sign in to view cron health.' }, { status: 401 })
  if (!isAdminRole(session.user.role)) return NextResponse.json({ error: 'Admin access required.' }, { status: 403 })

  const entries = await Promise.all(
    JOBS.map(async (job) => [job, await readCronHeartbeat(job)] as const),
  )
  return NextResponse.json({
    generated_at: new Date().toISOString(),
    jobs: Object.fromEntries(entries),
  })
}

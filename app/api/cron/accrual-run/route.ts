import { handleSchedule } from '@vercel/schedules'
import { xanoServerRequest } from '@/lib/xano-server'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

async function runAccrual(ledgerId: number) {
  return xanoServerRequest<Record<string, unknown>>(
    'ledger-api',
    '/accrual/run',
    '',
    { method: 'POST', body: JSON.stringify({ ledger_id: ledgerId }) },
  )
}

export const POST = handleSchedule(async (metadata) => {
  const ledgerId = Number(process.env.ACCRUAL_LEDGER_ID ?? 1) || 1
  const result = await runAccrual(ledgerId)
  console.log(JSON.stringify({
    schedule: metadata.name,
    execution_id: metadata.executionId,
    scheduled_at: metadata.scheduledAt.toISOString(),
    ledger_id: ledgerId,
    result,
  }))
})

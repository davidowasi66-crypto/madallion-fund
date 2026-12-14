import { handleSchedule } from '@vercel/schedules'
import { claimNotice, releaseNotice } from '@/lib/cron-dedupe'
import { processedFrom, recordCronHeartbeat } from '@/lib/cron-heartbeat'
import { getXanoServiceToken, xanoServerRequest } from '@/lib/xano-server'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

async function runAccrual(ledgerId: number) {
  const token = await getXanoServiceToken()
  return xanoServerRequest<Record<string, unknown>>(
    'ledger-api',
    '/accrual/run',
    token,
    { method: 'POST', body: JSON.stringify({ ledger_id: ledgerId }) },
  )
}

export const POST = handleSchedule(async (metadata) => {
  const startedAt = Date.now()
  const ledgerId = Number(process.env.ACCRUAL_LEDGER_ID ?? 1) || 1

  // Idempotency guard: derive a deterministic key from the scheduled slot so that
  // retries/replays of the same execution never post a duplicate accrual run.
  // Keyed on scheduledAt (not executionId) because Vercel may retry the same slot.
  const slot = metadata.scheduledAt.toISOString().slice(0, 13) // YYYY-MM-DDTHH
  const accrualKey = `accrual-run:${ledgerId}:${slot}`
  const claim = await claimNotice(accrualKey, 60 * 60 * 24) // 24h TTL
  if (claim === 'duplicate') {
    await recordCronHeartbeat({
      job: 'accrual-run',
      status: 'skipped',
      startedAt,
      processed: 0,
      message: `Duplicate scheduled slot for ledger ${ledgerId}; no new accrual run was posted.`,
    })
    console.log(JSON.stringify({
      schedule: metadata.name,
      execution_id: metadata.executionId,
      scheduled_at: metadata.scheduledAt.toISOString(),
      ledger_id: ledgerId,
      status: 'skipped_duplicate',
    }))
    return
  }

  try {
    const result = await runAccrual(ledgerId)
    await recordCronHeartbeat({
      job: 'accrual-run',
      status: 'success',
      startedAt,
      processed: processedFrom(result),
      message: `Accrual and maturity engine completed for ledger ${ledgerId}.`,
    })
    console.log(JSON.stringify({
      schedule: metadata.name,
      execution_id: metadata.executionId,
      scheduled_at: metadata.scheduledAt.toISOString(),
      ledger_id: ledgerId,
      dedupe: claim === 'claimed' ? 'kv' : 'unavailable',
      result,
    }))
  } catch (cause) {
    await recordCronHeartbeat({
      job: 'accrual-run',
      status: 'error',
      startedAt,
      processed: 0,
      message: cause instanceof Error ? cause.message : 'Accrual run failed.',
    })
    // Release the claim so a scheduler retry can attempt the run again.
    if (claim === 'claimed') await releaseNotice(accrualKey)
    throw cause
  }
})

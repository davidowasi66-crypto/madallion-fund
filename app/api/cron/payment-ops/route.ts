import { handleSchedule } from '@vercel/schedules'
import { claimNotice, releaseNotice } from '@/lib/cron-dedupe'
import { processedFrom, recordCronHeartbeat } from '@/lib/cron-heartbeat'
import { getXanoServiceToken, xanoServerRequest } from '@/lib/xano-server'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

export const POST = handleSchedule(async (metadata) => {
  const startedAt = Date.now()
  const slot = metadata.scheduledAt.toISOString().slice(0, 13)
  const key = `payment-ops:${slot}`
  const claim = await claimNotice(key, 60 * 60 * 24)
  if (claim === 'duplicate') {
    await recordCronHeartbeat({
      job: 'payment-ops',
      status: 'skipped',
      startedAt,
      processed: 0,
      message: 'Duplicate scheduled slot; no new fee split was posted.',
    })
    return
  }

  try {
    const token = await getXanoServiceToken()
    const result = await xanoServerRequest<Record<string, unknown>>('yYNRHo4K', '/admin/apply-fee-split', token, { method: 'POST' })
    await recordCronHeartbeat({
      job: 'payment-ops',
      status: 'success',
      startedAt,
      processed: processedFrom(result),
      message: String(result.message ?? `Fee split applied to ${result.applied ?? 0} withdrawals.`),
    })
    console.log(JSON.stringify({ schedule: metadata.name, execution_id: metadata.executionId, result }))
  } catch (cause) {
    await recordCronHeartbeat({
      job: 'payment-ops',
      status: 'error',
      startedAt,
      processed: 0,
      message: cause instanceof Error ? cause.message : 'Payment operations failed.',
    })
    if (claim === 'claimed') await releaseNotice(key)
    throw cause
  }
})

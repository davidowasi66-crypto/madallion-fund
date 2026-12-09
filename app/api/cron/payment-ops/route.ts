import { handleSchedule } from '@vercel/schedules'
import { claimNotice, releaseNotice } from '@/lib/cron-dedupe'
import { getXanoServiceToken, xanoServerRequest } from '@/lib/xano-server'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

export const POST = handleSchedule(async (metadata) => {
  const slot = metadata.scheduledAt.toISOString().slice(0, 13)
  const key = `payment-ops:${slot}`
  const claim = await claimNotice(key, 60 * 60 * 24)
  if (claim === 'duplicate') return

  try {
    const token = await getXanoServiceToken()
    const result = await xanoServerRequest<Record<string, unknown>>('yYNRHo4K', '/admin/apply-fee-split', token, { method: 'POST' })
    console.log(JSON.stringify({ schedule: metadata.name, execution_id: metadata.executionId, result }))
  } catch (cause) {
    if (claim === 'claimed') await releaseNotice(key)
    throw cause
  }
})

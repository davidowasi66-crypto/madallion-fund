import { handleSchedule } from '@vercel/schedules'
import { claimNotice, releaseNotice } from '@/lib/cron-dedupe'
import { recordCronHeartbeat } from '@/lib/cron-heartbeat'
import { publicBaseUrl, sendTelegramMessage } from '@/lib/telegram-broadcast'
import { getXanoLoginToken, getXanoServiceToken, xanoServerRequest } from '@/lib/xano-server'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

type Withdrawal = Record<string, unknown>

function authFailure(cause: unknown): boolean {
  const message = cause instanceof Error ? cause.message : String(cause)
  return /401|expired|unauthorized|token/i.test(message)
}

function timestamp(value: unknown): number {
  if (value == null || value === '') return 0
  if (typeof value === 'number' && Number.isFinite(value)) return value < 1e12 ? value * 1000 : value
  const numeric = Number(value)
  if (Number.isFinite(numeric) && numeric > 0) return numeric < 1e12 ? numeric * 1000 : numeric
  const parsed = Date.parse(String(value))
  return Number.isFinite(parsed) ? parsed : 0
}

async function settledThisWeek(token: string, cutoff: number) {
  const rows: Withdrawal[] = []
  const seen = new Set<string>()
  for (let page = 1; page <= 20; page += 1) {
    const params = new URLSearchParams({
      p_kind: 'withdrawals',
      p_status: 'settled',
      page: String(page),
      per_page: '100',
    })
    const payload = await xanoServerRequest<Record<string, unknown>>(
      'yYNRHo4K',
      `/fn_admin_pending?${params.toString()}`,
      token,
    )
    const items = Array.isArray(payload.items) ? payload.items as Withdrawal[] : []
    if (!items.length) break
    let reachedOlder = false
    for (const item of items) {
      const id = String(item.id ?? '')
      if (!id || seen.has(id)) continue
      seen.add(id)
      const at = timestamp(item.settled_at) || timestamp(item.created_at)
      if (at >= cutoff) rows.push(item)
      else reachedOlder = true
    }
    if (reachedOlder) break
  }
  return rows
}

export const POST = handleSchedule(async (metadata) => {
  const startedAt = Date.now()
  const slot = metadata.scheduledAt.toISOString().slice(0, 10)
  const key = `settlement-report:${slot}`
  const claim = await claimNotice(key, 60 * 60 * 24 * 6)
  if (claim === 'duplicate') {
    await recordCronHeartbeat({
      job: 'settlement-report',
      status: 'skipped',
      startedAt,
      processed: 0,
      message: 'Duplicate scheduled slot; no weekly settlement summary was posted.',
    })
    return
  }

  try {
    const token = await getXanoServiceToken()
    const now = Date.now()
    const cutoff = now - 7 * 86_400_000
    let rows: Withdrawal[]
    try {
      rows = await settledThisWeek(token, cutoff)
    } catch (cause) {
      if (!authFailure(cause)) throw cause
      rows = await settledThisWeek(await getXanoLoginToken(true), cutoff)
    }
    const total = rows.reduce((sum, row) => sum + (Number(row.amount) || 0), 0)
    const weekStart = new Date(cutoff).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
    const weekEnd = new Date(now).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })

    if (!rows.length) {
      await recordCronHeartbeat({
        job: 'settlement-report',
        status: 'skipped',
        startedAt,
        processed: 0,
        message: `No settled payouts for ${weekStart}–${weekEnd}; summary not posted.`,
      })
      return
    }

    const amount = total.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    const message = [
      `<b>Weekly settlement run</b>`,
      `${weekStart}–${weekEnd} · ${rows.length.toLocaleString('en-US')} payments · ${amount} USDT`,
      `<a href="${publicBaseUrl()}/proof">View every settled payout on the public ledger</a>`,
    ].join('\n')
    const result = await sendTelegramMessage(message, {
      verifyUrl: `${publicBaseUrl()}/proof`,
      plansUrl: `${publicBaseUrl()}/plans`,
    })

    await recordCronHeartbeat({
      job: 'settlement-report',
      status: result.ok ? 'success' : 'skipped',
      startedAt,
      processed: rows.length,
      message: result.ok
        ? `Posted ${rows.length} settled payments totalling ${amount} USDT to Telegram.`
        : `Settlement summary prepared but Telegram is ${result.mode}.`,
    })
  } catch (cause) {
    await recordCronHeartbeat({
      job: 'settlement-report',
      status: 'error',
      startedAt,
      processed: 0,
      message: cause instanceof Error ? cause.message : 'Weekly settlement summary failed.',
    })
    if (claim === 'claimed') await releaseNotice(key)
    throw cause
  }
})

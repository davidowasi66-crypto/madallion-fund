import { getXanoLoginToken, getXanoServiceToken, xanoServerRequest } from '@/lib/xano-server'

const KV_URL = (process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL ?? '').replace(/\/+$/, '')
const KV_TOKEN = process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN ?? ''
const memory = new Map<string, CronHeartbeat>()
let xanoCache: { at: number; jobs: Record<string, CronHeartbeat | null> } | null = null

export type CronHeartbeatStatus = 'success' | 'error' | 'skipped'

export type CronHeartbeat = {
  job: string
  status: CronHeartbeatStatus
  started_at: string
  finished_at: string
  duration_ms: number
  processed: number
  message?: string | null
}

const keyFor = (job: string) => `cron-heartbeat:${job}`

export async function recordCronHeartbeat(input: Omit<CronHeartbeat, 'started_at' | 'finished_at' | 'duration_ms'> & {
  startedAt: number
  finishedAt?: number
}): Promise<CronHeartbeat> {
  const finishedAt = input.finishedAt ?? Date.now()
  const heartbeat: CronHeartbeat = {
    job: input.job,
    status: input.status,
    started_at: new Date(input.startedAt).toISOString(),
    finished_at: new Date(finishedAt).toISOString(),
    duration_ms: Math.max(0, finishedAt - input.startedAt),
    processed: Math.max(0, Number(input.processed) || 0),
    message: input.message ?? null,
  }
  memory.set(input.job, heartbeat)
  xanoCache = null
  if (KV_URL && KV_TOKEN) {
    try {
      await fetch(`${KV_URL}/set/${encodeURIComponent(keyFor(input.job))}/${encodeURIComponent(JSON.stringify(heartbeat))}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${KV_TOKEN}` },
        cache: 'no-store',
        signal: AbortSignal.timeout(5_000),
      })
    } catch {}
  }
  const body = JSON.stringify({
    event_type: `cron.${input.job}`,
    provider: 'scheduler',
    reference: heartbeat.finished_at,
    asset: 'USDT',
    amount: 0,
    status: heartbeat.status,
    message: heartbeat.message,
    payload: heartbeat,
  })
  try {
    const token = await getXanoServiceToken()
    try {
      await xanoServerRequest('yYNRHo4K', '/admin/alerts', token, { method: 'POST', body })
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : String(cause)
      if (!/401|expired|unauthorized|token/i.test(message)) throw cause
      await xanoServerRequest('yYNRHo4K', '/admin/alerts', await getXanoLoginToken(true), { method: 'POST', body })
    }
  } catch (cause) {
    console.warn('[cron-heartbeat] Xano write failed', cause instanceof Error ? cause.message : cause)
  }
  return heartbeat
}

function heartbeatFromEvent(event: Record<string, any>): CronHeartbeat | null {
  const raw = event?.payload
  const payload = typeof raw === 'string' ? (() => { try { return JSON.parse(raw) } catch { return null } })() : raw
  if (!payload || typeof payload !== 'object') return null
  const record = payload as Record<string, unknown>
  if (!record.job || !record.finished_at) return null
  return {
    job: String(record.job),
    status: record.status === 'success' || record.status === 'skipped' ? record.status : 'error',
    started_at: String(record.started_at ?? record.finished_at),
    finished_at: String(record.finished_at),
    duration_ms: Math.max(0, Number(record.duration_ms) || 0),
    processed: Math.max(0, Number(record.processed) || 0),
    message: record.message == null ? null : String(record.message),
  }
}

async function readFromXano(job: string): Promise<CronHeartbeat | null> {
  try {
    const token = await getXanoServiceToken()
    const payload = await xanoServerRequest<Record<string, any>>(
      'yYNRHo4K',
      `/admin/payment-events?event_type=${encodeURIComponent(`cron.${job}`)}`,
      token,
    )
    const rows = payload?.events ?? payload?.items ?? payload?.data?.events ?? payload?.data ?? []
    if (!Array.isArray(rows)) return null
    return rows.map((row) => heartbeatFromEvent(row)).find(Boolean) ?? null
  } catch {
    return null
  }
}

export async function readCronHeartbeat(job: string): Promise<CronHeartbeat | null> {
  if (xanoCache && Date.now() - xanoCache.at < 30_000 && job in xanoCache.jobs) return xanoCache.jobs[job]
  const fromXano = await readFromXano(job)
  if (fromXano) {
    xanoCache = { at: Date.now(), jobs: { ...(xanoCache?.jobs ?? {}), [job]: fromXano } }
    return fromXano
  }
  if (KV_URL && KV_TOKEN) {
    try {
      const response = await fetch(`${KV_URL}/get/${encodeURIComponent(keyFor(job))}`, {
        headers: { Authorization: `Bearer ${KV_TOKEN}` },
        cache: 'no-store',
        signal: AbortSignal.timeout(5_000),
      })
      if (response.ok) {
        const body = await response.json().catch(() => null)
        if (typeof body?.result === 'string') return JSON.parse(body.result) as CronHeartbeat
      }
    } catch {}
  }
  return memory.get(job) ?? null
}

export function processedFrom(result: unknown): number {
  if (!result || typeof result !== 'object') return 0
  const record = result as Record<string, unknown>
  for (const key of ['processed', 'processed_count', 'accrued_count', 'investments_processed', 'applied', 'sent', 'credited']) {
    const value = Number(record[key])
    if (Number.isFinite(value)) return Math.max(0, value)
  }
  return 0
}

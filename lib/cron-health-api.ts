import type { CronHeartbeat } from '@/lib/cron-heartbeat'

export type CronHealthResponse = {
  generated_at: string
  jobs: Partial<Record<string, CronHeartbeat | null>>
}

export async function getCronHealth(): Promise<CronHealthResponse> {
  const response = await fetch('/api/admin/cron-health', { cache: 'no-store' })
  const payload = await response.json().catch(() => null)
  if (!response.ok) throw new Error(payload?.error ?? 'Unable to load cron health.')
  return payload as CronHealthResponse
}

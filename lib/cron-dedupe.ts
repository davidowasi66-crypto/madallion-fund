const KV_URL = (process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL ?? '').replace(/\/+$/, '')
const KV_TOKEN = process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN ?? ''

export type ClaimResult = 'claimed' | 'duplicate' | 'unavailable'

/** Uses Vercel KV/Upstash when configured; otherwise the caller falls back to milestone-only sends. */
export async function claimNotice(key: string, ttlSeconds: number): Promise<ClaimResult> {
  if (!KV_URL || !KV_TOKEN) return 'unavailable'
  try {
    const response = await fetch(`${KV_URL}/set/${encodeURIComponent(key)}/1?NX&EX=${ttlSeconds}`, {
      headers: { Authorization: `Bearer ${KV_TOKEN}` },
      cache: 'no-store',
      signal: AbortSignal.timeout(5_000),
    })
    if (!response.ok) return 'unavailable'
    const body = await response.json().catch(() => ({}))
    if (body?.error) return 'unavailable'
    return body?.result === 'OK' ? 'claimed' : 'duplicate'
  } catch {
    return 'unavailable'
  }
}

export async function releaseNotice(key: string): Promise<void> {
  if (!KV_URL || !KV_TOKEN) return
  try {
    await fetch(`${KV_URL}/del/${encodeURIComponent(key)}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${KV_TOKEN}` },
      cache: 'no-store',
      signal: AbortSignal.timeout(5_000),
    })
  } catch {}
}

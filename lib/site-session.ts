export type SiteSession = {
  authenticated: boolean
  admin: boolean
  role: string | null
  user: Record<string, unknown>
}

export async function getSiteSession(timeoutMs = 10_000): Promise<SiteSession> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetch('/api/session', {
      cache: 'no-store',
      credentials: 'same-origin',
      signal: controller.signal,
    })
    const payload = await response.json().catch(() => null)
    if (!response.ok || !payload?.authenticated) throw new Error(String(response.status || 401))
    return payload as SiteSession
  } finally {
    clearTimeout(timer)
  }
}

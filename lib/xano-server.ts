const GROUP_ENV: Record<string, string | undefined> = {
  r2YmAApr: process.env.XANO_AUTH_URL,
  'ledger-api': process.env.XANO_LEDGER_URL,
  yYNRHo4K: process.env.XANO_ADMIN_URL ?? process.env.xanoAdminUrl,
  dKuEO75q: process.env.XANO_PAYMENT_URL ?? process.env.XANO_PAYMENTS,
}

/** Normalizes a configured Xano group URL to its origin. */
export function xanoGroupBase(group: string): string {
  const configured = GROUP_ENV[group]?.trim()
  if (!configured) throw new Error(`Ledger group ${group} is not configured`)
  return configured.replace(/\/+$/, '').replace(/\/api:[^/]+$/, '')
}

function groupOrigin(group: string): string {
  return xanoGroupBase(group)
}

const TOKEN_KEYS = new Set(['authtoken', 'auth_token', 'authentication_token', 'authenticationtoken', 'token', 'access_token'])

function findToken(value: unknown): string | undefined {
  if (!value || typeof value !== 'object') return undefined
  for (const [key, nested] of Object.entries(value)) {
    if (TOKEN_KEYS.has(key.toLowerCase()) && (typeof nested === 'string' || typeof nested === 'number') && String(nested).trim()) return String(nested).trim()
    const found = findToken(nested)
    if (found) return found
  }
  return undefined
}

async function request<T>(group: string, path: string, token: string | undefined, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers ?? {})
  if (token) headers.set('Authorization', `Bearer ${token}`)
  if (init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json')
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 20_000)
  try {
    const response = await fetch(`${groupOrigin(group)}/api:${group}${path}`, {
      ...init,
      headers,
      cache: 'no-store',
      signal: controller.signal,
    })
    const text = await response.text()
    let body: any = null
    try { body = text ? JSON.parse(text) : null } catch { body = text }
    if (!response.ok) throw new Error(`${response.status}: ${body?.message || body?.error || 'Ledger request failed'}`)
    return body as T
  } finally {
    clearTimeout(timeout)
  }
}

let loginCache: { token: string; at: number } | null = null

async function loginToken(): Promise<string> {
  const email = (process.env.XANO_SERVICE_EMAIL ?? process.env.XANO_CRON_EMAIL ?? process.env.XANO_ADMIN_EMAIL ?? '').trim()
  const password = process.env.XANO_SERVICE_PASSWORD ?? process.env.XANO_CRON_PASSWORD ?? process.env.XANO_ADMIN_PASSWORD ?? ''
  if (!email || !password) {
    throw new Error('Xano admin auth is not configured. Set XANO_SERVICE_TOKEN to an admin bearer token, or XANO_SERVICE_EMAIL + XANO_SERVICE_PASSWORD for an admin account.')
  }

  const payload = await request<Record<string, unknown>>('r2YmAApr', '/auth/login', undefined, {
    method: 'POST',
    body: JSON.stringify({ email, username: email, password }),
  })
  const token = findToken(payload)
  if (!token) throw new Error('Authentication session could not be created. Please try again.')
  loginCache = { token, at: Date.now() }
  return token
}

/** Service token for server-side jobs. Prefer a long-lived admin token. */
export async function getXanoServiceToken(): Promise<string> {
  const configured = (process.env.XANO_SERVICE_TOKEN ?? process.env.XANO_CRON_TOKEN ?? process.env.XANO_ADMIN_TOKEN ?? '').trim()
  if (configured) return configured.replace(/^Bearer\s+/i, '')
  return getXanoLoginToken()
}

/** Fresh admin session for callers that recover from an expired configured token. */
export async function getXanoLoginToken(force = false): Promise<string> {
  if (!force && loginCache && Date.now() - loginCache.at < 45 * 60_000) return loginCache.token
  return loginToken()
}

export function xanoServerRequest<T = any>(group: string, path: string, token: string, init: RequestInit = {}): Promise<T> {
  return request<T>(group, path, token, init)
}

export function rowsFrom(value: unknown): Record<string, any>[] {
  if (Array.isArray(value)) return value.filter((row) => row && typeof row === 'object') as Record<string, any>[]
  if (!value || typeof value !== 'object') return []
  const record = value as Record<string, any>
  for (const key of ['items', 'rows', 'investments', 'data']) {
    const candidate = key.split('.').reduce<any>((current, part) => current?.[part], record)
    if (Array.isArray(candidate)) return candidate.filter((row) => row && typeof row === 'object') as Record<string, any>[]
    if (typeof candidate === 'string') {
      try {
        const parsed = JSON.parse(candidate)
        if (Array.isArray(parsed)) return parsed.filter((row) => row && typeof row === 'object') as Record<string, any>[]
      } catch {}
    }
  }
  return []
}

export function timestamp(value: unknown): number | null {
  if (value == null || value === '') return null
  if (typeof value === 'number') return Number.isFinite(value) ? (value < 1e12 ? value * 1000 : value) : null
  const numeric = Number(value)
  if (Number.isFinite(numeric)) return numeric < 1e12 ? numeric * 1000 : numeric
  const parsed = Date.parse(String(value))
  return Number.isFinite(parsed) ? parsed : null
}

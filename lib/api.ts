import { xanoRequest } from '@/lib/xano-auth'

const LEDGER_GROUP = 'ledger-api'

export const ledgerPath = (endpoint: string) =>
  `/api:${LEDGER_GROUP}${endpoint.startsWith('/') ? endpoint : `/${endpoint}`}`

/**
 * Authenticated ledger request. The bearer token lives in the HttpOnly session
 * cookie set by /api/xano/session, so nothing is read from browser storage and
 * the request goes through the same-origin proxy (no CORS, no exposed token).
 */
export async function apiRequest<T = unknown>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers ?? {})
  if (typeof options.body === 'string' && options.body.length > 0 && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }
  return xanoRequest<T>(ledgerPath(endpoint), { ...options, headers }, { auth: true })
}

/** Same-origin route that reads NEXT_PUBLIC_XANO_PUBLIC_PLANS_URL on the server. */
export async function getPublicPlans<T = unknown>(): Promise<T> {
  const response = await fetch('/api/plans', { cache: 'no-store', credentials: 'same-origin' })
  if (!response.ok) throw new Error(`${response.status}: unable to load the plan catalogue`)
  return (await response.json()) as T
}

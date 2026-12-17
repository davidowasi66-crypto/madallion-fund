const XANO_BASE_URL = process.env.NEXT_PUBLIC_XANO_BASE_URL ?? process.env.XANO_BASE_URL ?? ""
const XANO_AUTH_URL = process.env.NEXT_PUBLIC_XANO_AUTH_URL ?? process.env.XANO_AUTH_URL ?? ""
const XANO_EVENT_LOG_URL = process.env.NEXT_PUBLIC_XANO_EVENT_LOG_URL ?? process.env.XANO_EVENT_LOG_URL ?? process.env.XANO_EVENTLOG_URL ?? ""
const XANO_LEDGER_URL = process.env.NEXT_PUBLIC_XANO_LEDGER_URL ?? process.env.XANO_LEDGER_URL ?? ""
const XANO_ADMIN_URL = process.env.NEXT_PUBLIC_XANO_ADMIN_URL ?? process.env.XANO_ADMIN_URL ?? ""
const XANO_PAYMENT_URL = process.env.NEXT_PUBLIC_XANO_PAYMENT_URL ?? process.env.XANO_PAYMENT_URL ?? ""
const XANO_PAYMENTS_URL = process.env.XANO_PAYMENTS ?? ""
const XANO_ADMIN_FUNCTION_URL = process.env.xanoAdminUrl ?? ""

const endpoints = {
  login: "/api:r2YmAApr/auth/login",
  loginSecure: "/api:r2YmAApr/auth/secure-login",
  signup: "/api:r2YmAApr/auth/signup",
  me: "/api:r2YmAApr/auth/me",
  requestReset: "/api:r2YmAApr/reset/request-reset-link",
} as const

const STORAGE_KEYS = { authToken: "madallion_auth_token", authenticated: "madallion_authenticated", userId: "madallion_user_id" } as const

const readCache = new Map<string, { at: number; promise: Promise<unknown> }>()
const valueCache = new Map<string, { at: number; value: unknown }>()
const RATE_LIMIT_STORAGE_KEY = 'madallion_xano_rate_limit'
let throttleUntil = 0
let requestStarts: number[] = []

function readRateLimitState(): { starts: number[]; throttleUntil: number } {
  if (typeof window === 'undefined') return { starts: [], throttleUntil: 0 }
  try {
    const parsed = JSON.parse(window.localStorage.getItem(RATE_LIMIT_STORAGE_KEY) ?? 'null')
    const starts = Array.isArray(parsed?.starts)
      ? parsed.starts.filter((value: unknown) => typeof value === 'number' && Number.isFinite(value))
      : []
    const until = typeof parsed?.throttleUntil === 'number' && Number.isFinite(parsed.throttleUntil) ? parsed.throttleUntil : 0
    return { starts, throttleUntil: until }
  } catch {
    return { starts: [], throttleUntil: 0 }
  }
}

function persistRateLimitState() {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(RATE_LIMIT_STORAGE_KEY, JSON.stringify({ starts: requestStarts, throttleUntil }))
  } catch {}
}

function syncRateLimitState() {
  if (typeof window === 'undefined') return
  const stored = readRateLimitState()
  if (stored.starts.length) requestStarts = Array.from(new Set([...requestStarts, ...stored.starts]))
  if (stored.throttleUntil > throttleUntil) throttleUntil = stored.throttleUntil
}

const initialRateLimit = readRateLimitState()
requestStarts = initialRateLimit.starts
throttleUntil = initialRateLimit.throttleUntil

const API_GROUPS: Record<string, string> = {
  "r2YmAApr": XANO_AUTH_URL,
  "IkEAMc9L": XANO_EVENT_LOG_URL,
  "ledger-api": XANO_LEDGER_URL,
  "yYNRHo4K": XANO_ADMIN_URL,
  "dKuEO75q": XANO_PAYMENT_URL,
  // Older app routes used this alias; route them to the provided admin group.
  "admin-api": XANO_ADMIN_URL,
}

function normalizeOrigin(value: string) {
  return value.trim().replace(/\/+$/, "").replace(/\/api:[^/]+$/, "")
}

function resolveRequestUrl(path: string) {
  const match = path.match(/^\/api:([^/]+)(\/.*)?$/)
  if (!match) {
    const origin = normalizeOrigin(XANO_BASE_URL)
    if (!origin) throw new Error("Ledger service is not configured")
    return `${origin}${path}`
  }

  const [, requestedGroup, suffix = ""] = match
  const group = requestedGroup === "admin-api" ? "yYNRHo4K" : requestedGroup
  if (typeof window !== "undefined") return `/api/xano/${group}${suffix}`
  const configuredGroupUrl = API_GROUPS[requestedGroup] || API_GROUPS[group] || XANO_BASE_URL
  const origin = normalizeOrigin(configuredGroupUrl)
  if (!origin) throw new Error(`Ledger API group ${group} is not configured`)
  return `${origin}/api:${group}${suffix}`
}

function pickFirstNonEmpty(...candidates: unknown[]): string | undefined {
  for (const candidate of candidates) {
    if (candidate == null) continue
    const value = String(candidate).trim()
    if (value) return value
  }
  return undefined
}

export function authTokenFrom(payload: any): string | undefined {
  return pickFirstNonEmpty(
    payload?.authToken,
    payload?.auth_token,
    payload?.authentication_token,
    payload?.authenticationToken,
    payload?.token,
    payload?.access_token,
    payload?.data?.authToken,
    payload?.data?.auth_token,
    payload?.data?.authentication_token,
    payload?.data?.authenticationToken,
    payload?.data?.token,
    payload?.data?.access_token,
    payload?.session?.authToken,
    payload?.session?.auth_token,
    payload?.session?.authentication_token,
    payload?.session?.authenticationToken,
    payload?.session?.token,
    payload?.session?.access_token,
    payload?.auth?.token,
    payload?.auth?.access_token,
    payload?.data?.session?.authToken,
    payload?.data?.session?.token,
    payload?.user?.authToken,
    payload?.user?.token,
    payload?.result?.authToken,
    payload?.result?.token,
  )
}

function userIdFrom(payload: any): string {
  const value = payload?.user_id ?? payload?.userId ?? payload?.id ?? payload?.user?.id ??
    payload?.data?.user_id ?? payload?.data?.userId ?? payload?.data?.id ?? payload?.data?.user?.id ??
    payload?.session?.user_id ?? payload?.session?.user?.id
  return value == null ? "" : String(value)
}

export function normalizeAuthSession(payload: any) {
  if (payload?.authenticated !== true) throw new Error(String(payload?.message || payload?.error || "Authentication session could not be established. Please try again."))
  return { authenticated: true as const, user_id: userIdFrom(payload) }
}

export function getXanoBaseUrl() { return normalizeOrigin(XANO_BASE_URL) }

export function getStoredXanoToken() {
  if (typeof window !== 'undefined') {
    localStorage.removeItem(STORAGE_KEYS.authToken)
    sessionStorage.removeItem(STORAGE_KEYS.authToken)
  }
  return null
}

export function getXanoSession() {
  if (typeof window === "undefined") return null
  getStoredXanoToken()
  const authenticated = localStorage.getItem(STORAGE_KEYS.authenticated) === 'true' || sessionStorage.getItem(STORAGE_KEYS.authenticated) === 'true'
  const userId = localStorage.getItem(STORAGE_KEYS.userId) || sessionStorage.getItem(STORAGE_KEYS.userId)
  return authenticated ? { authenticated: true as const, user_id: userId ?? "" } : null
}

export function saveXanoSession(data: { authenticated: true; user_id?: string }) {
  if (typeof window === "undefined") return
  readCache.clear()
  valueCache.clear()
  localStorage.removeItem(STORAGE_KEYS.authToken)
  sessionStorage.removeItem(STORAGE_KEYS.authToken)
  localStorage.setItem(STORAGE_KEYS.authenticated, 'true')
  sessionStorage.setItem(STORAGE_KEYS.authenticated, 'true')
  if (data.user_id) {
    localStorage.setItem(STORAGE_KEYS.userId, data.user_id)
    sessionStorage.setItem(STORAGE_KEYS.userId, data.user_id)
  }
}

export function clearXanoSession() {
  if (typeof window === "undefined") return
  readCache.clear()
  valueCache.clear()
  localStorage.removeItem(STORAGE_KEYS.authToken)
  localStorage.removeItem(STORAGE_KEYS.authenticated)
  localStorage.removeItem(STORAGE_KEYS.userId)
  sessionStorage.removeItem(STORAGE_KEYS.authToken)
  sessionStorage.removeItem(STORAGE_KEYS.authenticated)
  sessionStorage.removeItem(STORAGE_KEYS.userId)
  void fetch('/api/xano/session', { method: 'DELETE', credentials: 'same-origin' }).catch(() => undefined)
}


function endpoint(path: string) { return resolveRequestUrl(path) }

async function xanoRequestFromBase<T>(baseUrl: string, path: string, init: RequestInit = {}, options: { auth?: boolean } = {}): Promise<T> {
  const base = baseUrl.trim().replace(/\/$/, '')
  if (!base) throw new Error('Payments API is not configured')
  const headers = new Headers(init.headers ?? {})
  if (options.auth && typeof window !== 'undefined' && !getXanoSession()?.authenticated) throw new Error('Not authenticated')
  headers.delete('Authorization')
  if (init.body && !headers.has('Content-Type') && !(init.body instanceof FormData)) headers.set('Content-Type', 'application/json')
  const response = await fetch(`${base}${path}`, { ...init, headers, credentials: 'include', cache: 'no-store' })
  const text = await response.text()
  let body: any = null
  try { body = text ? JSON.parse(text) : null } catch { body = text }
  if (!response.ok) throw new Error(`${response.status}: ${body?.message || body?.error || 'Request failed'}`)
  return body as T
}

export function xanoPaymentsRequest<T = any>(path: string, init: RequestInit = {}, auth = false) {
  return xanoRequest<T>(`/api:dKuEO75q${path}`, init, { auth })
}

export function xanoAdminFunctionRequest<T = any>(path: string, init: RequestInit = {}) {
  return xanoRequest<T>(`/api:yYNRHo4K${path}`, init, { auth: true })
}

/**
 * Xano enforces per-IP/per-token rate limits (HTTP 429). The member dashboard
 * and its widgets all call through this function, so it is the single place
 * that needs to smooth request bursts and recover from throttling.
 */
const MAX_CONCURRENT_REQUESTS = 2
const MIN_REQUEST_GAP_MS = 750
const RATE_LIMIT_WINDOW_MS = 60_000
const RATE_LIMIT_MAX_REQUESTS = 8
const MAX_RETRIES = 4
const MAX_429_RETRIES = 1
const MAX_RETRY_DELAY_MS = 90_000
const RETRY_DEADLINE_MS = 90_000
const THROTTLE_COOLDOWN_MS = 45_000
const READ_CACHE_MS = 5 * 60_000
const STALE_CACHE_MS = 60 * 60_000
const RETRIABLE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])

let activeRequests = 0
let nextRequestStart = 0
const requestWaiters: Array<() => void> = []

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

async function acquireRequestSlot() {
  if (activeRequests >= MAX_CONCURRENT_REQUESTS) {
    await new Promise<void>((resolve) => requestWaiters.push(resolve))
  } else {
    activeRequests += 1
  }
  // Xano allows roughly ten requests per minute from one IP. Keep a rolling
  // window across tabs and reloads so a dashboard refresh cannot burst past it.
  while (true) {
    syncRateLimitState()
    const now = Date.now()
    requestStarts = requestStarts.filter((start) => now - start < RATE_LIMIT_WINDOW_MS)
    const windowWait = requestStarts.length >= RATE_LIMIT_MAX_REQUESTS
      ? Math.max(0, requestStarts[0] + RATE_LIMIT_WINDOW_MS - now)
      : 0
    const wait = Math.max(nextRequestStart - now, throttleUntil - now, windowWait)
    if (wait <= 0) break
    await sleep(wait)
  }
  requestStarts.push(Date.now())
  persistRateLimitState()
  nextRequestStart = Math.max(Date.now(), nextRequestStart) + MIN_REQUEST_GAP_MS
}

function releaseRequestSlot() {
  activeRequests = Math.max(0, activeRequests - 1)
  const next = requestWaiters.shift()
  if (next) {
    activeRequests += 1
    next()
  }
}

function retryAfterMs(response: Response): number | null {
  const value = response.headers.get('retry-after')
  if (!value) return null
  const seconds = Number(value)
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000)
  const date = Date.parse(value)
  return Number.isFinite(date) ? Math.max(0, date - Date.now()) : null
}

function retryDelayMs(attempt: number, response: Response | null): number {
  const hinted = response ? retryAfterMs(response) : null
  if (hinted != null) return Math.min(hinted, MAX_RETRY_DELAY_MS)
  return Math.min(400 * 2 ** attempt + Math.random() * 300, 8_000)
}

function isRetriableStatus(status: number, method: string): boolean {
  if (status === 429) return true
  return RETRIABLE_METHODS.has(method) && (status === 502 || status === 503 || status === 504)
}

async function executeRequest<T>(
  url: string,
  method: string,
  headers: Headers,
  init: RequestInit,
  stale?: () => T | undefined,
): Promise<T> {
  let lastError: Error | null = null
  const deadline = Date.now() + RETRY_DEADLINE_MS

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
    if (init.signal?.aborted) throw new DOMException('Aborted', 'AbortError')
    if (attempt > 0 && Date.now() >= deadline) break

    await acquireRequestSlot()
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 15000)
    let response: Response | null = null
    let text = ''
    let fetchError: Error | null = null

    try {
      response = await fetch(url, {
        ...init,
        method,
        signal: init.signal ?? controller.signal,
        headers,
        credentials: 'include',
        cache: init.cache ?? 'no-store',
      })
      text = await response.text()
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        fetchError = init.signal?.aborted
          ? new DOMException('Aborted', 'AbortError')
          : new Error('The request timed out. Please try again.')
      } else {
        fetchError = error instanceof Error ? error : new Error(String(error))
      }
    } finally {
      clearTimeout(timeout)
      releaseRequestSlot()
    }

    if (fetchError) {
      if (fetchError.name === 'AbortError') throw fetchError
      lastError = fetchError
      if (RETRIABLE_METHODS.has(method) && attempt < MAX_RETRIES && Date.now() < deadline) {
        await sleep(Math.min(retryDelayMs(attempt, null), Math.max(0, deadline - Date.now())))
        continue
      }
      throw fetchError
    }

    if (!response) throw lastError ?? new Error('Request failed. Please try again.')

    if (response.status === 429) {
      const cooldown = Math.min(
        Math.max(retryAfterMs(response) ?? 0, THROTTLE_COOLDOWN_MS),
        MAX_RETRY_DELAY_MS,
      )
      throttleUntil = Math.max(throttleUntil, Date.now() + cooldown)
      requestStarts = []
      persistRateLimitState()
      const fallback = stale?.()
      if (fallback !== undefined) return fallback
      lastError = new Error('429: The ledger is busy. Please retry shortly.')
    }

    let body: any = null
    if (text) { try { body = JSON.parse(text) } catch { body = text } }
    if (!response.ok) {
      const message = typeof body === 'string' ? body : body?.message || body?.error
      lastError = new Error(`${response.status}: ${message || `Request failed (${response.status})`}`)
    }
    const canRetry = isRetriableStatus(response.status, method) &&
      (response.status !== 429 || attempt < MAX_429_RETRIES)
    if (!response.ok && canRetry && attempt < MAX_RETRIES && Date.now() < deadline) {
      await sleep(Math.min(retryDelayMs(attempt, response), Math.max(0, deadline - Date.now())))
      continue
    }
    if (!response.ok) throw lastError
    return body as T
  }

  throw lastError ?? new Error('Request failed. Please try again.')
}

export async function xanoRequest<T>(path: string, init: RequestInit = {}, options: { auth?: boolean } = {}): Promise<T> {
  const url = resolveRequestUrl(path)
  const method = (init.method ?? 'GET').toUpperCase()
  const headers = new Headers(init.headers ?? {})
  if (options.auth && typeof window !== 'undefined' && !getXanoSession()?.authenticated) throw new Error('Not authenticated')
  headers.delete('Authorization')
  if (typeof init.body === "string" && init.body.length && !headers.has("Content-Type")) headers.set("Content-Type", "application/json")

  // Collapse identical reads (e.g. two widgets asking for the same ledger
  // resource during one render) into a single upstream request. The short TTL
  // also absorbs sequential remounts without letting data go stale after a write.
  const canDedupe = RETRIABLE_METHODS.has(method) && !init.body && !init.signal
  const sessionKey = options.auth ? getXanoSession()?.user_id || 'auth' : 'anon'
  const dedupeKey = canDedupe ? `${method} ${url} ${sessionKey}` : ''
  if (dedupeKey) {
    const cached = readCache.get(dedupeKey)
    if (cached && Date.now() - cached.at < READ_CACHE_MS) return cached.promise as Promise<T>
  }
  if (!RETRIABLE_METHODS.has(method)) {
    readCache.clear()
    valueCache.clear()
  }

  let servedStale = false
  const request = executeRequest<T>(url, method, headers, init, () => {
    if (!dedupeKey) return undefined
    const stale = valueCache.get(dedupeKey)
    if (!stale || Date.now() - stale.at >= STALE_CACHE_MS) return undefined
    servedStale = true
    return stale.value as T
  })
  const guarded = request.catch((error) => {
    // A throttled read should fall back to the last good snapshot instead of
    // replacing the dashboard with an error card.
    if (dedupeKey && /(?:^|\D)429(?:\D|$)|rate limit/i.test(error instanceof Error ? error.message : String(error))) {
      const stale = valueCache.get(dedupeKey)
      if (stale && Date.now() - stale.at < STALE_CACHE_MS) return stale.value as T
    }
    throw error
  })
  if (dedupeKey) {
    void request.then(
      (value) => {
        if (!servedStale) valueCache.set(dedupeKey, { at: Date.now(), value })
      },
      () => undefined,
    )
    readCache.set(dedupeKey, { at: Date.now(), promise: guarded })
    void guarded.catch(() => {
      if (readCache.get(dedupeKey)?.promise === guarded) readCache.delete(dedupeKey)
    })
    if (readCache.size > 50) {
      for (const [key, entry] of readCache) {
        if (Date.now() - entry.at >= READ_CACHE_MS) readCache.delete(key)
      }
    }
  }
  return guarded
}

export async function xanoLogin(email: string, password: string) {
  const body = JSON.stringify({ email: email.trim().toLowerCase(), username: email.trim().toLowerCase(), password })
  // Prefer the secure-login endpoint (sets an HttpOnly cookie and conceals the raw token).
  // Fall back to the legacy login only when the secure endpoint is unavailable, so a
  // genuine credential error still surfaces immediately instead of being retried.
  try {
    const session = normalizeAuthSession(await xanoRequest<any>(endpoints.loginSecure, { method: "POST", body }))
    saveXanoSession(session)
    return session
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    if (!/(?:^|\D)(404|405|502)(?:\D|$)|did not return a session|did not establish/i.test(message)) throw error
    const session = normalizeAuthSession(await xanoRequest<any>(endpoints.login, { method: "POST", body }))
    saveXanoSession(session)
    return session
  }
}

export async function xanoSignup(name: string, email: string, password: string, referralCode?: string) {
  const validReferralCode = referralCode && /^[A-Za-z0-9_-]{1,64}$/.test(referralCode) ? referralCode : undefined
  const payload = await xanoRequest<any>(endpoints.signup, { method: "POST", body: JSON.stringify({ name: name.trim(), email: email.trim().toLowerCase(), username: email.trim().toLowerCase(), password, ...(validReferralCode ? { referral_code: validReferralCode } : {}) }) })
  const session = normalizeAuthSession(payload)
  saveXanoSession(session)
  return session
}

export async function xanoRequestReset(email: string) {
  return xanoRequest<{ message: string }>(`${endpoints.requestReset}?email=${encodeURIComponent(email)}`, { method: "GET" })
}

export async function xanoMagicLinkLogin(magicToken: string, email?: string) {
  const payload = await xanoRequest<any>('/api:r2YmAApr/reset/magic-link-login', {
    method: 'POST',
    body: JSON.stringify({ magic_token: magicToken, ...(email ? { email } : {}) }),
  })
  const session = normalizeAuthSession(payload)
  saveXanoSession(session)
  return session
}

export async function xanoUpdatePassword(password: string, confirmPassword: string) {
  return xanoRequest<{ message?: string }>('/api:r2YmAApr/reset/update_password', {
    method: 'POST',
    body: JSON.stringify({ password, confirm_password: confirmPassword }),
  }, { auth: true })
}

export async function xanoDeleteAccount(password: string, confirmation: string) {
  return xanoRequest<{ success?: boolean; message?: string }>('/api:r2YmAApr/account/delete', {
    method: 'POST',
    body: JSON.stringify({ password, confirmation }),
  }, { auth: true })
}

export async function xanoMe() { return xanoRequest<Record<string, unknown>>(endpoints.me, {}, { auth: true }) }
export async function xanoAdminDashboard() { return xanoRequest<Record<string, unknown>>("/api:yYNRHo4K/fn_admin_dashboard", {}, { auth: true }) }
export async function xanoAdminPending() { return xanoRequest<Record<string, unknown>>("/api:yYNRHo4K/fn_admin_pending", {}, { auth: true }) }
export async function xanoAdminUsers() { return xanoRequest<Record<string, unknown>>("/api:yYNRHo4K/fn_admin_user_list", {}, { auth: true }) }
export async function xanoAdminInvestments() { return xanoRequest<Record<string, unknown>>("/api:yYNRHo4K/fn_admin_investments", {}, { auth: true }) }
export async function xanoAdminPnl() { return xanoRequest<Record<string, unknown>>("/api:yYNRHo4K/fn_admin_pnl", {}, { auth: true }) }
export async function xanoAdminReconciliation() { return xanoRequest<Record<string, unknown>>("/api:yYNRHo4K/fn_admin_reconciliation", {}, { auth: true }) }
export async function xanoAdminTrialBalance() { return xanoRequest<Record<string, unknown>>("/api:yYNRHo4K/fn_admin_trial_balance", {}, { auth: true }) }
export async function xanoAdminAuditLogs() { return xanoRequest<Record<string, unknown>>("/api:yYNRHo4K/fn_admin_audit_logs", {}, { auth: true }) }
export async function xanoLedgerSummary() { return xanoRequest<Record<string, unknown>>("/api:ledger-api/admin/dashboard", {}, { auth: true }) }
export async function xanoAccounts() { return xanoRequest<Record<string, unknown>>("/api:ledger-api/accounts", {}, { auth: true }) }
export async function xanoTransactions() { return xanoRequest<Record<string, unknown>>("/api:ledger-api/transactions", {}, { auth: true }) }
export async function xanoBalances() { return xanoRequest<Record<string, unknown>>("/api:ledger-api/accounts", {}, { auth: true }) }

// Generic wrappers for endpoints in the event-log and payment API groups.
export async function xanoEventLogRequest<T>(route: string, init: RequestInit = {}, auth = true) {
  return xanoRequest<T>(`/api:IkEAMc9L/${route.replace(/^\/+/, "")}`, init, { auth })
}
export async function xanoPaymentRequest<T>(route: string, init: RequestInit = {}, auth = true) {
  return xanoRequest<T>(`/api:dKuEO75q/${route.replace(/^\/+/, "")}`, init, { auth })
}

export const XANO_AUTH_ENDPOINTS = endpoints
export { XANO_BASE_URL, endpoint }

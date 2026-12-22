import { NextRequest, NextResponse } from 'next/server'
import { SESSION_COOKIE, sessionCookieOptions } from '@/lib/xano-session'

const groupEnv: Record<string, string | undefined> = {
  r2YmAApr: process.env.XANO_AUTH_URL,
  IkEAMc9L: process.env.XANO_EVENT_LOG_URL ?? process.env.XANO_EVENTLOG_URL,
  'ledger-api': process.env.XANO_LEDGER_URL,
  yYNRHo4K: process.env.XANO_ADMIN_URL ?? process.env.xanoAdminUrl,
  dKuEO75q: process.env.XANO_PAYMENT_URL ?? process.env.XANO_PAYMENTS,
}

function xanoBase(group: string) {
  const configured = groupEnv[group]?.trim().replace(/\/+$/, '')
  if (!configured) throw new Error(`Ledger API group ${group} is not configured. Add its ledger URL environment variable in Vercel.`)
  return configured.replace(/\/api:[^/]+$/, '') + `/api:${group}`
}

const TOKEN_KEYS = new Set(['authtoken', 'auth_token', 'authentication_token', 'authenticationtoken', 'token', 'access_token'])

const READ_CACHE_TTL_MS = 60_000
const STALE_READ_CACHE_MS = 30 * 60_000
const READ_CACHE_MAX = 200
type CachedRead = { at: number; status: number; headers: Array<[string, string]>; body: ArrayBuffer }
const readCache = new Map<string, CachedRead>()

function requestOrigins(request: NextRequest): Set<string> {
  const origins = new Set<string>()
  const add = (value?: string | null) => {
    const trimmed = value?.trim().replace(/\/+$/, '')
    if (trimmed) origins.add(trimmed)
  }
  add(process.env.APP_URL)
  add(process.env.NEXT_PUBLIC_APP_URL)
  const forwardedHost = request.headers.get('x-forwarded-host')?.split(',')[0]?.trim()
  const forwardedProto = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim()
  const host = forwardedHost || request.headers.get('host')
  if (host) add(`${forwardedProto || 'https'}://${host}`)
  add(request.nextUrl.origin)
  return origins
}

function cacheKey(group: string, target: string, token?: string) {
  return `${group}:${target}:${token ?? 'anon'}`
}

function pruneReadCache() {
  const now = Date.now()
  for (const [key, entry] of readCache) {
    if (now - entry.at >= STALE_READ_CACHE_MS) readCache.delete(key)
  }
  while (readCache.size > READ_CACHE_MAX) {
    const oldest = readCache.keys().next().value
    if (oldest == null) break
    readCache.delete(oldest)
  }
}

function invalidateReadCache(group: string, path: string[], token?: string) {
  const suffix = token ? `:${token}` : ':anon'
  for (const key of readCache.keys()) {
    if (key.endsWith(suffix)) readCache.delete(key)
  }
  const publicWrite = ['yYNRHo4K', 'ledger-api'].includes(group)
    && (path[0] === 'admin' || path[0]?.startsWith('fn_admin') || path[0] === 'fee-policy' || path[0] === 'public')
  if (publicWrite) {
    for (const key of readCache.keys()) {
      if (key.endsWith(':public')) readCache.delete(key)
    }
  }
}

function findToken(value: unknown): string | undefined {
  if (!value || typeof value !== 'object') return undefined
  for (const [key, nested] of Object.entries(value)) {
    if (TOKEN_KEYS.has(key.toLowerCase()) && (typeof nested === 'string' || typeof nested === 'number') && String(nested).trim()) return String(nested).trim()
    const found = findToken(nested)
    if (found) return found
  }
  return undefined
}

function withoutTokens(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withoutTokens)
  if (!value || typeof value !== 'object') return value
  return Object.fromEntries(Object.entries(value).filter(([key]) => !TOKEN_KEYS.has(key.toLowerCase())).map(([key, nested]) => [key, withoutTokens(nested)]))
}

async function forward(request: NextRequest, { params }: { params: Promise<{ group: string; path?: string[] }> }) {
  try {
    const { group, path = [] } = await params
    const origin = request.headers.get('origin')
    const fetchSite = request.headers.get('sec-fetch-site')
    const expectedOrigins = requestOrigins(request)
    if ((origin && !expectedOrigins.has(origin)) || fetchSite === 'cross-site') {
      return NextResponse.json({ message: 'Cross-origin request blocked' }, { status: 403 })
    }

    const base = xanoBase(group)
    const target = `${base}/${path.map(encodeURIComponent).join('/')}${request.nextUrl.search}`
    const headers = new Headers(request.headers)
    for (const header of ['connection', 'keep-alive', 'host', 'content-length', 'transfer-encoding', 'upgrade', 'te', 'trailer', 'accept-encoding', 'cookie', 'set-cookie', 'authorization']) {
      headers.delete(header)
    }
    const sessionToken = request.cookies.get(SESSION_COOKIE)?.value
    if (sessionToken) headers.set('Authorization', `Bearer ${sessionToken}`)

    const isRead = request.method === 'GET' || request.method === 'HEAD'
    // Public catalogue reads are identical for every member. Share one cache
    // entry instead of letting each session token spend a separate Xano call.
    const isPublicRead = isRead && ['public', 'fee-policy', 'stats', 'activity'].includes(path[0] ?? '')
    const key = isRead ? cacheKey(group, target, isPublicRead ? 'public' : sessionToken) : ''
    if (isRead) {
      const cached = readCache.get(key)
      if (cached && Date.now() - cached.at < READ_CACHE_TTL_MS) {
        const cachedHeaders = new Headers(cached.headers)
        cachedHeaders.set('x-madallion-cache', 'hit')
        return new NextResponse(cached.body, { status: cached.status, headers: cachedHeaders })
      }
    } else {
      invalidateReadCache(group, path, sessionToken)
    }

    const body = ['GET', 'HEAD'].includes(request.method) ? undefined : await request.arrayBuffer()
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 25000)
    let response: Response
    try {
      response = await fetch(target, { method: request.method, headers, body, redirect: 'manual', cache: 'no-store', signal: controller.signal })
    } finally {
      clearTimeout(timeout)
    }

    const isAuthResponse =
      group === 'r2YmAApr' &&
      ((path[0] === 'auth' && ['login', 'signup', 'secure-login'].includes(path[1] ?? '')) ||
        (path[0] === 'reset' && path[1] === 'magic-link-login'))
    const responseHeaders = new Headers(response.headers)
    for (const header of ['connection', 'content-encoding', 'content-length', 'transfer-encoding', 'set-cookie']) responseHeaders.delete(header)

    if (isAuthResponse && response.ok) {
      const text = await response.text()
      let payload: unknown
      try { payload = text ? JSON.parse(text) : null } catch { payload = null }
      const token = findToken(payload)
      if (token) {
        const safePayload = payload && typeof payload === 'object' ? { ...(withoutTokens(payload) as Record<string, unknown>), authenticated: true } : { authenticated: true }
        const result = NextResponse.json(safePayload, { status: response.status, headers: responseHeaders })
        result.cookies.set(SESSION_COOKIE, '', { ...sessionCookieOptions(request, 0), path: '/api/xano' })
        result.cookies.set(SESSION_COOKIE, token, sessionCookieOptions(request, 60 * 60 * 24 * 30))
        return result
      }
      return NextResponse.json({ message: 'Authentication service did not return a session.' }, { status: 502 })
    }

    if (isRead) {
      const buffer = await response.arrayBuffer()
      if (response.ok) {
        responseHeaders.set('x-madallion-cache', 'miss')
        readCache.set(key, {
          at: Date.now(),
          status: response.status,
          headers: [...responseHeaders.entries()],
          body: buffer,
        })
        pruneReadCache()
      } else if (response.status === 429) {
        const stale = readCache.get(key)
        if (stale && Date.now() - stale.at < STALE_READ_CACHE_MS) {
          const staleHeaders = new Headers(stale.headers)
          staleHeaders.set('x-madallion-cache', 'stale')
          return new NextResponse(stale.body, { status: stale.status, headers: staleHeaders })
        }
      }
      return new NextResponse(buffer, { status: response.status, headers: responseHeaders })
    }

    return new NextResponse(response.body, { status: response.status, headers: responseHeaders })
  } catch (error) {
    return NextResponse.json({ message: error instanceof Error ? error.message : 'Unable to reach the ledger service' }, { status: 502 })
  }
}

export const GET = forward
export const POST = forward
export const PUT = forward
export const PATCH = forward
export const DELETE = forward
export const HEAD = forward

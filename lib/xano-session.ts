import type { NextRequest } from 'next/server'

export const SESSION_COOKIE = 'madallion_xano_session'
export const SESSION_COOKIE_PATH = '/api'

export type XanoSessionUser = {
  id: number | string
  role?: string
  email?: string
  name?: string
  [key: string]: unknown
}

type CachedSession = { at: number; user: XanoSessionUser | null }

const SESSION_CACHE_TTL_MS = 30_000
const sessionCache = new Map<string, CachedSession>()

function authOrigin(): string {
  return (process.env.XANO_AUTH_URL ?? process.env.NEXT_PUBLIC_XANO_AUTH_URL ?? '').trim().replace(/\/+$/, '')
}

function unwrapUser(payload: unknown): XanoSessionUser | null {
  if (!payload || typeof payload !== 'object') return null
  const record = payload as Record<string, unknown>
  const candidate = record.data && typeof record.data === 'object'
    ? (record.data as Record<string, unknown>).user ?? record.data
    : record
  if (!candidate || typeof candidate !== 'object') return null
  const user = candidate as Record<string, unknown>
  if (user.id == null || user.id === '') return null
  return user as XanoSessionUser
}

export function sessionToken(request: NextRequest): string {
  const cookie = request.cookies?.get?.(SESSION_COOKIE)?.value ?? ''
  const bearer = String(request.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '').trim()
  return cookie || bearer
}

export function isSecureRequest(request: NextRequest): boolean {
  const forwarded = String(request.headers.get('x-forwarded-proto') ?? '').split(',')[0].trim().toLowerCase()
  const protocol = forwarded || request.nextUrl.protocol.replace(':', '').toLowerCase()
  return protocol === 'https'
}

export function sessionCookieOptions(request: NextRequest, maxAge: number) {
  return {
    httpOnly: true,
    secure: isSecureRequest(request),
    sameSite: 'lax' as const,
    path: SESSION_COOKIE_PATH,
    maxAge,
  }
}

export function isAdminRole(role: unknown): boolean {
  const value = String(role ?? '').toLowerCase()
  return value === 'admin' || value === 'superadmin'
}

export async function getXanoSessionUser(request: NextRequest): Promise<{ token: string; user: XanoSessionUser } | null> {
  const token = sessionToken(request)
  if (!token) return null

  const cached = sessionCache.get(token)
  if (cached && Date.now() - cached.at < SESSION_CACHE_TTL_MS) {
    return cached.user ? { token, user: cached.user } : null
  }

  const origin = authOrigin()
  if (!origin) return null

  try {
    const response = await fetch(`${origin}/auth/me`, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
      cache: 'no-store',
      signal: AbortSignal.timeout(10_000),
    })
    if (!response.ok) {
      sessionCache.set(token, { at: Date.now(), user: null })
      return null
    }
    const user = unwrapUser(await response.json())
    sessionCache.set(token, { at: Date.now(), user })
    return user ? { token, user } : null
  } catch {
    return null
  }
}

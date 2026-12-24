export const HONEYPOT_FIELD = 'company_website'
export const MIN_HUMAN_DWELL_MS = 1500
export const TURNSTILE_SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? ''

const TURNSTILE_VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify'

export const RATE_LIMITED_PATHS: Record<string, { limit: number; windowMs: number }> = {
  '/api/crypto/create-payment': { limit: 8, windowMs: 60_000 },
  '/api/crypto/verify': { limit: 10, windowMs: 60_000 },
  '/api/crypto/status': { limit: 30, windowMs: 60_000 },
  '/api/security/verify-human': { limit: 10, windowMs: 60_000 },
  '/api/plans': { limit: 30, windowMs: 60_000 },
  '/api/stats': { limit: 30, windowMs: 60_000 },
  '/api/fee-policy': { limit: 30, windowMs: 60_000 },
  '/api/public/settlements': { limit: 30, windowMs: 60_000 },
}

export const PRIVATE_PATH_PREFIXES = [
  '/admin',
  '/dashboard',
  '/api',
  '/login',
  '/register',
  '/forgot-password',
  '/reset-password',
  '/certificates',
  '/preview/certificates',
] as const

export const RATE_LIMIT_BYPASS_PREFIXES = [
  '/api/crypto/webhook',
  '/api/crypto/nowpayments-webhook',
  '/api/cron/',
  '/api/admin/alerts/',
  '/api/telegram/broadcast',
] as const

export const SECURITY_HEADERS: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
}

const BLOCKED_BOT_PATTERNS = [
  /gptbot/i,
  /chatgpt-user/i,
  /ccbot/i,
  /bytespider/i,
  /claudebot/i,
  /anthropic-ai/i,
  /google-extended/i,
  /perplexitybot/i,
  /amazonbot/i,
  /applebot-extended/i,
  /meta-externalagent/i,
  /cohere-ai/i,
  /diffbot/i,
  /omgilibot/i,
  /imagesiftbot/i,
  /semrushbot/i,
  /ahrefsbot/i,
  /mj12bot/i,
  /dotbot/i,
  /petalbot/i,
  /scrapy/i,
  /sqlmap/i,
  /nikto/i,
  /nmap/i,
  /masscan/i,
  /zgrab/i,
  /nuclei/i,
  /dirbuster/i,
  /gobuster/i,
  /wfuzz/i,
  /ffuf/i,
  /acunetix/i,
  /nessus/i,
  /openvas/i,
  /censys/i,
  /shodan/i,
]

type Bucket = { starts: number[]; limit: number; windowMs: number }

const rateLimitBuckets = new Map<string, Bucket>()

export function isPrivatePath(pathname: string): boolean {
  return PRIVATE_PATH_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))
}

export function isRateLimitBypassPath(pathname: string): boolean {
  return RATE_LIMIT_BYPASS_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(prefix))
}

export function isRateLimitedPath(pathname: string): boolean {
  return Boolean(RATE_LIMITED_PATHS[pathname])
}

export function isBlockedBot(userAgent: string | null | undefined): boolean {
  const value = String(userAgent ?? '').trim()
  if (!value) return false
  return BLOCKED_BOT_PATTERNS.some((pattern) => pattern.test(value))
}

export function clientIp(headers: Headers): string {
  const forwarded = headers.get('x-forwarded-for')?.split(',')[0]?.trim()
  return (
    forwarded ||
    headers.get('cf-connecting-ip')?.trim() ||
    headers.get('x-real-ip')?.trim() ||
    'unknown'
  )
}

export function checkRateLimit(
  key: string,
  limit: number,
  windowMs: number,
): { allowed: boolean; remaining: number; retryAfter: number } {
  const now = Date.now()
  const bucket = rateLimitBuckets.get(key) ?? { starts: [], limit, windowMs }
  bucket.starts = bucket.starts.filter((start) => now - start < windowMs)
  bucket.limit = limit
  bucket.windowMs = windowMs
  if (bucket.starts.length >= limit) {
    const retryAfter = Math.max(1, Math.ceil((bucket.starts[0] + windowMs - now) / 1000))
    rateLimitBuckets.set(key, bucket)
    return { allowed: false, remaining: 0, retryAfter }
  }
  bucket.starts.push(now)
  rateLimitBuckets.set(key, bucket)
  return { allowed: true, remaining: Math.max(0, limit - bucket.starts.length), retryAfter: 0 }
}

export async function verifyHumanPayload(
  input: { honeypot?: unknown; startedAt?: unknown; token?: unknown },
  ip?: string,
): Promise<{ ok: boolean; error?: string }> {
  if (String(input.honeypot ?? '').trim()) {
    return { ok: false, error: 'We could not verify this request. Please try again.' }
  }

  const startedAt = Number(input.startedAt)
  if (!Number.isFinite(startedAt) || Date.now() - startedAt < MIN_HUMAN_DWELL_MS) {
    return { ok: false, error: 'Please take a moment to complete the form, then try again.' }
  }

  const secret = String(process.env.TURNSTILE_SECRET_KEY ?? '').trim()
  if (!secret) {
    // Turnstile is optional; the honeypot and dwell-time checks above still apply.
    return { ok: true }
  }

  const token = String(input.token ?? '').trim()
  if (!token) return { ok: false, error: 'Complete the human verification check, then try again.' }

  try {
    const body = new URLSearchParams({ secret, response: token })
    if (ip && ip !== 'unknown') body.set('remoteip', ip)
    const response = await fetch(TURNSTILE_VERIFY_URL, {
      method: 'POST',
      body,
      cache: 'no-store',
      signal: AbortSignal.timeout(8_000),
    })
    const result = await response.json().catch(() => null)
    if (!response.ok || result?.success !== true) {
      return { ok: false, error: 'Human verification failed. Please refresh and try again.' }
    }
    return { ok: true }
  } catch {
    return { ok: false, error: 'Human verification is unavailable right now. Please try again.' }
  }
}

export async function verifyHumanCheck(input: {
  honeypot?: string
  startedAt?: number
  token?: string
}): Promise<{ ok: boolean; error?: string }> {
  try {
    const response = await fetch('/api/security/verify-human', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify(input),
    })
    const body = await response.json().catch(() => null)
    if (!response.ok || body?.ok !== true) {
      return { ok: false, error: body?.error || 'Human verification failed. Please try again.' }
    }
    return { ok: true }
  } catch {
    return { ok: false, error: 'Unable to verify this request. Check your connection and try again.' }
  }
}

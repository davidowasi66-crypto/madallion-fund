import { NextResponse, type NextRequest } from 'next/server'
import {
  RATE_LIMITED_PATHS,
  SECURITY_HEADERS,
  checkRateLimit,
  clientIp,
  isBlockedBot,
  isPrivatePath,
  isRateLimitBypassPath,
  isRateLimitedPath,
} from '@/lib/anti-bot'

const NOINDEX = 'noindex, nofollow, noarchive'

function withSecurityHeaders(response: NextResponse, pathname: string): NextResponse {
  for (const [key, value] of Object.entries(SECURITY_HEADERS)) response.headers.set(key, value)
  if (isPrivatePath(pathname)) response.headers.set('X-Robots-Tag', NOINDEX)
  return response
}

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl
  const bypass = isRateLimitBypassPath(pathname)

  if (!bypass && isBlockedBot(request.headers.get('user-agent'))) {
    return withSecurityHeaders(
      new NextResponse('Forbidden', {
        status: 403,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      }),
      pathname,
    )
  }

  if (!bypass && isRateLimitedPath(pathname)) {
    const rule = RATE_LIMITED_PATHS[pathname]
    const key = `${clientIp(request.headers)}:${pathname}`
    const result = checkRateLimit(key, rule.limit, rule.windowMs)
    if (!result.allowed) {
      return withSecurityHeaders(
        NextResponse.json(
          { error: 'Too many requests. Please wait a moment and try again.' },
          {
            status: 429,
            headers: {
              'Retry-After': String(result.retryAfter),
              'Cache-Control': 'no-store',
            },
          },
        ),
        pathname,
      )
    }
  }

  return withSecurityHeaders(NextResponse.next(), pathname)
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
}

import { NextRequest, NextResponse } from 'next/server'
import { escapeTelegramHtml, publicBaseUrl, sendTelegramMessage } from '@/lib/telegram-broadcast'

const SESSION_COOKIE = 'madallion_xano_session'

function sessionToken(request: NextRequest): string {
  const cookie = request.cookies.get(SESSION_COOKIE)?.value
  if (cookie) return cookie
  return (request.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '').trim()
}

function authBase(): string {
  return String(process.env.XANO_AUTH_URL ?? process.env.NEXT_PUBLIC_XANO_AUTH_URL ?? '').trim().replace(/\/+$/, '')
}

async function isAdmin(token: string): Promise<boolean> {
  const base = authBase()
  if (!base) return false
  const response = await fetch(`${base}/api:r2YmAApr/auth/me`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
  })
  if (!response.ok) return false
  const payload = await response.json().catch(() => null)
  const role = String(
    payload?.role ??
    payload?.user?.role ??
    payload?.data?.role ??
    payload?.data?.user?.role ??
    '',
  ).toLowerCase()
  return role === 'admin' || role === 'superadmin'
}

function shareIntent(url: string, caption: string): string {
  return `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(caption)}`
}

export async function POST(request: NextRequest) {
  const token = sessionToken(request)
  if (!token) return NextResponse.json({ error: 'Admin session required' }, { status: 401 })
  if (!(await isAdmin(token))) return NextResponse.json({ error: 'Admin role required' }, { status: 403 })

  const input = await request.json().catch(() => null) as Record<string, unknown> | null
  const rawUrl = typeof input?.url === 'string' ? input.url.trim() : ''
  const caption = typeof input?.caption === 'string' ? input.caption.trim().slice(0, 1000) : ''
  if (!rawUrl) return NextResponse.json({ error: 'A certificate URL is required' }, { status: 400 })

  let url: URL
  try {
    url = new URL(rawUrl)
  } catch {
    return NextResponse.json({ error: 'Certificate URL is invalid' }, { status: 400 })
  }
  if (url.protocol !== 'https:') return NextResponse.json({ error: 'Certificate URL must use HTTPS' }, { status: 400 })

  const text = [caption ? escapeTelegramHtml(caption) : '', escapeTelegramHtml(url.toString())].filter(Boolean).join('\n')
  const result = await sendTelegramMessage(text, {
    verifyUrl: url.toString(),
    plansUrl: `${publicBaseUrl()}/plans`,
  })
  if (result.mode === 'unconfigured') {
    return NextResponse.json({ ok: false, mode: 'unconfigured', shareUrl: shareIntent(url.toString(), caption) })
  }
  if (!result.ok) {
    return NextResponse.json({ error: result.error ?? 'Telegram broadcast failed' }, { status: 502 })
  }
  return NextResponse.json({ ok: true, mode: 'bot' })
}

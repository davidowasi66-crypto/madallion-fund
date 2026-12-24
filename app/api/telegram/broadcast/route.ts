import { NextRequest, NextResponse } from 'next/server'
import crypto from 'node:crypto'
import { sendTelegramProof, telegramDepositPostsEnabled, type TelegramProofKind } from '@/lib/telegram-broadcast'
import { xanoGroupBase } from '@/lib/xano-server'

const SESSION_COOKIE = 'madallion_xano_session'
const KINDS = new Set<TelegramProofKind>(['withdrawal', 'deposit', 'investment'])

function sessionToken(request: NextRequest): string {
  const cookie = request.cookies.get(SESSION_COOKIE)?.value
  if (cookie) return cookie
  return (request.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '').trim()
}

function authBase(): string {
  try {
    return xanoGroupBase('r2YmAApr')
  } catch {
    return ''
  }
}

async function isAdmin(token: string): Promise<boolean> {
  const base = authBase()
  if (!base) return false
  try {
    const response = await fetch(`${base}/api:r2YmAApr/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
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
  } catch {
    return false
  }
}

function validSecret(value: string): boolean {
  const configured = String(process.env.TELEGRAM_BROADCAST_SECRET ?? '').trim()
  if (!configured || !value) return false
  const left = Buffer.from(value)
  const right = Buffer.from(configured)
  return left.length === right.length && crypto.timingSafeEqual(left, right)
}

export async function POST(request: NextRequest) {
  const headerSecret = request.headers.get('x-telegram-broadcast-secret') ?? ''
  if (!validSecret(headerSecret)) {
    const token = sessionToken(request)
    if (!token) return NextResponse.json({ error: 'Broadcast secret or admin session required' }, { status: 401 })
    if (!(await isAdmin(token))) return NextResponse.json({ error: 'Admin role required' }, { status: 403 })
  }

  const input = await request.json().catch(() => null) as Record<string, unknown> | null
  const rawKind = String(input?.kind ?? 'withdrawal').toLowerCase() as TelegramProofKind
  const kind = KINDS.has(rawKind) ? rawKind : 'withdrawal'
  const amount = Number(input?.amount ?? 0)
  if (!Number.isFinite(amount) || amount <= 0) {
    return NextResponse.json({ error: 'A positive amount is required' }, { status: 400 })
  }
  if (kind === 'deposit' && !telegramDepositPostsEnabled()) {
    return NextResponse.json({ ok: false, mode: 'disabled' })
  }

  const result = await sendTelegramProof({
    kind,
    amount,
    asset: typeof input?.asset === 'string' ? input.asset : undefined,
    network: typeof input?.network === 'string' ? input.network : undefined,
    member: typeof input?.member === 'string' ? input.member : undefined,
    reference: typeof input?.reference === 'string' ? input.reference : undefined,
    txHash: typeof input?.txHash === 'string' ? input.txHash : typeof input?.tx_hash === 'string' ? input.tx_hash : undefined,
    verifyUrl: typeof input?.verifyUrl === 'string' ? input.verifyUrl : undefined,
    plansUrl: typeof input?.plansUrl === 'string' ? input.plansUrl : undefined,
    title: typeof input?.title === 'string' ? input.title : undefined,
    caption: typeof input?.caption === 'string' ? input.caption.slice(0, 1000) : undefined,
  })

  if (result.mode === 'unconfigured') {
    return NextResponse.json({ ok: false, mode: 'unconfigured' })
  }
  if (!result.ok) {
    return NextResponse.json({ error: result.error ?? 'Telegram broadcast failed' }, { status: 502 })
  }
  return NextResponse.json({ ok: true, mode: 'bot' })
}

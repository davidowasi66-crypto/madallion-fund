import { NextResponse } from 'next/server'
import { clientIp, verifyHumanPayload } from '@/lib/anti-bot'

export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}))
  const result = await verifyHumanPayload(
    {
      honeypot: body?.company_website ?? body?.honeypot,
      startedAt: body?.startedAt,
      token: body?.token ?? body?.['cf-turnstile-response'],
    },
    clientIp(request.headers),
  )

  if (!result.ok) {
    return NextResponse.json({ ok: false, error: result.error }, { status: 400 })
  }

  return NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } })
}

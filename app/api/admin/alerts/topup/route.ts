import { NextResponse } from 'next/server'
import adminAlert from '../../../../../admin-alert.js'

const { verifyAdminAlert, storeAdminAlert } = adminAlert

function bad(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status })
}

export async function POST(request: Request) {
  const secret = process.env.ADMIN_ALERT_SECRET
  if (!secret) return bad('ADMIN_ALERT_SECRET is not configured', 500)

  const rawBody = await request.text()
  const signature = request.headers.get('x-admin-alert-signature') ?? ''
  const timestamp = request.headers.get('x-admin-alert-timestamp') ?? ''
  if (!verifyAdminAlert(rawBody, signature, secret, timestamp)) return bad('invalid signature', 401)

  let payload: Record<string, unknown>
  try {
    payload = JSON.parse(rawBody) as Record<string, unknown>
  } catch {
    return bad('invalid JSON')
  }
  if (!payload || typeof payload !== 'object') return bad('invalid payload')
  if (payload.type !== 'withdrawal.queued_for_topup') return bad('unsupported alert type')
  if (payload.requestId == null || payload.userId == null) return bad('requestId and userId are required')
  if (!Number.isFinite(Number(payload.net)) || Number(payload.net) < 0) return bad('net must be a non-negative number')
  if (!Number.isFinite(Number(payload.vaultBalance)) || Number(payload.vaultBalance) < 0) {
    return bad('vaultBalance must be a non-negative number')
  }

  const stored = await storeAdminAlert(payload)
  if (!stored.ok) return NextResponse.json({ error: 'alert storage failed', stored }, { status: 502 })
  return NextResponse.json({ ok: true, stored })
}

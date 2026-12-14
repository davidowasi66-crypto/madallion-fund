import { NextResponse } from 'next/server'
import ordersModule from '../../../../crypto-orders.js'

const { createOrderStore } = ordersModule
const SESSION_COOKIE = 'madallion_xano_session'

function xanoOrigin() {
  return String(process.env.XANO_BASE_URL || '').trim().replace(/\/+$/, '').replace(/\/api:[^/]+$/, '')
}

export async function POST(request) {
  const body = await request.json().catch(() => ({}))
  const orderId = String(body.orderId ?? body.order_id ?? '').trim()
  const txHash = String(body.txHash ?? body.tx_hash ?? body.reference ?? '').trim()
  if (!orderId || !txHash) {
    return NextResponse.json({ error: 'orderId and txHash are required' }, { status: 400 })
  }

  const memberToken = request.cookies.get(SESSION_COOKIE)?.value
    || String(request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '').trim()
  if (!memberToken) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })

  const origin = xanoOrigin()
  if (!origin) return NextResponse.json({ error: 'Xano is not configured' }, { status: 500 })

  const response = await fetch(`${origin}/api:dKuEO75q/payments/verify-deposit`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${memberToken}` },
    body: JSON.stringify({ reference: txHash }),
    cache: 'no-store',
  })
  const text = await response.text()
  let payload = null
  try {
    payload = text ? JSON.parse(text) : null
  } catch {
    payload = text
  }
  if (!response.ok) {
    const message = payload && typeof payload === 'object' ? payload.message || payload.error : payload
    return NextResponse.json({ error: message || 'Verification failed' }, { status: response.status })
  }

  const result = payload?.data && typeof payload.data === 'object' ? payload.data : payload
  const credited = Boolean(
    result?.auto_credit?.credited ||
    result?.verified ||
    result?.auto_credit?.reason === 'already_processed'
  )

  if (credited) {
    const store = createOrderStore()
    const order = await store.getOrder(orderId).catch(() => null)
    await store.updateOrder(orderId, {
      status: 'paid',
      txid_in: txHash,
      ledger_status: result?.auto_credit?.credited ? 'credited' : 'verified',
    }).catch(() => {})

    if (process.env.TELEGRAM_POST_DEPOSITS === 'true') {
      const amount = Number(order?.expected_amount ?? result?.value_coin ?? result?.amount ?? 0)
      if (amount > 0) {
        try {
          const { sendTelegramProof, plansUrl } = await import('../../../../lib/telegram-broadcast')
          await sendTelegramProof({
            kind: 'deposit',
            amount,
            asset: order?.currency ?? 'USDT',
            network: order?.network ?? '',
            reference: orderId,
            txHash,
            plansUrl: plansUrl(),
          })
        } catch (error) {
          console.error('[crypto/verify] telegram broadcast failed', error)
        }
      }
    }
  }

  return NextResponse.json({ ...(result && typeof result === 'object' ? result : {}), credited })
}

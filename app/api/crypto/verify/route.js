import { NextResponse } from 'next/server'
import ordersModule from '../../../../crypto-orders.js'
import adminAlertModule from '../../../../admin-alert.js'
import { getXanoSessionUser, isAdminRole } from '../../../../lib/xano-session'
import { xanoGroupBase } from '../../../../lib/xano-server'

const { createOrderStore } = ordersModule
const { storeAdminAlert } = adminAlertModule

function xanoOrigin() {
  try {
    return xanoGroupBase('dKuEO75q')
  } catch {
    return ''
  }
}

function metadataOf(order) {
  return order?.metadata && typeof order.metadata === 'object' ? order.metadata : {}
}

export async function POST(request) {
  const body = await request.json().catch(() => ({}))
  const orderId = String(body.orderId ?? body.order_id ?? '').trim()
  const txHash = String(body.txHash ?? body.tx_hash ?? body.reference ?? '').trim()
  if (!orderId || !txHash) {
    return NextResponse.json({ error: 'orderId and txHash are required' }, { status: 400 })
  }

  const session = await getXanoSessionUser(request)
  if (!session) return NextResponse.json({ error: 'Sign in to verify a deposit.' }, { status: 401 })

  const store = createOrderStore()
  let order
  try {
    order = await store.getOrder(orderId)
  } catch {
    return NextResponse.json({ error: 'Unable to load this deposit order.' }, { status: 502 })
  }
  if (!order) return NextResponse.json({ error: 'Order not found.' }, { status: 404 })

  const owner = order.user_id != null && String(order.user_id) === String(session.user.id)
  if (!owner && !isAdminRole(session.user.role)) {
    return NextResponse.json({ error: 'Order not found.' }, { status: 404 })
  }

  const status = String(order.status ?? '').toLowerCase()
  const ledgerStatus = String(order.ledger_status ?? '').toLowerCase()
  if (order.txid_in && String(order.txid_in) !== txHash) {
    return NextResponse.json({ error: 'This order already has a different transaction hash.' }, { status: 409 })
  }
  if (status === 'credited' || ledgerStatus === 'credited' || ledgerStatus === 'pending_second_approval') {
    return NextResponse.json({ order_id: orderId, credited: true, already_processed: true })
  }
  if (status === 'paid' && !ledgerStatus) {
    return NextResponse.json({ order_id: orderId, credited: true, already_processed: true })
  }
  if (status === 'cancelled' || status === 'failed') {
    return NextResponse.json({ error: 'This order is no longer open for verification.' }, { status: 409 })
  }

  const metadata = metadataOf(order)
  const provider = String(metadata.provider ?? order.provider ?? '').toLowerCase()
  const expectedAmount = Number(order.expected_amount ?? order.amount ?? body.expectedAmount ?? body.expected_amount ?? 0)
  const network = order.network ? String(order.network) : body.network ? String(body.network) : null
  const asset = String(order.currency ?? body.asset ?? 'USDT')
  if (provider === 'static') {
    const nextMetadata = {
      ...metadata,
      claim_provider: 'static',
      claim_txid: txHash,
      claim_submitted_at: new Date().toISOString(),
      claim_expected_amount: Number.isFinite(expectedAmount) ? expectedAmount : null,
      claim_network: network,
    }
    await store.updateOrder(orderId, {
      status: 'pending',
      txid_in: txHash,
      ledger_status: 'pending_review',
      metadata: nextMetadata,
    }).catch(() => {})
    await storeAdminAlert({
      type: 'deposit.static_claim_review',
      severity: 'warning',
      requestId: orderId,
      userId: session.user.id,
      network,
      asset,
      net: Number.isFinite(expectedAmount) ? expectedAmount : 0,
      txHash,
      message: `Static deposit claim for order ${orderId} requires admin review before credit. Quote: ${Number.isFinite(expectedAmount) ? expectedAmount : 'unknown'} ${asset} on ${network ?? 'unknown network'}.`,
    }).catch(() => {})
    return NextResponse.json({
      order_id: orderId,
      submitted: true,
      credited: false,
      review_required: true,
      message: 'Static deposit claims are queued for admin review before credit.',
    }, { status: 202 })
  }

  const origin = xanoOrigin()
  if (!origin) return NextResponse.json({ error: 'Ledger service is not configured' }, { status: 500 })

  const response = await fetch(`${origin}/api:dKuEO75q/payments/verify-deposit`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.token}` },
    body: JSON.stringify({
      reference: txHash,
      order_id: orderId,
      ...(Number.isFinite(expectedAmount) && expectedAmount > 0 ? { expected_amount: expectedAmount } : {}),
      ...(network ? { network } : {}),
      ...(order.address_in ? { address_in: order.address_in } : {}),
      asset,
      user_id: order.user_id ?? undefined,
    }),
    cache: 'no-store',
    signal: AbortSignal.timeout(15_000),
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
    result?.auto_credit?.reason === 'already_processed'
  )

  if (credited) {
    const valueCoin = result?.value_coin ?? result?.amount ?? null
    await store.updateOrder(orderId, {
      status: 'paid',
      txid_in: txHash,
      ledger_status: result?.auto_credit?.credited ? 'credited' : 'verified',
      ...(valueCoin != null ? { value_coin: valueCoin } : {}),
      paid_at: order.paid_at ?? new Date().toISOString(),
    }).catch(() => {})

    if (result?.auto_credit?.credited && !result?.auto_credit?.requires_second_approver) {
      const amount = Number(order?.expected_amount ?? result?.value_coin ?? result?.amount ?? 0)
      if (amount > 0) {
        try {
          const { sendTelegramProof, plansUrl, telegramDepositPostsEnabled } = await import('../../../../lib/telegram-broadcast')
          if (telegramDepositPostsEnabled()) {
            await sendTelegramProof({
              kind: 'deposit',
              amount,
              asset: order?.currency ?? asset,
              network: order?.network ?? '',
              reference: orderId,
              txHash,
              plansUrl: plansUrl(),
            })
          }
        } catch (error) {
          console.error('[crypto/verify] telegram broadcast failed', error)
        }
      }
    }
  }

  return NextResponse.json({ ...(result && typeof result === 'object' ? result : {}), credited })
}

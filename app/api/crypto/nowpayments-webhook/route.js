import { NextResponse } from 'next/server'
import crypto from 'node:crypto'
import nowpaymentsModule from '../../../../nowpayments-client.js'
import ordersModule from '../../../../crypto-orders.js'
import depositCreditModule from '../../../../xano-deposit-credit.js'

const { getConfig, isPaidStatus, orderSecret, verifyWebhookSignature } = nowpaymentsModule
const { createOrderStore } = ordersModule
const { creditConfirmedDeposit, isXanoAdminConfigured } = depositCreditModule

function safeEqual(left, right) {
  const a = Buffer.from(String(left))
  const b = Buffer.from(String(right))
  return a.length === b.length && crypto.timingSafeEqual(a, b)
}

function metadataOf(order) {
  return order?.metadata && typeof order.metadata === 'object' ? order.metadata : {}
}

export async function POST(request) {
  const rawBody = await request.text()
  const cfg = getConfig()
  if (!cfg.configured) {
    return NextResponse.json({ error: 'Multi-coin checkout is not configured' }, { status: 503 })
  }
  if (!cfg.webhookSecret) {
    return NextResponse.json({ error: 'NOWPAYMENTS_IPN_SECRET is not configured' }, { status: 503 })
  }

  const signature = request.headers.get('x-nowpayments-sig') || request.headers.get('x-nowpayments-signature')
  if (!verifyWebhookSignature(rawBody, signature, cfg.webhookSecret)) {
    return NextResponse.json({ error: 'invalid signature' }, { status: 401 })
  }

  let payload
  try {
    payload = JSON.parse(rawBody)
  } catch {
    return NextResponse.json({ error: 'invalid JSON body' }, { status: 400 })
  }

  const url = new URL(request.url)
  const queryOrderId = url.searchParams.get('order_id') ?? url.searchParams.get('orderId')
  const querySecret = url.searchParams.get('secret')
  const bodyOrderId = payload.order_id ?? payload.orderId
  const orderId = String(queryOrderId ?? bodyOrderId ?? '').trim()
  if (!orderId) return NextResponse.json({ error: 'order_id is required' }, { status: 400 })
  if (bodyOrderId != null && String(bodyOrderId) !== orderId) {
    return NextResponse.json({ error: 'order_id mismatch' }, { status: 400 })
  }
  if (!querySecret || !safeEqual(querySecret, orderSecret(orderId))) {
    return NextResponse.json({ error: 'invalid order secret' }, { status: 401 })
  }

  const store = createOrderStore()
  let order
  try {
    order = await store.getOrder(orderId)
  } catch {
    return NextResponse.json({ error: 'unable to load order' }, { status: 502 })
  }
  if (!order) return NextResponse.json({ error: 'unknown order' }, { status: 404 })

  const metadata = metadataOf(order)
  if (String(metadata.provider ?? '').toLowerCase() !== 'nowpayments') {
    return NextResponse.json({ error: 'order is not a multi-coin order' }, { status: 409 })
  }

  const status = String(payload.payment_status ?? payload.status ?? '').toLowerCase()
  const paymentId = payload.payment_id != null ? String(payload.payment_id) : metadata.payment_id
  const txid = String(
    payload.payin_hash ?? payload.txid ?? payload.tx_hash ?? payload.payment_id ?? metadata.payment_id ?? '',
  ).trim()
  const nextMetadata = {
    ...metadata,
    nowpayments_status: status || null,
    nowpayments_payment_id: paymentId ?? null,
    nowpayments_pay_amount: payload.pay_amount ?? metadata.pay_amount ?? null,
    nowpayments_actually_paid: payload.actually_paid ?? null,
    nowpayments_pay_currency: payload.pay_currency ?? metadata.pay_currency_code ?? null,
    nowpayments_received_at: new Date().toISOString(),
  }

  const ledgerStatus = String(order.ledger_status ?? '').toLowerCase()
  if (String(order.status ?? '').toLowerCase() === 'paid' && ledgerStatus !== 'pending_configuration') {
    return NextResponse.json({ ok: true, already_processed: true })
  }

  if (!isPaidStatus(status)) {
    await store.updateOrder(orderId, {
      status: 'pending',
      ...(txid ? { txid_in: txid } : {}),
      metadata: nextMetadata,
    }).catch(() => {})
    return NextResponse.json({ ok: true, ignored: true, status })
  }

  const expected = Number(order.expected_amount ?? order.amount ?? 0)
  const reported = Number(payload.price_amount ?? payload.actually_paid ?? payload.pay_amount ?? 0)
  const amount = expected > 0 ? expected : reported
  if (!(amount > 0)) {
    return NextResponse.json({ error: 'invalid settlement amount' }, { status: 400 })
  }

  const network = String(metadata.coin_network ?? order.network ?? '').toUpperCase()
  const proofUrl = paymentId ? `https://nowpayments.io/payment/?iid=${encodeURIComponent(paymentId)}` : undefined

  if (!isXanoAdminConfigured()) {
    await store.markPaid(orderId, {
      txid_in: txid || null,
      value_coin: payload.pay_amount ?? null,
      value_forwarded_coin: amount,
      ledger_status: 'pending_configuration',
      metadata: nextMetadata,
    })
    return NextResponse.json({ ok: true, pending_configuration: true })
  }

  let credited
  try {
    credited = await creditConfirmedDeposit({
      userId: order.user_id,
      amount,
      txid,
      network,
      asset: 'USDT',
      orderId,
      maturityAt: order.maturity_at,
      proofUrl,
      depositId: order.deposit_id ?? metadata.deposit_id,
    }, {
      partnerName: 'NOWPayments',
      depositId: order.deposit_id ?? metadata.deposit_id,
      onRecorded: async (depositId) => {
        await store.updateOrder(orderId, {
          deposit_id: depositId,
          metadata: { ...nextMetadata, deposit_id: depositId },
        })
      },
    })
  } catch (error) {
    console.error('[crypto/nowpayments-webhook] ledger credit failed', error)
    return NextResponse.json({ error: 'ledger credit failed' }, { status: 500 })
  }

  const depositId = credited?.deposit_id ?? order.deposit_id ?? metadata.deposit_id ?? null
  await store.markPaid(orderId, {
    txid_in: txid || null,
    value_coin: payload.pay_amount ?? null,
    value_forwarded_coin: amount,
    ledger_status: credited?.requires_second_approver ? 'pending_second_approval' : 'credited',
    ...(depositId != null ? { deposit_id: depositId } : {}),
    metadata: { ...nextMetadata, ...(depositId != null ? { deposit_id: depositId } : {}) },
  })

  const creditedNow = Boolean(credited?.deposit_id) && !credited?.already_processed && !credited?.requires_second_approver
  if (creditedNow) {
    try {
      const { sendTelegramProof, plansUrl, telegramDepositPostsEnabled } = await import('../../../../lib/telegram-broadcast')
      if (telegramDepositPostsEnabled()) {
        await sendTelegramProof({
          kind: 'deposit',
          amount,
          asset: 'USDT',
          network,
          reference: orderId,
          txHash: txid,
          plansUrl: plansUrl(),
        })
      }
    } catch (error) {
      console.error('[crypto/nowpayments-webhook] telegram broadcast failed', error)
    }
  }

  return NextResponse.json({
    ok: true,
    credited,
    ledger_status: credited?.requires_second_approver ? 'pending_second_approval' : 'credited',
  })
}

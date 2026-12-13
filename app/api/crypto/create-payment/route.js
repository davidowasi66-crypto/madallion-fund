import { NextResponse } from 'next/server'
import crypto from 'node:crypto'
import ledgerCore from '../../../../ledger-core.js'
import cryptapiClientModule from '../../../../cryptapi-client.js'
import ordersModule from '../../../../crypto-orders.js'

const { getConfig, cryptapiPayoutAddress } = ledgerCore
const { createCryptApiClient } = cryptapiClientModule
const { createOrderStore } = ordersModule

const NETWORKS = new Set(['BSC', 'BEP20', 'BNB', 'TRON', 'TRC20'])

function webhookSecretFor(orderId) {
  const secret = process.env.CRYPTAPI_WEBHOOK_SECRET
  if (!secret) throw new Error('CRYPTAPI_WEBHOOK_SECRET is not configured')
  return crypto.createHmac('sha256', secret).update(orderId).digest('hex')
}

export async function POST(request) {
  try {
    const body = await request.json().catch(() => ({}))
    const network = String(body.network ?? 'TRC20').toUpperCase()
    const userId = body.userId ?? body.user_id
    const orderId = String(body.orderId ?? body.order_id ?? `ord_${crypto.randomUUID()}`)
    const amount = body.amount != null && body.amount !== '' ? Number(body.amount) : null
    const maturityAt = body.maturityAt ?? body.maturity_at ?? null
    const durationDays = body.durationDays ?? body.duration_days ?? null

    if (!userId) return NextResponse.json({ error: 'userId is required' }, { status: 400 })
    if (!NETWORKS.has(network)) return NextResponse.json({ error: 'unsupported network' }, { status: 400 })
    if (amount != null && !(amount > 0)) {
      return NextResponse.json({ error: 'amount must be positive' }, { status: 400 })
    }

    const origin = new URL(request.url).origin
    const callbackBase = process.env.CRYPTAPI_CALLBACK_URL || `${origin}/api/crypto/webhook`
    const nonce = crypto.randomBytes(16).toString('hex')
    const secret = webhookSecretFor(orderId)
    const callbackUrl = `${callbackBase}${callbackBase.includes('?') ? '&' : '?'}order_id=${encodeURIComponent(orderId)}&secret=${secret}`

    const cfg = getConfig()
    const store = createOrderStore()
    await store.createOrder({
      order_id: orderId,
      user_id: String(userId),
      network,
      currency: 'USDT',
      expected_amount: amount,
      maturity_at: maturityAt,
      duration_days: durationDays,
      nonce,
    })

    const client = createCryptApiClient(cfg)
    let created
    try {
      created = await client.createDepositAddress({
        network,
        userId: String(userId),
        nonce,
        callbackUrl,
        payoutAddress: cryptapiPayoutAddress(cfg, network),
      })
    } catch (error) {
      await store.updateOrder(orderId, {
        status: 'failed',
        error: error instanceof Error ? error.message : String(error),
      }).catch(() => {})
      throw error
    }

    await store.updateOrder(orderId, {
      address_in: created.address_in,
      minimum: created.minimum_transaction_coin,
    })

    return NextResponse.json({
      order_id: orderId,
      network,
      currency: 'USDT',
      address_in: created.address_in,
      address_out: created.address_out,
      minimum: created.minimum_transaction_coin,
      amount,
      order_status: 'pending',
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unable to create payment'
    return NextResponse.json({ error: message }, { status: 502 })
  }
}

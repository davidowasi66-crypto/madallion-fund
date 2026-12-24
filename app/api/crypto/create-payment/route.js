import { NextResponse } from 'next/server'
import crypto from 'node:crypto'
import ledgerCore from '../../../../ledger-core.js'
import { xanoGroupBase } from '../../../../lib/xano-server'
import cryptapiClientModule from '../../../../cryptapi-client.js'
import ordersModule from '../../../../crypto-orders.js'
import nowpaymentsModule from '../../../../nowpayments-client.js'
import { getXanoSessionUser, isAdminRole } from '../../../../lib/xano-session'

const { getConfig, cryptapiPayoutAddress, cryptapiTickerFor } = ledgerCore
const { createCryptApiClient } = cryptapiClientModule
const { createOrderStore } = ordersModule
const { createNowPaymentsClient, orderSecret } = nowpaymentsModule

const NETWORKS = new Set(['BSC', 'BEP20', 'BNB', 'TRON', 'TRC20', 'ERC20', 'POLYGON', 'MATIC', 'POL'])
const ASSETS = new Set(['USDT', 'USDC'])
const ORDER_TTL_MS = 30 * 60 * 1000

function webhookSecretFor(orderId) {
  const secret = process.env.CRYPTAPI_WEBHOOK_SECRET
  if (!secret) throw new Error('CRYPTAPI_WEBHOOK_SECRET is not configured')
  return crypto.createHmac('sha256', secret).update(orderId).digest('hex')
}

const STATIC_MINIMUMS = { BEP20: '10', POLYGON: '5', TRC20: '25' }

const STATIC_NETWORK = {
  BSC: 'BEP20',
  BNB: 'BEP20',
  BEP20: 'BEP20',
  TRON: 'TRC20',
  TRC20: 'TRC20',
  ERC20: 'ERC20',
  POLYGON: 'POLYGON',
  MATIC: 'POLYGON',
  POL: 'POLYGON',
}

function xanoOrigin() {
  try {
    return xanoGroupBase('yYNRHo4K')
  } catch {
    return ''
  }
}

function xanoServiceToken() {
  return String(process.env.XANO_SERVICE_TOKEN || process.env.XANO_ADMIN_TOKEN || '').trim().replace(/^Bearer\s+/i, '')
}

let staticEndpointCache = { at: 0, rows: [] }

async function activeStaticEndpoint(network, asset = 'USDT') {
  const origin = xanoOrigin()
  const token = xanoServiceToken()
  if (!origin || !token) return null
  const now = Date.now()
  if (now - staticEndpointCache.at > 60_000) {
    const res = await fetch(`${origin}/api:yYNRHo4K/admin/payment-endpoints`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
      signal: AbortSignal.timeout(8_000),
    })
    if (!res.ok) return null
    const body = await res.json().catch(() => null)
    const rows = body?.endpoints ?? body?.data?.endpoints ?? body?.items ?? body?.data ?? []
    if (!Array.isArray(rows)) return null
    staticEndpointCache = { at: now, rows }
  }
  return staticEndpointCache.rows.find((row) =>
    String(row?.asset ?? '').toUpperCase() === String(asset).toUpperCase() &&
    String(row?.network ?? '').toUpperCase() === STATIC_NETWORK[network] &&
    String(row?.status ?? '').toLowerCase() === 'active' &&
    Boolean(row?.address)
  ) ?? null
}

function shouldUseStaticFallback(error) {
  const message = error instanceof Error ? error.message : String(error)
  return /verify your domain|payout address for .* is not configured|No CryptAPI ticker configured/i.test(message)
}

export async function POST(request) {
  try {
    const body = await request.json().catch(() => ({}))
    const session = await getXanoSessionUser(request)
    if (!session) {
      return NextResponse.json({ error: 'Sign in to create a deposit order.' }, { status: 401 })
    }
    const requestedUserId = body.userId ?? body.user_id
    const sessionUserId = String(session.user.id)
    if (requestedUserId != null && String(requestedUserId) !== sessionUserId && !isAdminRole(session.user.role)) {
      return NextResponse.json({ error: 'You can only create orders for your own account.' }, { status: 403 })
    }
    const userId = isAdminRole(session.user.role) && requestedUserId != null ? requestedUserId : sessionUserId
    const provider = String(body.provider ?? body.lane ?? 'direct').toLowerCase()
    const network = String(body.network ?? 'BEP20').toUpperCase()
    const asset = String(body.asset ?? body.currency ?? 'USDT').toUpperCase()
    const orderId = String(body.orderId ?? body.order_id ?? `ord_${crypto.randomUUID()}`)
    const amount = body.amount != null && body.amount !== '' ? Number(body.amount) : null
    const maturityAt = body.maturityAt ?? body.maturity_at ?? null
    const durationDays = body.durationDays ?? body.duration_days ?? null
    const expiresAt = new Date(Date.now() + ORDER_TTL_MS).toISOString()

    const multiProvider = ['nowpayments', 'nowpay', 'multi', 'multi-coin'].includes(provider)
    if (!multiProvider && !NETWORKS.has(network)) return NextResponse.json({ error: 'unsupported network' }, { status: 400 })
    if (!ASSETS.has(asset)) return NextResponse.json({ error: 'unsupported asset' }, { status: 400 })
    if (amount != null && !(amount > 0)) {
      return NextResponse.json({ error: 'amount must be positive' }, { status: 400 })
    }

    const cfg = getConfig()
    if (multiProvider) {
      const nowpayments = createNowPaymentsClient()
      if (!nowpayments.configured) {
        return NextResponse.json({ error: 'Multi-coin checkout is not configured yet.' }, { status: 503 })
      }
      if (!(Number(amount) > 0)) {
        return NextResponse.json({ error: 'amount must be positive' }, { status: 400 })
      }
      const payCurrency = body.payCurrency ?? body.pay_currency ?? null
      const coin = body.coin ?? body.payCurrency ?? 'USDC'
      const requestedNetwork = body.network != null ? String(body.network).toUpperCase() : null
      const coinNetwork = body.coinNetwork ?? body.coin_network ?? body.payNetwork ?? body.pay_network ?? requestedNetwork
      const origin = new URL(request.url).origin
      const callbackBase = process.env.NOWPAYMENTS_CALLBACK_URL || `${origin}/api/crypto/nowpayments-webhook`
      const secret = orderSecret(orderId)
      const callbackUrl = `${callbackBase}${callbackBase.includes('?') ? '&' : '?'}order_id=${encodeURIComponent(orderId)}&secret=${secret}`
      const store = createOrderStore()
      const baseMetadata = {
        provider: 'nowpayments',
        coin,
        coin_network: coinNetwork,
        expires_at: expiresAt,
      }
      await store.createOrder({
        order_id: orderId,
        user_id: String(userId),
        network: String(coinNetwork ?? coin).toUpperCase(),
        currency: 'USDT',
        asset: 'USDT',
        expected_amount: amount,
        maturity_at: maturityAt,
        duration_days: durationDays,
        metadata: baseMetadata,
      })

      try {
        const created = await nowpayments.createPayment({
          amount,
          coin,
          network: coinNetwork,
          payCurrency,
          orderId,
          callbackUrl,
          description: `Madallion deposit ${orderId}`,
        })
        const expiryRaw = created.expiredAt
        const expiryNumber = Number(expiryRaw)
        const expiryMs = Number.isFinite(expiryNumber)
          ? expiryNumber > 1e12 ? expiryNumber : expiryNumber * 1000
          : expiryRaw != null ? Date.parse(String(expiryRaw)) : NaN
        const expires = Number.isFinite(expiryMs) && expiryMs > Date.now() ? new Date(expiryMs).toISOString() : expiresAt
        const metadata = {
          ...baseMetadata,
          payment_id: created.paymentId,
          address_in: created.address,
          pay_amount: created.payAmount,
          pay_currency: created.payCurrency,
          pay_currency_code: created.payCurrencyCode,
          payin_extra_id: created.payinExtraId,
          network: created.network,
          coin_network: created.coinNetwork,
          rate: created.rate,
          expires_at: expires,
        }
        await store.updateOrder(orderId, {
          address_in: created.address,
          metadata,
        })
        return NextResponse.json({
          order_id: orderId,
          network: created.network,
          coin_network: created.coinNetwork,
          currency: 'USDT',
          pay_currency: created.payCurrency,
          pay_currency_code: created.payCurrencyCode,
          payin_extra_id: created.payinExtraId,
          pay_amount: created.payAmount,
          rate: created.rate,
          address_in: created.address,
          amount,
          order_status: 'pending',
          provider: 'nowpayments',
          track_id: created.paymentId,
          expires_at: expires,
        })
      } catch (error) {
        await store.updateOrder(orderId, {
          status: 'failed',
          error: error instanceof Error ? error.message : String(error),
        }).catch(() => {})
        throw error
      }
    }

    if (!cryptapiTickerFor(cfg, network, asset)) {
      const endpoint = await activeStaticEndpoint(network, asset).catch(() => null)
      if (!endpoint) {
        return NextResponse.json({ error: `${asset} on ${network} is not enabled for deposits yet.` }, { status: 400 })
      }
    }

    const origin = new URL(request.url).origin
    const callbackBase = process.env.CRYPTAPI_CALLBACK_URL || `${origin}/api/crypto/webhook`
    const nonce = crypto.randomBytes(16).toString('hex')
    const secret = webhookSecretFor(orderId)
    const callbackUrl = `${callbackBase}${callbackBase.includes('?') ? '&' : '?'}order_id=${encodeURIComponent(orderId)}&secret=${secret}`

    const store = createOrderStore()
    await store.createOrder({
      order_id: orderId,
      user_id: String(userId),
      network,
      currency: asset,
      asset,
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
      if (shouldUseStaticFallback(error)) {
        const endpoint = await activeStaticEndpoint(network, asset).catch(() => null)
        if (endpoint) {
          const endpointMin = Number(endpoint.min_amount)
          const minimum = Number.isFinite(endpointMin) && endpointMin > 0
            ? String(endpointMin / 100)
            : STATIC_MINIMUMS[STATIC_NETWORK[network]]
          await store.updateOrder(orderId, {
            status: 'pending',
            address_in: endpoint.address,
            metadata: {
              provider: 'static',
              asset,
              network,
              address_in: endpoint.address,
              instructions: endpoint.instructions ?? null,
              confirmations: endpoint.confirmations ?? null,
              memo: endpoint.memo ?? null,
              expires_at: expiresAt,
            },
          }).catch(() => {})
          return NextResponse.json({
            order_id: orderId,
            network,
            currency: asset,
            address_in: endpoint.address,
            minimum,
            amount,
            order_status: 'pending',
            provider: 'static',
            instructions: endpoint.instructions ?? null,
            confirmations: endpoint.confirmations ?? cfg.cryptapi.confirmations,
            expires_at: expiresAt,
          })
        }
      }
      await store.updateOrder(orderId, {
        status: 'failed',
        error: error instanceof Error ? error.message : String(error),
      }).catch(() => {})
      throw error
    }

    await store.updateOrder(orderId, {
      address_in: created.address_in,
      minimum: created.minimum_transaction_coin,
      metadata: { provider: 'cryptapi', asset, address_in: created.address_in, expires_at: expiresAt },
    })

    return NextResponse.json({
      order_id: orderId,
      network,
      currency: asset,
      address_in: created.address_in,
      address_out: created.address_out,
      minimum: created.minimum_transaction_coin,
      amount,
      order_status: 'pending',
      provider: 'cryptapi',
      confirmations: cfg.cryptapi.confirmations,
      expires_at: expiresAt,
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unable to create payment'
    return NextResponse.json({ error: message }, { status: 502 })
  }
}

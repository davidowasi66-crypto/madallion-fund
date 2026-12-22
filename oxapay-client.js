'use strict'

const crypto = require('node:crypto')

const MULTI_COINS = Object.freeze([
  { coin: 'USDC', label: 'USD Coin', networks: [{ id: 'ETH', label: 'Ethereum' }, { id: 'POL', label: 'Polygon' }, { id: 'BSC', label: 'BNB Chain' }] },
  { coin: 'BTC', label: 'Bitcoin', networks: [{ id: 'BTC', label: 'Bitcoin' }] },
  { coin: 'ETH', label: 'Ethereum', networks: [{ id: 'ETH', label: 'Ethereum' }] },
  { coin: 'SOL', label: 'Solana', networks: [{ id: 'SOL', label: 'Solana' }] },
  { coin: 'TON', label: 'Toncoin', networks: [{ id: 'TON', label: 'TON' }] },
  { coin: 'BNB', label: 'BNB', networks: [{ id: 'BSC', label: 'BNB Chain' }] },
  { coin: 'TRX', label: 'TRON', networks: [{ id: 'TRX', label: 'TRON' }] },
  { coin: 'POL', label: 'Polygon', networks: [{ id: 'POL', label: 'Polygon' }] },
  { coin: 'LTC', label: 'Litecoin', networks: [{ id: 'LTC', label: 'Litecoin' }] },
  { coin: 'DOGE', label: 'Dogecoin', networks: [{ id: 'DOGE', label: 'Dogecoin' }] },
  { coin: 'XRP', label: 'XRP', networks: [{ id: 'XRP', label: 'XRP Ledger' }] },
  { coin: 'BCH', label: 'Bitcoin Cash', networks: [{ id: 'BCH', label: 'Bitcoin Cash' }] },
  { coin: 'SHIB', label: 'Shiba Inu', networks: [{ id: 'ETH', label: 'Ethereum' }] },
  { coin: 'NOT', label: 'Notcoin', networks: [{ id: 'TON', label: 'TON' }] },
  { coin: 'DASH', label: 'Dash', networks: [{ id: 'DASH', label: 'Dash' }] },
])

// Only final settlement states credit the wallet. OxaPay may emit `confirmed`
// and `sending` before funds are actually settled to the merchant.
const PAID_STATUSES = new Set(['paid', 'finished', 'completed'])

function clean(value) {
  return String(value ?? '').trim().replace(/^Bearer\s+/i, '')
}

function getConfig(env = process.env) {
  const apiKey = clean(env.OXAPAY_MERCHANT_API_KEY)
  return {
    apiKey,
    configured: Boolean(apiKey),
    baseUrl: clean(env.OXAPAY_BASE_URL || 'https://api.oxapay.com').replace(/\/+$/, ''),
    sandbox: /^(1|true|yes)$/i.test(clean(env.OXAPAY_SANDBOX)),
    callbackUrl: clean(env.OXAPAY_CALLBACK_URL),
    webhookSecret: clean(env.OXAPAY_WEBHOOK_SECRET) || apiKey,
  }
}

function safeEqual(left, right) {
  const a = Buffer.from(String(left))
  const b = Buffer.from(String(right))
  return a.length === b.length && crypto.timingSafeEqual(a, b)
}

function orderSecret(orderId, env = process.env) {
  const cfg = getConfig(env)
  if (!cfg.webhookSecret) throw new Error('OXAPAY_MERCHANT_API_KEY or OXAPAY_WEBHOOK_SECRET is not configured')
  return crypto.createHmac('sha256', cfg.webhookSecret).update(String(orderId)).digest('hex')
}

/** OxaPay signs the raw callback body with HMAC-SHA512 in the `hmac` header. */
function verifyWebhookSignature(rawBody, signature, secret) {
  if (!rawBody || !signature || !secret) return false
  const value = String(signature).trim()
  const expectedHex = crypto.createHmac('sha512', String(secret)).update(rawBody).digest('hex')
  const expectedBase64 = crypto.createHmac('sha512', String(secret)).update(rawBody).digest('base64')
  return safeEqual(value, expectedHex) || safeEqual(value, expectedBase64)
}

function isPaidStatus(status) {
  return PAID_STATUSES.has(String(status ?? '').trim().toLowerCase())
}

function findCoin(value) {
  const coin = String(value ?? '').trim().toUpperCase()
  return MULTI_COINS.find((item) => item.coin === coin) ?? null
}

function createOxaPayClient(env = process.env) {
  const cfg = getConfig(env)

  async function createWhiteLabelPayment({
    amount,
    payCurrency,
    network,
    orderId,
    callbackUrl,
    description,
    email,
    lifetime = 30,
  }) {
    if (!cfg.configured) throw new Error('OxaPay is not configured')
    const coin = findCoin(payCurrency)
    if (!coin) throw new Error(`Unsupported OxaPay coin: ${payCurrency}`)
    const selectedNetwork = String(network ?? coin.networks[0]?.id ?? '').trim().toUpperCase()
    if (selectedNetwork && !coin.networks.some((item) => item.id === selectedNetwork)) {
      throw new Error(`${coin.coin} is not available on ${selectedNetwork}`)
    }
    if (!(Number(amount) > 0)) throw new Error('OxaPay amount must be positive')
    const callback = callbackUrl || cfg.callbackUrl
    if (!callback) throw new Error('OXAPAY_CALLBACK_URL is not configured')

    const body = {
      amount: Number(amount),
      currency: 'USD',
      pay_currency: coin.coin,
      ...(selectedNetwork ? { network: selectedNetwork } : {}),
      to_currency: 'USDT',
      lifetime: Math.max(5, Math.min(120, Number(lifetime) || 30)),
      fee_paid_by_payer: 1,
      callback_url: callback,
      order_id: orderId,
      description: description || `Madallion deposit ${orderId}`,
      ...(email ? { email } : {}),
      ...(cfg.sandbox ? { sandbox: true } : {}),
    }

    const res = await fetch(`${cfg.baseUrl}/v1/payment/white-label`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', merchant_api_key: cfg.apiKey },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    })
    const payload = await res.json().catch(() => null)
    if (!res.ok || !payload || Number(payload.status) >= 400) {
      const detail = payload?.message || payload?.error?.message || payload?.error || `HTTP ${res.status}`
      throw new Error(`OxaPay payment failed: ${detail}`)
    }
    const data = payload.data && typeof payload.data === 'object' ? payload.data : payload
    if (!data.address) throw new Error('OxaPay did not return a deposit address')
    return {
      trackId: data.track_id != null ? String(data.track_id) : null,
      orderId: data.order_id != null ? String(data.order_id) : orderId,
      address: String(data.address),
      payAmount: data.pay_amount != null ? Number(data.pay_amount) : null,
      payCurrency: String(data.pay_currency ?? coin.coin).toUpperCase(),
      network: String(data.network ?? selectedNetwork).toUpperCase(),
      rate: data.rate != null ? Number(data.rate) : null,
      amount: data.amount != null ? Number(data.amount) : Number(amount),
      currency: String(data.currency ?? 'USD').toUpperCase(),
      qrCode: data.qr_code ?? null,
      expiredAt: data.expired_at ?? null,
      raw: data,
    }
  }

  return {
    configured: cfg.configured,
    coins: MULTI_COINS,
    createWhiteLabelPayment,
    verifyWebhook: (rawBody, signature) => verifyWebhookSignature(rawBody, signature, cfg.webhookSecret),
    orderSecret: (orderId) => orderSecret(orderId, env),
  }
}

module.exports = {
  MULTI_COINS,
  PAID_STATUSES,
  createOxaPayClient,
  findCoin,
  getConfig,
  isPaidStatus,
  orderSecret,
  verifyWebhookSignature,
}

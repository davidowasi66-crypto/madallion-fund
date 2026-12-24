'use strict'

const crypto = require('node:crypto')

const MULTI_COINS = Object.freeze([
  {
    coin: 'USDT',
    label: 'Tether USD',
    networks: [
      { id: 'TRC20', label: 'TRON', pay_currency: 'usdttrc20' },
      { id: 'BEP20', label: 'BNB Chain', pay_currency: 'usdtbsc' },
      { id: 'ERC20', label: 'Ethereum', pay_currency: 'usdterc20' },
      { id: 'POLYGON', label: 'Polygon', pay_currency: 'usdtpolygon' },
    ],
  },
  {
    coin: 'USDC',
    label: 'USD Coin',
    networks: [
      { id: 'ERC20', label: 'Ethereum', pay_currency: 'usdc' },
      { id: 'POLYGON', label: 'Polygon', pay_currency: 'usdcpolygon' },
      { id: 'BEP20', label: 'BNB Chain', pay_currency: 'usdcbsc' },
    ],
  },
  { coin: 'BTC', label: 'Bitcoin', networks: [{ id: 'BTC', label: 'Bitcoin', pay_currency: 'btc' }] },
  { coin: 'ETH', label: 'Ethereum', networks: [{ id: 'ETH', label: 'Ethereum', pay_currency: 'eth' }] },
  { coin: 'SOL', label: 'Solana', networks: [{ id: 'SOL', label: 'Solana', pay_currency: 'sol' }] },
  { coin: 'TON', label: 'Toncoin', networks: [{ id: 'TON', label: 'TON', pay_currency: 'ton' }] },
  { coin: 'BNB', label: 'BNB', networks: [{ id: 'BSC', label: 'BNB Chain', pay_currency: 'bnbbsc' }] },
  { coin: 'TRX', label: 'TRON', networks: [{ id: 'TRX', label: 'TRON', pay_currency: 'trx' }] },
  { coin: 'MATIC', label: 'Polygon', networks: [{ id: 'MATIC', label: 'Polygon', pay_currency: 'matic' }] },
  { coin: 'LTC', label: 'Litecoin', networks: [{ id: 'LTC', label: 'Litecoin', pay_currency: 'ltc' }] },
  { coin: 'DOGE', label: 'Dogecoin', networks: [{ id: 'DOGE', label: 'Dogecoin', pay_currency: 'doge' }] },
  { coin: 'XRP', label: 'XRP', networks: [{ id: 'XRP', label: 'XRP Ledger', pay_currency: 'xrp' }] },
  { coin: 'BCH', label: 'Bitcoin Cash', networks: [{ id: 'BCH', label: 'Bitcoin Cash', pay_currency: 'bch' }] },
  { coin: 'SHIB', label: 'Shiba Inu', networks: [{ id: 'ETH', label: 'Ethereum', pay_currency: 'shib' }] },
  { coin: 'DASH', label: 'Dash', networks: [{ id: 'DASH', label: 'Dash', pay_currency: 'dash' }] },
])

// NOWPayments treats `confirmed` and `sending` as intermediate states. Only
// `finished` means the merchant settlement is complete enough to credit.
const PAID_STATUSES = new Set(['finished'])

function clean(value) {
  return String(value ?? '').trim().replace(/^Bearer\s+/i, '')
}

function getConfig(env = process.env) {
  const apiKey = clean(env.NOWPAYMENTS_API_KEY)
  const ipnSecret = clean(env.NOWPAYMENTS_IPN_SECRET)
  const sandbox = /^(1|true|yes)$/i.test(clean(env.NOWPAYMENTS_SANDBOX))
  return {
    apiKey,
    ipnSecret,
    configured: Boolean(apiKey),
    webhookConfigured: Boolean(ipnSecret),
    sandbox,
    baseUrl: clean(env.NOWPAYMENTS_BASE_URL || (sandbox ? 'https://api-sandbox.nowpayments.io' : 'https://api.nowpayments.io')).replace(/\/+$/, ''),
    callbackUrl: clean(env.NOWPAYMENTS_CALLBACK_URL),
    webhookSecret: ipnSecret || apiKey,
  }
}

function safeEqual(left, right) {
  const a = Buffer.from(String(left))
  const b = Buffer.from(String(right))
  return a.length === b.length && crypto.timingSafeEqual(a, b)
}

function orderSecret(orderId, env = process.env) {
  const cfg = getConfig(env)
  if (!cfg.webhookSecret) throw new Error('NOWPAYMENTS_API_KEY or NOWPAYMENTS_IPN_SECRET is not configured')
  return crypto.createHmac('sha256', cfg.webhookSecret).update(String(orderId)).digest('hex')
}

function sortedValue(value) {
  if (Array.isArray(value)) return value.map(sortedValue)
  if (value && typeof value === 'object') {
    return Object.keys(value).sort().reduce((acc, key) => {
      acc[key] = sortedValue(value[key])
      return acc
    }, {})
  }
  return value
}

function canonicalJson(rawBody) {
  try {
    return JSON.stringify(sortedValue(JSON.parse(rawBody)))
  } catch {
    return String(rawBody ?? '')
  }
}

/** NOWPayments signs the sorted JSON body with HMAC-SHA512 in `x-nowpayments-sig`. */
function verifyWebhookSignature(rawBody, signature, secret) {
  if (!rawBody || !signature || !secret) return false
  const value = String(signature).trim()
  const canonical = canonicalJson(rawBody)
  const expectedHex = crypto.createHmac('sha512', String(secret)).update(canonical).digest('hex')
  const expectedBase64 = crypto.createHmac('sha512', String(secret)).update(canonical).digest('base64')
  return safeEqual(value, expectedHex) || safeEqual(value, expectedBase64)
}

function isPaidStatus(status) {
  return PAID_STATUSES.has(String(status ?? '').trim().toLowerCase())
}

function findCoin(value) {
  const coin = String(value ?? '').trim().toUpperCase()
  return MULTI_COINS.find((item) => item.coin === coin) ?? null
}

const NETWORK_ALIASES = {
  ETH: 'ERC20',
  BSC: 'BEP20',
  BNB: 'BEP20',
  TRON: 'TRC20',
  POL: 'POLYGON',
  MATIC: 'POLYGON',
}

function findPayCurrency(coin, network) {
  const item = findCoin(coin)
  if (!item) return null
  const key = String(network ?? '').trim().toUpperCase()
  const normalized = NETWORK_ALIASES[key] ?? key
  const match = item.networks.find(
    (entry) => entry.id.toUpperCase() === normalized || entry.pay_currency === key.toLowerCase(),
  )
  return match ? { coin: item, network: match } : null
}

function findPayCurrencyCode(value) {
  const code = String(value ?? '').trim().toLowerCase()
  for (const coin of MULTI_COINS) {
    const network = coin.networks.find((entry) => entry.pay_currency === code)
    if (network) return { coin, network }
  }
  return null
}

function createNowPaymentsClient(env = process.env) {
  const cfg = getConfig(env)

  async function createPayment({
    amount,
    coin,
    network,
    payCurrency,
    orderId,
    callbackUrl,
    description,
  }) {
    if (!cfg.configured) throw new Error('NOWPayments is not configured')
    if (!(Number(amount) > 0)) throw new Error('NOWPayments amount must be positive')

    const selected = payCurrency ? findPayCurrencyCode(payCurrency) : findPayCurrency(coin, network)
    if (!selected) throw new Error(`Unsupported NOWPayments pair: ${coin ?? payCurrency}/${network ?? ''}`.trim())
    const callback = callbackUrl || cfg.callbackUrl
    if (!callback) throw new Error('NOWPAYMENTS_CALLBACK_URL is not configured')

    const body = {
      price_amount: Number(amount),
      price_currency: 'usd',
      pay_currency: selected.network.pay_currency,
      ipn_callback_url: callback,
      order_id: orderId,
      order_description: description || `Madallion deposit ${orderId}`,
      fixed_rate: true,
      is_fee_paid_by_user: false,
    }

    const res = await fetch(`${cfg.baseUrl}/v1/payment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': cfg.apiKey },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    })
    const payload = await res.json().catch(() => null)
    if (!res.ok || !payload || Number(payload.statusCode) >= 400) {
      const detail = payload?.message || payload?.error || `HTTP ${res.status}`
      throw new Error(`NOWPayments payment failed: ${detail}`)
    }
    if (!payload.pay_address) throw new Error('NOWPayments did not return a deposit address')

    const payAmount = payload.pay_amount != null ? Number(payload.pay_amount) : null
    const priceAmount = payload.price_amount != null ? Number(payload.price_amount) : Number(amount)
    const rate = payAmount && priceAmount ? priceAmount / payAmount : null
    return {
      paymentId: payload.payment_id != null ? String(payload.payment_id) : null,
      orderId: payload.order_id != null ? String(payload.order_id) : orderId,
      address: String(payload.pay_address),
      payAmount,
      payCurrency: selected.coin.coin,
      payCurrencyCode: selected.network.pay_currency,
      payinExtraId: payload.payin_extra_id != null ? String(payload.payin_extra_id) : null,
      network: selected.network.label,
      coinNetwork: selected.network.id,
      rate,
      amount: priceAmount,
      currency: String(payload.price_currency ?? 'USD').toUpperCase(),
      status: String(payload.payment_status ?? 'waiting').toLowerCase(),
      expiredAt: payload.expiration_estimate_date ?? payload.valid_until ?? payload.expires_at ?? null,
      raw: payload,
    }
  }

  return {
    configured: cfg.configured,
    webhookConfigured: cfg.webhookConfigured,
    coins: MULTI_COINS,
    createPayment,
    verifyWebhook: (rawBody, signature) => verifyWebhookSignature(rawBody, signature, cfg.webhookSecret),
    orderSecret: (orderId) => orderSecret(orderId, env),
  }
}

module.exports = {
  MULTI_COINS,
  PAID_STATUSES,
  canonicalJson,
  createNowPaymentsClient,
  findCoin,
  findPayCurrency,
  findPayCurrencyCode,
  getConfig,
  isPaidStatus,
  orderSecret,
  verifyWebhookSignature,
}

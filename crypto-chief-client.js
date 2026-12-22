'use strict'

const crypto = require('crypto')
const { requireConfig, round6 } = require('./ledger-core')

const SIGNATURE_VERSION = 'CC-HMAC-SHA256-REQ-V1'

/**
 * Crypto Chief request signature.
 * string_to_sign = VERSION \n timestamp \n nonce \n METHOD \n path \n query \n
 *                  merchant \n idempotencyKey \n hex(sha256(body))
 * Header value is `v1=` + lowercase hex HMAC-SHA256(apiKey, string_to_sign).
 * Verified against the documented vector in test-ledger-flow.js.
 */
function signRequest({ apiKey, timestamp, nonce, method, path, query = '', merchant, idempotencyKey = '', body = '' }) {
  const bodyHash = crypto.createHash('sha256').update(body).digest('hex')
  const stringToSign = [
    SIGNATURE_VERSION,
    String(timestamp),
    nonce,
    String(method).toUpperCase(),
    path,
    query,
    merchant,
    idempotencyKey,
    bodyHash,
  ].join('\n')
  const signature = crypto.createHmac('sha256', apiKey).update(stringToSign).digest('hex')
  return `v1=${signature}`
}

function newNonce() {
  return crypto.randomBytes(16).toString('hex')
}

/** Crypto Chief balance payloads vary; normalise to a USDT amount. */
function extractBalance(payload, { chain, contract, coin } = {}) {
  if (payload == null) return 0
  if (typeof payload === 'number') return payload
  if (typeof payload === 'string') return Number(payload) || 0

  const matches = (row) => {
    if (!row) return false
    if (chain && row.chain !== chain) return false
    if (contract && String(row.contract ?? '').toLowerCase() !== String(contract).toLowerCase()) return false
    if (coin && row.coin && String(row.coin).toUpperCase() !== String(coin).toUpperCase()) return false
    return true
  }
  const amountOf = (row) => Number(row?.human_value ?? row?.amount ?? row?.balance ?? row?.value ?? 0) || 0

  if (Array.isArray(payload)) {
    const row = payload.find(matches)
    return row ? amountOf(row) : 0
  }
  if (Array.isArray(payload.coins)) {
    const row = payload.coins.find(
      (item) => matches(item) && (!coin || !item.coin || String(item.coin).toUpperCase() === String(coin).toUpperCase()),
    )
    return row ? amountOf(row) : 0
  }
  if (payload.balance != null) return Number(payload.balance) || 0
  if (Array.isArray(payload.balances)) return extractBalance(payload.balances, { chain, contract, coin })
  if (payload.data != null) return extractBalance(payload.data, { chain, contract, coin })
  return 0
}

function createCryptoChiefClient(cfg, fetchImpl = fetch) {
  const { baseUrl } = cfg.cryptoChief
  const merchant = requireConfig(cfg.cryptoChief.merchantId, 'CRYPTO_CHIEF_MERCHANT_ID')
  const apiKey = requireConfig(cfg.cryptoChief.apiKey, 'CRYPTO_CHIEF_API_KEY')

  async function request(method, path, { query = '', body, idempotencyKey } = {}) {
    const timestamp = Math.floor(Date.now() / 1000)
    const nonce = newNonce()
    const bodyString = body == null ? '' : JSON.stringify(body)
    const signature = signRequest({
      apiKey,
      timestamp,
      nonce,
      method,
      path,
      query,
      merchant,
      idempotencyKey: idempotencyKey ?? '',
      body: bodyString,
    })

    const headers = {
      Merchant: merchant,
      'X-CC-Timestamp': String(timestamp),
      'X-CC-Nonce': nonce,
      'X-CC-Signature': signature,
    }
    if (bodyString) headers['Content-Type'] = 'application/json'
    if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey

    const res = await fetchImpl(`${baseUrl}${path}${query ? `?${query}` : ''}`, {
      signal: AbortSignal.timeout(20_000),
      method,
      headers,
      body: bodyString || undefined,
    })
    const text = await res.text()
    let payload
    try {
      payload = text ? JSON.parse(text) : null
    } catch {
      payload = text
    }
    if (!res.ok) {
      const error = new Error(`Crypto Chief ${method} ${path} failed: ${res.status}`)
      error.status = res.status
      error.payload = payload
      throw error
    }
    return payload
  }

  return {
    request,
    async getBalance({ address, chain, contract, coin = 'USDT' }) {
      const body = { chain, addresses: [address] }
      if (contract) body.contracts = [contract]
      const payload = await request('POST', '/v1/blockchain/wallet/balance', { body })
      return round6(extractBalance(payload, { chain, contract, coin }))
    },
    estimatePayout({ network, coin, amount, toAddress, orderId }) {
      return request('POST', '/v1/payout/estimate', {
        body: { order_id: orderId, amount: String(amount), network, coin, to_address: toAddress },
        idempotencyKey: orderId,
      })
    },
    executePayout({ network, coin, amount, toAddress, orderId }) {
      return request('POST', '/v1/payout/execute', {
        body: { order_id: orderId, amount: String(amount), network, coin, to_address: toAddress },
        idempotencyKey: orderId,
      })
    },
  }
}

module.exports = { signRequest, newNonce, extractBalance, createCryptoChiefClient }

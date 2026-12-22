'use strict'

const crypto = require('crypto')
const { requireConfig, cryptapiTickerFor, cryptapiPayoutAddress, round6 } = require('./ledger-core')

function createCryptApiClient(cfg, fetchImpl = fetch) {
  const baseUrl = cfg.cryptapi.baseUrl

  async function getJson(path) {
    const res = await fetchImpl(`${baseUrl}${path}`, { signal: AbortSignal.timeout(15_000) })
    const text = await res.text()
    let payload
    try {
      payload = text ? JSON.parse(text) : null
    } catch {
      payload = text
    }
    if (!res.ok) {
      const detail = payload && typeof payload === 'object' && payload.error ? payload.error : text
      const safePath = path.split('?')[0]
      throw new Error(`CryptAPI ${safePath} failed: ${res.status}${detail ? `: ${String(detail).slice(0, 300)}` : ''}`)
    }
    if (payload && payload.status === 'error') throw new Error(`CryptAPI error: ${payload.error}`)
    return payload
  }

  return {
    /**
     * Create a per-order deposit address. CryptAPI forwards the payment to the
     * configured cold/hot split (or the network vault) and notifies `callbackUrl`.
     */
    async createDepositAddress({ network, asset = 'USDT', userId, nonce, callbackUrl, payoutAddress }) {
      const ticker = cryptapiTickerFor(cfg, network, asset)
      if (!ticker) throw new Error(`No CryptAPI ticker configured for ${asset} on ${network}`)
      const address = payoutAddress ?? cryptapiPayoutAddress(cfg, network)
      requireConfig(address, `payout address for ${network}`)
      const callback = callbackUrl ?? cfg.cryptapi.callbackUrl
      requireConfig(callback, 'CRYPTAPI_CALLBACK_URL')

      const joiner = callback.includes('?') ? '&' : '?'
      const callbackWithIdentity = `${callback}${joiner}user_id=${encodeURIComponent(userId)}&nonce=${encodeURIComponent(nonce)}`
      const query = [
        `address=${encodeURIComponent(address)}`,
        `callback=${encodeURIComponent(callbackWithIdentity)}`,
        'pending=1',
        `confirmations=${cfg.cryptapi.confirmations}`,
        'post=1',
      ].join('&')

      const payload = await getJson(`/${ticker}/create/?${query}`)
      return {
        address_in: payload.address_in,
        address_out: payload.address_out,
        minimum_transaction_coin: payload.minimum_transaction_coin,
        raw: payload,
      }
    },

    async fetchPublicKey() {
      const payload = await getJson('/pubkey/')
      return payload.pubkey
    },

    /**
     * CryptAPI signs with RSA-SHA256/PKCS1v15. For POST callbacks the raw body
     * is signed; for GET callbacks the full URL is signed. `rawBody` is whichever
     * of those the route received.
     */
    verifyCallback({ rawBody, signatureB64, publicKeyPem }) {
      if (!signatureB64 || !publicKeyPem) return false
      try {
        return crypto.verify(
          'RSA-SHA256',
          Buffer.from(rawBody, 'utf8'),
          publicKeyPem,
          Buffer.from(signatureB64, 'base64'),
        )
      } catch {
        return false
      }
    },
  }
}

function parseCryptApiCallback(payload = {}) {
  const pending = payload.pending
  const confirmed =
    payload.confirmed === true ||
    String(pending) === '0' ||
    payload.result === 'done' ||
    payload.status === 'confirmed'

  return {
    ...payload,
    confirmed,
    valueCoin: round6(payload.value_coin ?? 0),
    valueForwardedCoin: round6(payload.value_forwarded_coin ?? payload.value_coin ?? 0),
    txidIn: payload.txid_in,
    addressIn: payload.address_in,
    nonce: payload.nonce,
  }
}

module.exports = { createCryptApiClient, parseCryptApiCallback }

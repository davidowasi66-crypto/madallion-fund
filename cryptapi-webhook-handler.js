'use strict'

const { getConfig, round6 } = require('./ledger-core')
const { createCryptApiClient, parseCryptApiCallback } = require('./cryptapi-client')
const { creditConfirmedDeposit } = require('./xano-deposit-credit')

/**
 * Handle a CryptAPI callback.
 *
 * Order of checks: signature, nonce ownership, confirmation state, then replay.
 * Only a confirmed, signed, known-nonce callback credits the ledger. The ledger
 * credit sets lock_until from the order's plan maturity.
 */
async function handleCryptApiWebhook({ rawBody, signatureB64, payload, deps = {} }) {
  const cfg = getConfig()
  const cryptapi = deps.cryptapi ?? createCryptApiClient(cfg)
  const callback = parseCryptApiCallback(payload)

  const publicKeyPem = deps.publicKeyPem ?? cfg.cryptapi.publicKey ?? (await cryptapi.fetchPublicKey())
  const valid = deps.verifySignature
    ? deps.verifySignature(rawBody, signatureB64, publicKeyPem)
    : cryptapi.verifyCallback({ rawBody, signatureB64, publicKeyPem })
  if (!valid) {
    return { ok: false, reason: 'invalid_signature', responseText: 'invalid signature' }
  }

  const record = deps.lookupNonce ? await deps.lookupNonce(callback.nonce) : null
  if (!record || !record.user_id) {
    return { ok: false, reason: 'unknown_nonce', responseText: 'unknown nonce' }
  }

  if (!callback.confirmed) {
    return { ok: true, ignored: true, reason: 'not_confirmed', responseText: '*ok*' }
  }

  if (deps.wasProcessed && (await deps.wasProcessed(callback.txidIn))) {
    return { ok: true, ignored: true, reason: 'already_processed', responseText: '*ok*' }
  }

  const amount = round6(callback[cfg.cryptapi.creditField] ?? callback.valueForwardedCoin ?? callback.valueCoin)
  if (!(amount > 0)) {
    return { ok: false, reason: 'non_positive_amount', responseText: 'invalid amount' }
  }

  const credited = await (deps.creditDeposit ?? creditConfirmedDeposit)(
    {
      userId: record.user_id,
      amount,
      txid: callback.txidIn,
      network: record.network,
      asset: record.currency,
      orderId: record.order_id,
      maturityAt: record.maturity_at,
      proofUrl: deps.proofUrl,
    },
    deps.creditDeps ?? {},
  )

  if (deps.markProcessed) await deps.markProcessed(callback.txidIn, credited)
  return { ok: true, status: 'credited', credited, responseText: '*ok*' }
}

module.exports = { handleCryptApiWebhook }

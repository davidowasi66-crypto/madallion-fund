'use strict'

const { getConfig, requireConfig, resolveLockUntil, round6 } = require('./ledger-core')

const DEFAULT_DEPOSIT_PATH = '/api:ledger-api/webhook/deposit'

function createXanoDepositClient(cfg) {
  const base = requireConfig(cfg.xano.baseUrl, 'XANO_BASE_URL').replace(/\/+$/, '')
  const token = requireConfig(cfg.xano.serviceToken, 'XANO_SERVICE_TOKEN')
  const path = process.env.XANO_DEPOSIT_WEBHOOK_PATH || DEFAULT_DEPOSIT_PATH
  return {
    async creditDeposit(payload) {
      const res = await fetch(`${base}${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(payload),
      })
      if (!res.ok) throw new Error(`Xano deposit credit failed: ${res.status}`)
      return res.status === 204 ? null : res.json()
    },
  }
}

/**
 * Credit a confirmed deposit and start its lock window.
 * The lock is set on the user (or tranche) record, not derived later, so a
 * later change to LOCK_PERIOD_DAYS cannot shorten an existing lock.
 */
async function handleDepositWebhook(payload, deps = {}) {
  const cfg = getConfig()
  const now = (deps.now ?? Date.now)()
  const xano = deps.xano ?? createXanoDepositClient(cfg)

  const amount = round6(payload.amount)
  if (!(amount > 0)) throw new Error('deposit amount must be positive')

  const lockUntil = resolveLockUntil(payload, now, cfg.lockDays).toISOString()
  const credited = await xano.creditDeposit({
    ...payload,
    amount,
    lock_until: lockUntil,
    tranche_lock_until: lockUntil,
  })
  return {
    user_id: payload.user_id,
    amount,
    lock_until: lockUntil,
    tranche_lock_until: lockUntil,
    credited,
  }
}

module.exports = { handleDepositWebhook, createXanoDepositClient }

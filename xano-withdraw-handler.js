'use strict'

const { getConfig, requireConfig, round6, computeWithdrawal, buildWithdrawalRows, vaultAddressFor, cryptoChiefNetworkFor, tokenContractFor } = require('./ledger-core')
const { createCryptoChiefClient } = require('./crypto-chief-client')
const { sendAdminAlert, buildTopupAlert } = require('./admin-alert')

// Xano route shapes are assumptions; override with env vars if the workspace differs.
const DEFAULT_PATHS = {
  user: (id) => `/api:ledger-api/users/${encodeURIComponent(String(id))}`,
  withdrawal: '/api:ledger-api/withdrawals',
  treasuryFee: '/api:ledger-api/treasury/fee-retained',
  queue: '/api:ledger-api/withdrawals/queued',
}

function pathsFromEnv() {
  const userTemplate = process.env.XANO_WITHDRAW_USER_PATH || DEFAULT_PATHS.user('{id}')
  return {
    user: (id) => userTemplate.replace('{id}', encodeURIComponent(String(id))),
    withdrawal: process.env.XANO_WITHDRAW_CREATE_PATH || DEFAULT_PATHS.withdrawal,
    treasuryFee: process.env.XANO_WITHDRAW_FEE_PATH || DEFAULT_PATHS.treasuryFee,
    queue: process.env.XANO_WITHDRAW_QUEUE_PATH || DEFAULT_PATHS.queue,
  }
}

function createXanoClient(cfg) {
  const base = requireConfig(cfg.xano.baseUrl, 'XANO_BASE_URL').replace(/\/+$/, '').replace(/\/api:[^/]+$/, '')
  const token = requireConfig(cfg.xano.serviceToken, 'XANO_SERVICE_TOKEN')
  const paths = pathsFromEnv()

  async function call(method, path, body) {
    const res = await fetch(`${base}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: body == null ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    })
    if (!res.ok) throw new Error(`Xano ${method} ${path} failed: ${res.status}`)
    return res.status === 204 ? null : res.json()
  }

  return {
    getUser: (id) => call('GET', paths.user(id)),
    debitAndPostWithdrawal: (payload) => call('POST', paths.withdrawal, payload),
    recordTreasuryFee: (payload) => call('POST', paths.treasuryFee, payload),
    markQueued: (payload) => call('POST', paths.queue, payload),
  }
}

function createAdminAlert(cfg) {
  return async (payload) =>
    sendAdminAlert(buildTopupAlert(payload), {
      ADMIN_ALERT_WEBHOOK: cfg.adminAlertWebhook,
      ADMIN_ALERT_SECRET: process.env.ADMIN_ALERT_SECRET,
      ADMIN_ALERT_TIMEOUT_MS: process.env.ADMIN_ALERT_TIMEOUT_MS,
      APP_URL: process.env.APP_URL,
      NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
      VERCEL_URL: process.env.VERCEL_URL,
    })
}

/**
 * Withdraw `requestedAmount` for a user.
 *
 * The full requested amount leaves the member ledger. On an early withdrawal
 * the statement shows two rows (net payout plus the retained fee), the fee is
 * booked to treasury, and only the net amount is paid out of the vault. The
 * vault liquidity check therefore compares against net, not requested.
 */
async function handleWithdrawRequest(input, deps = {}) {
  const cfg = getConfig()
  const now = (deps.now ?? Date.now)()
  const xano = deps.xano ?? createXanoClient(cfg)
  const cryptoChief = deps.cryptoChief ?? createCryptoChiefClient(cfg)
  const alertAdmin = deps.alertAdmin ?? createAdminAlert(cfg)

  const asset = String(input.currency ?? 'USDT').toUpperCase()
  const network = String(input.network ?? 'BEP20').toUpperCase()
  const vaultAddress = vaultAddressFor(cfg, network)
  const cryptoChiefNetwork = cryptoChiefNetworkFor(cfg, network)
  const contract = tokenContractFor(cfg, network, asset)
  if (deps.cryptoChief == null && (!vaultAddress || !cryptoChiefNetwork || !contract)) {
    return { ok: false, reason: 'rail_not_configured', asset, network }
  }
  const requested = round6(input.requestedAmount)
  if (!(requested > 0)) return { ok: false, reason: 'invalid_amount', requested }
  const user = await xano.getUser(input.userId)
  const available = round6(Number(user.principal_balance ?? 0) + Number(user.accrued_balance ?? 0))
  if (available < requested) {
    return { ok: false, reason: 'insufficient_balance', requested, available }
  }

  const { isEarly, fee, net, slices, shortfall } = computeWithdrawal({
    requestedAmount: requested,
    nowMs: now,
    lockUntil: user.lock_until,
    tranches: user.tranches,
    accrued: user.accrued_balance,
    feeRate: cfg.feeRate,
  })
  if (shortfall > 0) {
    return { ok: false, reason: 'insufficient_balance', requested, available }
  }
  const rows = buildWithdrawalRows(net, fee)
  const vaultBalance = round6(
    await cryptoChief.getBalance({
      address: vaultAddress,
      chain: cryptoChiefNetwork,
      contract,
      coin: asset,
    }),
  )

  await xano.debitAndPostWithdrawal({
    user_id: input.userId,
    request_id: input.requestId,
    currency: asset,
    network,
    destination: input.destination,
    vault_address: vaultAddress,
    requested_amount: requested,
    slices,
    rows,
  })

  if (fee > 0) {
    await xano.recordTreasuryFee({
      currency: asset,
      amount: fee,
      source: 'early_withdrawal_fee',
      reference: input.requestId,
      vault_address: vaultAddress,
    })
  }

  if (vaultBalance < net) {
    await xano.markQueued({
      request_id: input.requestId,
      user_id: input.userId,
      net_payout_amount: net,
      fee_amount: fee,
      vault_address: vaultAddress,
      reason: 'vault_below_net',
    })
    await alertAdmin({ requestId: input.requestId, userId: input.userId, asset, network, net, fee, vaultBalance })
    return { ok: true, status: 'queued_for_topup', isEarly, fee, net, vaultBalance, rows, slices }
  }

  try {
    const payout = await cryptoChief.executePayout({
      network: cryptoChiefNetwork,
      coin: asset,
      amount: net.toString(),
      toAddress: input.destination,
      orderId: input.requestId,
    })
    return { ok: true, status: 'paid', isEarly, fee, net, vaultBalance, payout, rows, slices }
  } catch (error) {
    await xano.markQueued({
      request_id: input.requestId,
      user_id: input.userId,
      net_payout_amount: net,
      fee_amount: fee,
      vault_address: vaultAddress,
      reason: 'payout_failed',
    }).catch(() => {})
    await alertAdmin({ requestId: input.requestId, userId: input.userId, asset, network, net, fee, vaultBalance })
    return {
      ok: false,
      status: 'payout_failed',
      isEarly,
      fee,
      net,
      vaultBalance,
      rows,
      slices,
      error: error instanceof Error ? error.message : String(error),
    }
  }
}

module.exports = { handleWithdrawRequest, createXanoClient, createCryptoChiefClient, DEFAULT_PATHS }

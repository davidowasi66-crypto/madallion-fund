'use strict'

/**
 * Local simulation for the early-withdrawal flow.
 *
 * It exercises the real handlers in xano-withdraw-handler.js and
 * xano-webhook-handler.js. Xano and Crypto Chief are replaced with in-memory
 * fakes: no network calls, no real money. This is required because the point is
 * to verify the math, and hitting production would move funds.
 *
 * The early withdrawal fee is fixed at 5% in ledger-core.js. LOCK_PERIOD_DAYS
 * can come from the environment. Run with `node --env-file=.env test-ledger-flow.js`
 * to use the .env lock value, or plain `node test-ledger-flow.js` for the default.
 */

const assert = require('node:assert/strict')
const crypto = require('node:crypto')
const { getConfig, round6, DAY_MS, EARLY_WITHDRAWAL_FEE_BPS } = require('./ledger-core')
const { handleWithdrawRequest } = require('./xano-withdraw-handler')
const { handleDepositWebhook } = require('./xano-webhook-handler')
const { signRequest } = require('./crypto-chief-client')
const { createCryptApiClient } = require('./cryptapi-client')
const { handleCryptApiWebhook, nonceRecord } = require('./cryptapi-webhook-handler')
const { creditConfirmedDeposit, tokenExpired } = require('./xano-deposit-credit')

const cfg = getConfig()
// A representative plan term. The lock ends at the plan's maturity.
const PLAN_DAYS = 90
const fmt = (n) => Number(n).toFixed(6)
const pct = (r) => `${(r * 100).toFixed(2)}%`

function makeDeps({ principal, accrued = 0, lockUntil, tranches = null, now, vaultBalance }) {
  const state = {
    user: { principal_balance: principal, accrued_balance: accrued, lock_until: lockUntil, tranches },
    rows: [],
    treasury: { fee_retained: 0 },
    queued: null,
    alerts: [],
    payouts: [],
    vaultBalance,
  }
  return {
    state,
    now: () => now,
    xano: {
      async getUser() {
        return { ...state.user }
      },
      async debitAndPostWithdrawal(payload) {
        for (const slice of payload.slices) {
          if (slice.source === 'accrued') {
            state.user.accrued_balance = round6(state.user.accrued_balance - slice.amount)
          } else if (slice.source === 'principal' && slice.tranche_id != null) {
            const tranche = (state.user.tranches || []).find((t) => t.id === slice.tranche_id)
            if (tranche) tranche.amount = round6(tranche.amount - slice.amount)
          } else {
            state.user.principal_balance = round6(state.user.principal_balance - slice.amount)
          }
        }
        if (Array.isArray(state.user.tranches)) {
          state.user.principal_balance = round6(state.user.tranches.reduce((sum, t) => sum + t.amount, 0))
        }
        state.rows.push(...payload.rows)
        return { ok: true }
      },
      async recordTreasuryFee(payload) {
        state.treasury.fee_retained = round6(state.treasury.fee_retained + payload.amount)
      },
      async markQueued(payload) {
        state.queued = payload
      },
    },
    cryptoChief: {
      async getBalance() {
        return state.vaultBalance
      },
      async executePayout(payload) {
        const amount = Number(payload.amount)
        if (state.vaultBalance < amount) throw new Error('vault underfunded')
        state.vaultBalance = round6(state.vaultBalance - amount)
        state.payouts.push(payload)
        return { status: 'paid', amount: payload.amount }
      },
    },
    alertAdmin: async (payload) => {
      state.alerts.push(payload)
    },
  }
}

let failures = 0
const check = (label, cond) => {
  console.log(`  ${cond ? 'PASS' : 'FAIL'}  ${label}`)
  if (!cond) failures += 1
}

function report(name, requested, result, deps) {
  console.log(`\n=== ${name} ===`)
  console.log(`fee rate:             ${pct(cfg.feeRate)}   fallback lock: ${cfg.lockDays} days`)
  console.log(`requested:            ${fmt(requested)}`)
  if (!result.ok) {
    console.log(`REJECTED:             ${result.reason} (available ${fmt(result.available)})`)
    return
  }
  console.log(`is_early:             ${result.isEarly}`)
  console.log(`fee_amount:           ${fmt(result.fee)}`)
  console.log(`net_payout_amount:    ${fmt(result.net)}`)
  console.log(`ledger rows:          ${result.rows.map((r) => `${r.type} ${fmt(r.amount)}`).join(', ')}`)
  console.log(`treasury fee_retained:${fmt(deps.state.treasury.fee_retained)}`)
  console.log(`vault after:          ${fmt(deps.state.vaultBalance)}`)
  console.log(`payout:               ${result.status} ${result.payout ? result.payout.amount : fmt(result.net)}`)
}

async function main() {
  const now = Date.now()

  // 1. Early withdrawal: plan still locked, but early exit is allowed at 5%.
  const early = makeDeps({
    principal: 1000,
    accrued: 20,
    lockUntil: new Date(now + PLAN_DAYS * DAY_MS).toISOString(),
    now,
    vaultBalance: 1000,
  })
  const earlyResult = await handleWithdrawRequest(
    { userId: 'u1', requestedAmount: 500, currency: 'USDT', network: 'TRC20', destination: 'T...', requestId: 'wd-early' },
    early,
  )
  report('EARLY WITHDRAWAL (inside lock, accrued drawn first)', 500, earlyResult, early)
  const expectedFee = round6((500 - 20) * 0.05)
  check('fee bps constant is 500', EARLY_WITHDRAWAL_FEE_BPS === 500)
  check('fee rate is fixed at 5%', cfg.feeRate === 0.05)
  check('is_early is true', earlyResult.isEarly === true)
  check(`fee is ${pct(cfg.feeRate)} of locked principal only`, earlyResult.fee === expectedFee)
  check('net is requested minus fee', earlyResult.net === round6(500 - expectedFee))
  check('accrued slice is fee-free', earlyResult.slices.some((slice) => slice.source === 'accrued' && slice.amount === 20 && slice.fee === 0))
  check('locked principal slice carries the fee', earlyResult.slices.some((slice) => slice.source === 'principal' && slice.amount === 480 && slice.fee === expectedFee))
  check('statement has withdrawal row for -net', early.state.rows.some((r) => r.type === 'withdrawal' && r.amount === -earlyResult.net))
  check('statement has early_withdrawal_fee row for -fee', early.state.rows.some((r) => r.type === 'early_withdrawal_fee' && r.amount === -expectedFee))
  check('rows sum to -requested', round6(early.state.rows.reduce((s, r) => s + r.amount, 0)) === -500)
  check('treasury fee_retained equals fee', early.state.treasury.fee_retained === expectedFee)
  check('payout called with net', early.state.payouts.length === 1 && early.state.payouts[0].amount === earlyResult.net.toString())
  check('payout targets TRON_MAINNET + USDT', early.state.payouts[0].network === 'TRON_MAINNET' && early.state.payouts[0].coin === 'USDT')
  check('payout sends to member destination', early.state.payouts[0].toAddress === 'T...')
  check('vault drops by net only (fee retained)', round6(1000 - early.state.vaultBalance) === earlyResult.net)
  check('status paid', earlyResult.status === 'paid')

  // 1a. Polygon USDC payout uses the Polygon Crypto Chief rail and USDC coin.
  const polygonUsdc = makeDeps({
    principal: 100,
    lockUntil: new Date(now - DAY_MS).toISOString(),
    now,
    vaultBalance: 100,
  })
  const polygonUsdcResult = await handleWithdrawRequest(
    { userId: 'u-polygon', requestedAmount: 50, currency: 'USDC', network: 'POLYGON', destination: '0x000000000000000000000000000000000000dEaD', requestId: 'wd-polygon-usdc' },
    polygonUsdc,
  )
  check('Polygon USDC payout routes to POLYGON_MAINNET + USDC', polygonUsdc.state.payouts[0]?.network === 'POLYGON_MAINNET' && polygonUsdc.state.payouts[0]?.coin === 'USDC')
  check('Polygon USDC payout succeeds', polygonUsdcResult.status === 'paid')

  // 1b. Early withdrawal of accrued interest only: no locked principal, no fee.
  const interestOnly = makeDeps({
    principal: 1000,
    accrued: 20,
    lockUntil: new Date(now + PLAN_DAYS * DAY_MS).toISOString(),
    now,
    vaultBalance: 1000,
  })
  const interestOnlyResult = await handleWithdrawRequest(
    { userId: 'u1b', requestedAmount: 20, currency: 'USDT', network: 'TRC20', destination: 'T...', requestId: 'wd-interest' },
    interestOnly,
  )
  report('EARLY WITHDRAWAL (accrued interest only)', 20, interestOnlyResult, interestOnly)
  check('interest-only withdrawal is not charged', interestOnlyResult.isEarly === false && interestOnlyResult.fee === 0)
  check('interest-only net equals requested', interestOnlyResult.net === 20)
  check('no fee row for interest-only withdrawal', !interestOnly.state.rows.some((r) => r.type === 'early_withdrawal_fee'))
  check('treasury stays 0 for interest-only withdrawal', interestOnly.state.treasury.fee_retained === 0)
  check('accrued balance is reduced', interestOnly.state.user.accrued_balance === 0)

  // 2. Matured withdrawal: lock expired.
  const matured = makeDeps({
    principal: 1000,
    accrued: 20,
    lockUntil: new Date(now - DAY_MS).toISOString(),
    now,
    vaultBalance: 1000,
  })
  const maturedResult = await handleWithdrawRequest(
    { userId: 'u2', requestedAmount: 500, currency: 'USDT', network: 'TRC20', destination: 'T...', requestId: 'wd-matured' },
    matured,
  )
  report('MATURED WITHDRAWAL (lock expired)', 500, maturedResult, matured)
  check('is_early is false', maturedResult.isEarly === false)
  check('fee is 0', maturedResult.fee === 0)
  check('net equals requested', maturedResult.net === 500)
  check('no fee row', !matured.state.rows.some((r) => r.type === 'early_withdrawal_fee'))
  check('treasury fee_retained stays 0', matured.state.treasury.fee_retained === 0)
  check('vault drops by requested', round6(1000 - matured.state.vaultBalance) === 500)
  check('status paid', maturedResult.status === 'paid')

  // 2b. Per-tranche lock: matured tranche is drawn first, fee only on the locked one.
  const tranches = [
    { id: 't1', amount: 300, lock_until: new Date(now - DAY_MS).toISOString() },
    { id: 't2', amount: 300, lock_until: new Date(now + PLAN_DAYS * DAY_MS).toISOString() },
  ]
  const perTranche = makeDeps({ principal: 600, lockUntil: null, tranches, now, vaultBalance: 1000 })
  const perTrancheResult = await handleWithdrawRequest(
    { userId: 'u2b', requestedAmount: 500, currency: 'USDT', network: 'TRC20', destination: 'T...', requestId: 'wd-tranche' },
    perTranche,
  )
  report('PER-TRANCHE LOCK (matured + locked)', 500, perTrancheResult, perTranche)
  check('only the locked slice is charged', perTrancheResult.fee === round6(200 * cfg.feeRate))
  check('net reflects partial fee', perTrancheResult.net === round6(500 - perTrancheResult.fee))
  check('two slices: 300 matured + 200 locked', perTrancheResult.slices.length === 2 && perTrancheResult.slices[0].amount === 300 && perTrancheResult.slices[1].amount === 200)
  check('matured slice has no fee', perTrancheResult.slices[0].isEarly === false && perTrancheResult.slices[0].fee === 0)
  check('locked slice is charged', perTrancheResult.slices[1].isEarly === true && perTrancheResult.slices[1].fee === round6(200 * cfg.feeRate))
  check('tranches decremented', perTranche.state.user.tranches[0].amount === 0 && perTranche.state.user.tranches[1].amount === 100)

  // 3. Guard: cannot withdraw more than principal + accrued.
  const poor = makeDeps({ principal: 100, lockUntil: new Date(now + DAY_MS).toISOString(), now, vaultBalance: 1000 })
  const poorResult = await handleWithdrawRequest(
    { userId: 'u3', requestedAmount: 500, currency: 'USDT', network: 'TRC20', destination: 'T...', requestId: 'wd-poor' },
    poor,
  )
  report('INSUFFICIENT BALANCE GUARD', 500, poorResult, poor)
  check('request rejected', poorResult.ok === false && poorResult.reason === 'insufficient_balance')
  check('no payout executed', poor.state.payouts.length === 0)
  check('no ledger rows written', poor.state.rows.length === 0)

  // 4. Liquidity: vault below net -> queued for top-up, no payout.
  const thin = makeDeps({
    principal: 1000,
    lockUntil: new Date(now + PLAN_DAYS * DAY_MS).toISOString(),
    now,
    vaultBalance: 100,
  })
  const thinResult = await handleWithdrawRequest(
    { userId: 'u4', requestedAmount: 500, currency: 'USDT', network: 'TRC20', destination: 'T...', requestId: 'wd-thin' },
    thin,
  )
  report('VAULT TOP-UP QUEUE', 500, thinResult, thin)
  check('status queued_for_topup', thinResult.status === 'queued_for_topup')
  check('no payout executed', thin.state.payouts.length === 0)
  check('queued row recorded', thin.state.queued != null && thin.state.queued.net_payout_amount === thinResult.net)
  check('admin alert fired', thin.state.alerts.length === 1)
  check('vault unchanged', thin.state.vaultBalance === 100)
  check('member balance is debited before queueing', thin.state.user.principal_balance === 500)
  check('ledger rows written before queueing', thin.state.rows.length > 0)

  // 5. Deposit webhook: lock runs to plan maturity, early exit still allowed.
  const credited = []
  const webhookDeps = {
    now: () => now,
    xano: {
      async creditDeposit(payload) {
        credited.push(payload)
        return { credited: true }
      },
    },
  }
  const planMaturity = new Date(now + PLAN_DAYS * DAY_MS).toISOString()
  const deposit = await handleDepositWebhook(
    { user_id: 'u5', amount: 250, currency: 'USDT', tx_hash: '0xabc', maturity_at: planMaturity },
    webhookDeps,
  )
  console.log(`\n=== DEPOSIT WEBHOOK LOCK ===`)
  console.log(`plan maturity:        ${planMaturity}`)
  console.log(`lock_until:           ${deposit.lock_until}`)
  check('lock_until equals plan maturity', deposit.lock_until === planMaturity)
  check('lock_until persisted to Xano payload', credited[0].lock_until === planMaturity)
  check('tranche_lock_until persisted to Xano payload', credited[0].tranche_lock_until === planMaturity)
  check('deposit amount rounded', credited[0].amount === 250)

  const byDuration = await handleDepositWebhook(
    { user_id: 'u6', amount: 100, currency: 'USDT', duration_days: 45 },
    webhookDeps,
  )
  check('lock_until uses plan duration when provided', byDuration.lock_until === new Date(now + 45 * DAY_MS).toISOString())

  const fallback = await handleDepositWebhook({ user_id: 'u7', amount: 100, currency: 'USDT' }, webhookDeps)
  check('lock_until falls back to LOCK_PERIOD_DAYS', fallback.lock_until === new Date(now + cfg.lockDays * DAY_MS).toISOString())

  // 6. Crypto Chief request signing matches the documented vector.
  const vectorSignature = signRequest({
    apiKey: 'test_api_key_123',
    timestamp: '1789430400',
    nonce: 'fedcba9876543210fedcba9876543210',
    method: 'POST',
    path: '/v1/payout/execute',
    query: '',
    merchant: '3f2a1b4c-5d6e-7f80-9a1b-2c3d4e5f6071',
    idempotencyKey: 'payout-2026-09-15-0001',
    body: '{"order_id":"po-1","amount":"10.5","network":"TRON_MAINNET","coin":"USDT","to_address":"TLa2f6VPqDgRE67v1736s7bJ8Ray5wYjU7"}',
  })
  console.log(`\n=== CRYPTO CHIEF SIGNING ===`)
  check('signature matches documented vector', vectorSignature === 'v1=6c52543f6d69fe9653bc7028356a6ad8c40c5ccdda268a66d4411748355220a1')

  // 7. CryptAPI create address, RSA callback signature, and webhook.
  const tronVault = 'TZ7uikcN7EXv4DPCGSUqBwienWGdmtu1tH'
  let capturedUrl = ''
  const fakeFetch = async (url) => {
    capturedUrl = String(url)
    return {
      ok: true,
      status: 200,
      text: async () =>
        JSON.stringify({
          status: 'success',
          address_in: 'TDepositAddr',
          address_out: tronVault,
          minimum_transaction_coin: '10.0',
        }),
    }
  }
  const cryptapi = createCryptApiClient(cfg, fakeFetch)
  const created = await cryptapi.createDepositAddress({
    network: 'TRC20',
    userId: 'u8',
    nonce: 'nonce-123',
    callbackUrl: 'https://example.com/api/crypto/webhook',
    payoutAddress: tronVault,
  })
  console.log(`\n=== CRYPTAPI CREATE + CALLBACK ===`)
  check('uses trc20/usdt ticker', capturedUrl.includes('/trc20/usdt/create/'))
  check('forwards to Tron vault', capturedUrl.includes(encodeURIComponent(tronVault)))
  check('callback carries user_id + nonce', capturedUrl.includes('user_id%3Du8') && capturedUrl.includes('nonce%3Dnonce-123'))
  check('returns address_in', created.address_in === 'TDepositAddr')

  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 })
  const publicKeyPem = publicKey.export({ type: 'spki', format: 'pem' })
  const callbackBody =
    'uuid=cb-1&address_in=TDepositAddr&txid_in=tx1&value_coin=100&value_forwarded_coin=99&pending=0&nonce=nonce-123'
  const callbackSig = crypto.sign('RSA-SHA256', Buffer.from(callbackBody), privateKey).toString('base64')
  check('valid callback signature verifies', cryptapi.verifyCallback({ rawBody: callbackBody, signatureB64: callbackSig, publicKeyPem }) === true)
  check('tampered callback signature rejected', cryptapi.verifyCallback({ rawBody: `${callbackBody}&x=1`, signatureB64: callbackSig, publicKeyPem }) === false)

  const creditedDeposits = []
  const processed = new Set()
  const callbackPayload = Object.fromEntries(new URLSearchParams(callbackBody))
  const cryptapiWebhookDeps = {
    now: () => now,
    publicKeyPem,
    cryptapi,
    lookupNonce: (nonce) =>
      nonce === 'nonce-123' ? { user_id: 9, network: 'TRC20', maturity_at: planMaturity } : null,
    wasProcessed: (txid) => processed.has(txid),
    markProcessed: (txid) => processed.add(txid),
    creditDeposit: async (input) => {
      creditedDeposits.push(input)
      return { credited: true }
    },
  }
  const webhookResult = await handleCryptApiWebhook({
    rawBody: callbackBody,
    signatureB64: callbackSig,
    payload: callbackPayload,
    deps: cryptapiWebhookDeps,
  })
  check('confirmed callback credits forwarded amount', webhookResult.status === 'credited' && creditedDeposits[0].amount === 99)
  check('deposit lock equals plan maturity', creditedDeposits[0].maturityAt === planMaturity)
  check('webhook responds *ok*', webhookResult.responseText === '*ok*')

  const replay = await handleCryptApiWebhook({
    rawBody: callbackBody,
    signatureB64: callbackSig,
    payload: callbackPayload,
    deps: cryptapiWebhookDeps,
  })
  check('replay is not double-credited', replay.reason === 'already_processed' && creditedDeposits.length === 1)

  let processingMarked = false
  await assert.rejects(
    handleCryptApiWebhook({
      rawBody: callbackBody,
      signatureB64: callbackSig,
      payload: callbackPayload,
      deps: {
        ...cryptapiWebhookDeps,
        wasProcessed: () => false,
        creditDeposit: async () => ({ status: 'processing' }),
        markProcessed: () => { processingMarked = true },
      },
    }),
    /still processing/,
  )
  check('a processing credit is not marked processed', processingMarked === false)

  const badSig = await handleCryptApiWebhook({
    rawBody: `${callbackBody}&x=1`,
    signatureB64: callbackSig,
    payload: callbackPayload,
    deps: cryptapiWebhookDeps,
  })
  check('bad signature is rejected', badSig.ok === false && badSig.reason === 'invalid_signature')

  const pendingBody = 'uuid=cb-2&address_in=TDepositAddr&txid_in=tx2&value_coin=100&value_forwarded_coin=0&pending=1&nonce=nonce-123'
  const pendingSig = crypto.sign('RSA-SHA256', Buffer.from(pendingBody), privateKey).toString('base64')
  const pending = await handleCryptApiWebhook({
    rawBody: pendingBody,
    signatureB64: pendingSig,
    payload: Object.fromEntries(new URLSearchParams(pendingBody)),
    deps: cryptapiWebhookDeps,
  })
  check('pending callback is acknowledged but not credited', pending.ok === true && pending.reason === 'not_confirmed' && creditedDeposits.length === 1)

  // 8. Xano deposit credit records the deposit and approves it so the wallet is credited.
  const xanoCalls = []
  const fakeAdminRequest = async (path, payload) => {
    xanoCalls.push({ path, payload })
    if (path === '/fn_admin_record_deposit') {
      return { data: { success: true, deposit_id: 77, reference: 'dep-77', status: 'pending' } }
    }
    if (path === '/fn_approval_decision') {
      return { data: { success: true, decision: 'approved' } }
    }
    throw new Error(`unexpected ${path}`)
  }
  const credit = await creditConfirmedDeposit(
    { userId: 9, amount: 99, txid: 'tx1', network: 'TRC20', orderId: 'ord1', asset: 'USDC', maturityAt: planMaturity },
    { adminRequest: fakeAdminRequest, adminGet: async () => [] },
  )
  const nonce = nonceRecord(
    { nonce: 'n1', user_id: 9, order_id: 'ord-1', network: 'TRC20', asset: 'usdc', maturity_at: planMaturity },
    'fallback-order',
  )
  check(
    'nonce record keeps the order link and asset',
    nonce.order_id === 'ord-1' && nonce.currency === 'USDC',
  )
  console.log(`\n=== XANO LEDGER CREDIT ===`)
  check(
    'records deposit with user, amount, tx',
    xanoCalls[0].path === '/fn_admin_record_deposit' &&
      xanoCalls[0].payload.p_user_id === 9 &&
      xanoCalls[0].payload.p_amount === 99 &&
      xanoCalls[0].payload.p_currency === 'USD' &&
      xanoCalls[0].payload.p_partner_reference === 'tx1',
  )
  check(
    'approves the recorded deposit',
    xanoCalls[1].path === '/fn_approval_decision' &&
      xanoCalls[1].payload.p_item_id === 77 &&
      xanoCalls[1].payload.p_kind === 'deposit' &&
      xanoCalls[1].payload.p_decision === 'approve',
  )
  check('returns approved credit', credit.status === 'approved' && credit.deposit_id === 77)

  const idempotentCalls = []
  const idempotentAdmin = async (path, payload) => {
    idempotentCalls.push({ path, payload })
    if (path === '/fn_approval_decision') return { data: { success: true, decision: 'approved' } }
    throw new Error(`unexpected ${path}`)
  }
  const reused = await creditConfirmedDeposit(
    { userId: 9, amount: 99, txid: 'tx-existing', network: 'TRC20' },
    {
      adminRequest: idempotentAdmin,
      adminGet: async () => [{ id: 88, partner_reference: 'tx-existing', status: 'pending' }],
    },
  )
  check('reuses a pending deposit with the same txid', reused.deposit_id === 88)
  check('approves the existing deposit instead of recording a duplicate', idempotentCalls.length === 1 && idempotentCalls[0].path === '/fn_approval_decision' && idempotentCalls[0].payload.p_item_id === 88)
  const replayedDeposit = await creditConfirmedDeposit(
    { userId: 9, amount: 99, txid: 'tx-existing', network: 'TRC20' },
    {
      adminRequest: async (path) => { throw new Error(`unexpected ${path}`) },
      adminGet: async () => [{ id: 88, partner_reference: 'tx-existing', status: 'approved' }],
    },
  )
  check('an approved deposit is not credited twice', replayedDeposit.already_processed === true && replayedDeposit.deposit_id === 88)

  const recoveryCalls = []
  let approvalAttempts = 0
  const flakyAdmin = async (path, payload) => {
    recoveryCalls.push({ path, payload })
    if (path === '/fn_admin_record_deposit') {
      return { data: { success: true, deposit_id: 101, reference: 'dep-101', status: 'pending' } }
    }
    if (path === '/fn_approval_decision') {
      approvalAttempts += 1
      if (approvalAttempts === 1) {
        const error = new Error('approval timeout')
        error.status = 502
        throw error
      }
      return { data: { success: true, decision: 'approved' } }
    }
    throw new Error(`unexpected ${path}`)
  }
  let recordedDepositId = null
  await assert.rejects(
    creditConfirmedDeposit(
      { userId: 9, amount: 99, txid: 'tx-flaky', network: 'TRC20', asset: 'USDC' },
      { adminRequest: flakyAdmin, adminGet: async () => [], onRecorded: async (id) => { recordedDepositId = id } },
    ),
    /approval timeout/,
  )
  check('a failed approval leaves a persisted deposit id', recordedDepositId === 101)
  const recovered = await creditConfirmedDeposit(
    { userId: 9, amount: 99, txid: 'tx-flaky', network: 'TRC20', asset: 'USDC' },
    { adminRequest: flakyAdmin, adminGet: async () => [], depositId: recordedDepositId },
  )
  check('retry approves the recorded deposit without recording again', recovered.deposit_id === 101 && recoveryCalls.filter((call) => call.path === '/fn_admin_record_deposit').length === 1)

  await assert.rejects(
    creditConfirmedDeposit(
      { userId: 9, amount: 99, txid: 'tx-lookup-down', network: 'TRC20' },
      { adminRequest: async () => { throw new Error('unexpected record') }, adminGet: async () => { throw new Error('xano unavailable') } },
    ),
    /refusing to record a duplicate/,
  )
  check('lookup failure fails closed instead of recording a duplicate', true)

  const duplicateCalls = []
  const duplicateAdmin = async (path, payload) => {
    duplicateCalls.push({ path, payload })
    if (path === '/fn_admin_record_deposit') {
      const error = new Error('Duplicate partner reference')
      error.status = 409
      throw error
    }
    if (path === '/fn_approval_decision') return { data: { success: true, decision: 'approved' } }
    throw new Error(`unexpected ${path}`)
  }
  const duplicate = await creditConfirmedDeposit(
    { userId: 9, amount: 99, txid: 'tx-duplicate', network: 'TRC20' },
    { adminRequest: duplicateAdmin, adminGet: async () => [{ id: 102, partner_reference: 'tx-duplicate', status: 'pending' }] },
  )
  check('a duplicate-reference response reuses the pending deposit', duplicate.deposit_id === 102 && duplicateCalls.filter((call) => call.path === '/fn_approval_decision').length === 1)

  const uniqueCalls = []
  const uniqueAdmin = async (path) => {
    uniqueCalls.push(path)
    if (path === '/fn_admin_record_deposit') {
      const error = new Error('duplicate key value violates unique constraint "deposits_partner_reference_key"')
      error.status = 500
      throw error
    }
    if (path === '/fn_approval_decision') return { data: { success: true, decision: 'approved' } }
    throw new Error(`unexpected ${path}`)
  }
  const unique = await creditConfirmedDeposit(
    { userId: 9, amount: 99, txid: 'tx-unique', network: 'TRC20' },
    { adminRequest: uniqueAdmin, adminGet: async () => [{ id: 103, partner_reference: 'tx-unique', status: 'pending' }] },
  )
  check('a unique-constraint response reuses the pending deposit', unique.deposit_id === 103 && uniqueCalls.filter((path) => path === '/fn_approval_decision').length === 1)

  let approvedLookupCalls = 0
  const approvedDuplicate = await creditConfirmedDeposit(
    { userId: 9, amount: 99, txid: 'tx-approved-duplicate', network: 'TRC20' },
    {
      adminRequest: async (path) => {
        if (path === '/fn_admin_record_deposit') {
          const error = new Error('duplicate key value violates unique constraint')
          error.status = 500
          throw error
        }
        throw new Error(`unexpected ${path}`)
      },
      adminGet: async () => {
        approvedLookupCalls += 1
        return approvedLookupCalls === 1 ? [] : [{ id: 105, partner_reference: 'tx-approved-duplicate', status: 'approved' }]
      },
    },
  )
  check('an approved duplicate is found after the pending lookup misses', approvedDuplicate.deposit_id === 105 && approvedDuplicate.already_processed === true)

  let processingDepositId = null
  const processingAdmin = async (path) => {
    if (path === '/fn_admin_record_deposit') return { data: { success: true, deposit_id: 104, reference: 'dep-104', status: 'pending' } }
    if (path === '/fn_approval_decision') return { data: { success: true, status: 'processing' } }
    throw new Error(`unexpected ${path}`)
  }
  await assert.rejects(
    creditConfirmedDeposit(
      { userId: 9, amount: 99, txid: 'tx-processing', network: 'TRC20' },
      { adminRequest: processingAdmin, adminGet: async () => [], onRecorded: async (id) => { processingDepositId = id } },
    ),
    (error) => error.status === 202 && error.retryable === true && /still processing/.test(error.message),
  )
  check('a processing approval is not reported as credited', processingDepositId === 104)

  const expiredToken = `x.${Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) - 60 })).toString('base64url')}.x`
  check('expired admin JWTs are detected', tokenExpired(expiredToken) === true)
  check('opaque admin tokens are not treated as expired', tokenExpired('opaque-token') === false)

  console.log(`\n${failures === 0 ? 'ALL CHECKS PASSED' : `${failures} CHECK(S) FAILED`}`)
  process.exit(failures === 0 ? 0 : 1)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})

'use strict'

const { round6 } = require('./ledger-core')

const TOKEN_KEYS = new Set([
  'authtoken',
  'auth_token',
  'authentication_token',
  'authenticationtoken',
  'token',
  'access_token',
])

function firstEnv(...keys) {
  for (const key of keys) {
    const value = process.env[key]
    if (value && String(value).trim()) return String(value).trim()
  }
  return ''
}

function originOf(...keys) {
  const raw = firstEnv(...keys)
  return raw ? raw.replace(/\/+$/, '').replace(/\/api:[^/]+$/, '') : ''
}

function adminOrigin() {
  return originOf('XANO_ADMIN_URL', 'xanoAdminUrl')
}

function authOrigin() {
  return originOf('XANO_AUTH_URL')
}

function tokenExpired(token) {
  const parts = String(token ?? '').split('.')
  if (parts.length !== 3) return false
  try {
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'))
    return Number.isFinite(payload?.exp) && payload.exp * 1000 <= Date.now()
  } catch {
    return false
  }
}

function isXanoAdminConfigured() {
  const direct = firstEnv('XANO_ADMIN_TOKEN', 'XANO_CRON_TOKEN')
  const login =
    firstEnv('XANO_ADMIN_EMAIL', 'XANO_CRON_EMAIL') &&
    firstEnv('XANO_ADMIN_PASSWORD', 'XANO_CRON_PASSWORD')
  return Boolean(adminOrigin() && ((direct && !tokenExpired(direct)) || login))
}

function findToken(value) {
  if (!value || typeof value !== 'object') return undefined
  for (const [key, nested] of Object.entries(value)) {
    if (
      TOKEN_KEYS.has(key.toLowerCase()) &&
      (typeof nested === 'string' || typeof nested === 'number') &&
      String(nested).trim()
    ) {
      return String(nested).trim()
    }
    const found = findToken(nested)
    if (found) return found
  }
  return undefined
}

async function getAdminToken(fetchImpl = fetch) {
  const direct = firstEnv('XANO_ADMIN_TOKEN', 'XANO_CRON_TOKEN').replace(/^Bearer\s+/i, '')
  if (direct && !tokenExpired(direct)) return direct

  const email = firstEnv('XANO_ADMIN_EMAIL', 'XANO_CRON_EMAIL')
  const password = firstEnv('XANO_ADMIN_PASSWORD', 'XANO_CRON_PASSWORD')
  if (!email || !password) {
    throw new Error('Xano admin auth is not configured. Set XANO_ADMIN_TOKEN, or XANO_ADMIN_EMAIL + XANO_ADMIN_PASSWORD.')
  }
  const origin = authOrigin()
  if (!origin) throw new Error('XANO_AUTH_URL is not configured')

  const res = await fetchImpl(`${origin}/api:r2YmAApr/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, username: email, password }),
  })
  const text = await res.text()
  let payload = null
  try {
    payload = text ? JSON.parse(text) : null
  } catch {
    payload = text
  }
  if (!res.ok) throw new Error(`Xano login failed: ${res.status}`)
  const token = findToken(payload)
  if (!token) throw new Error('Xano login did not return a token')
  return token
}

async function defaultAdminGet(path) {
  const origin = adminOrigin()
  if (!origin) throw new Error('XANO_ADMIN_URL is not configured')
  const token = await getAdminToken()
  const res = await fetch(`${origin}/api:yYNRHo4K${path}`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
    signal: AbortSignal.timeout(15_000),
  })
  const text = await res.text()
  let body = null
  try {
    body = text ? JSON.parse(text) : null
  } catch {
    body = text
  }
  if (!res.ok) throw new Error(`Xano ${path} failed: ${res.status}`)
  return body
}

function rowsFrom(value) {
  if (Array.isArray(value)) return value
  const body = unwrap(value)
  for (const candidate of [body.items, body.deposits, body.data, body.rows]) {
    if (Array.isArray(candidate)) return candidate
  }
  return []
}

async function defaultAdminRequest(path, payload) {
  const origin = adminOrigin()
  if (!origin) throw new Error('XANO_ADMIN_URL is not configured')
  const token = await getAdminToken()
  const res = await fetch(`${origin}/api:yYNRHo4K${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(15_000),
  })
  const text = await res.text()
  let body = null
  try {
    body = text ? JSON.parse(text) : null
  } catch {
    body = text
  }
  if (!res.ok) {
    const message = body && typeof body === 'object' ? body.message || body.error : body
    const error = new Error(`Xano ${path} failed: ${res.status}${message ? ` ${message}` : ''}`)
    error.status = res.status
    error.payload = body
    throw error
  }
  return body
}

function unwrap(value) {
  if (!value || typeof value !== 'object') return {}
  return value.data && typeof value.data === 'object' ? value.data : value
}

function explorerUrl(network, txid) {
  if (!txid) return undefined
  const key = String(network ?? '').toUpperCase()
  if (key.includes('TRON') || key === 'TRC20') return `https://tronscan.org/#/transaction/${txid}`
  if (key.includes('BSC') || key === 'BEP20' || key === 'BNB') return `https://bscscan.com/tx/${txid}`
  if (key === 'ERC20' || key.includes('ETH')) return `https://etherscan.io/tx/${txid}`
  if (key === 'POLYGON' || key === 'MATIC' || key === 'POL') return `https://polygonscan.com/tx/${txid}`
  return undefined
}

const APPROVED_DEPOSIT_STATUSES = new Set(['approved', 'credited', 'settled', 'completed', 'paid'])
const REJECTED_DEPOSIT_STATUSES = new Set(['rejected', 'failed', 'cancelled', 'canceled', 'expired'])

async function findDepositByTxid(adminGet, txid, statuses = ['pending']) {
  if (!txid) return null
  for (const status of statuses) {
    const page = await adminGet(`/fn_admin_pending?p_kind=deposits&p_status=${status}&per_page=100`)
    const found = rowsFrom(page).find((row) => {
      const reference = row.partner_reference ?? row.tx_hash ?? row.gateway_ref ?? row.txid
      return reference != null && String(reference) === String(txid)
    })
    if (found) return found
  }
  return null
}

function isDuplicateReferenceError(cause) {
  const text = `${cause?.message ?? ''} ${JSON.stringify(cause?.payload ?? '')}`
  return cause?.status === 409 || /duplicate|unique constraint|already exists/i.test(text)
}

/**
 * Record a confirmed deposit in Xano and approve it so the ledger and member
 * wallet are credited. The caller should persist the returned deposit_id and
 * pass it back on retries so a failure between record and approve cannot create
 * a second deposit.
 */
async function creditConfirmedDeposit(input, deps = {}) {
  const adminRequest = deps.adminRequest ?? defaultAdminRequest
  const adminGet = deps.adminGet ?? defaultAdminGet

  const userId = Number(input.userId)
  if (!Number.isFinite(userId) || userId <= 0) throw new Error(`invalid user id: ${input.userId}`)
  const amount = round6(input.amount)
  if (!(amount > 0)) throw new Error('deposit amount must be positive')
  const asset = String(input.asset ?? 'USDT').trim().toUpperCase() || 'USDT'
  // Ledger wallets are USD-denominated; the original stablecoin stays in the note.
  const currency = asset === 'USDT' || asset === 'USDC' ? 'USD' : asset
  const partnerName = deps.partnerName ?? 'CryptAPI'

  const note = [
    `${partnerName} ${asset} ${input.network ?? ''} deposit`.replace(/\s+/g, ' ').trim(),
    input.orderId ? `order ${input.orderId}` : '',
    input.maturityAt ? `plan maturity ${input.maturityAt}` : '',
  ]
    .filter(Boolean)
    .join('; ')

  const proofUrl = input.proofUrl ?? explorerUrl(input.network, input.txid)
  const channel = deps.channel ?? (firstEnv('CRYPTAPI_DEPOSIT_CHANNEL') || 'other')
  const remember = async (id, record) => {
    if (deps.onRecorded) await deps.onRecorded(id, record)
  }

  let depositId = deps.depositId ?? input.depositId
  let existingStatus = ''
  let recorded = {}

  if (!depositId && input.txid) {
    let existing
    try {
      existing = await findDepositByTxid(adminGet, input.txid)
    } catch (cause) {
      const error = new Error('Unable to check for an existing deposit; refusing to record a duplicate.')
      error.status = 503
      error.cause = cause
      throw error
    }
    if (existing?.id != null) {
      depositId = existing.id
      existingStatus = String(existing.status ?? '').toLowerCase()
      recorded = existing
      await remember(depositId, recorded)
    }
  }

  if (depositId && APPROVED_DEPOSIT_STATUSES.has(existingStatus)) {
    return {
      deposit_id: depositId,
      reference: input.txid,
      status: existingStatus,
      already_processed: true,
    }
  }
  if (depositId && REJECTED_DEPOSIT_STATUSES.has(existingStatus)) {
    throw new Error(`deposit ${depositId} is ${existingStatus}`)
  }

  if (!depositId) {
    try {
      recorded = unwrap(
        await adminRequest('/fn_admin_record_deposit', {
          p_user_id: userId,
          p_amount: amount,
          p_currency: currency,
          p_channel: channel,
          p_partner_name: partnerName,
          ...(input.txid ? { p_partner_reference: input.txid } : {}),
          ...(proofUrl ? { p_proof_url: proofUrl } : {}),
          p_note: note,
        }),
      )
      depositId = recorded.deposit_id ?? recorded.id
    } catch (cause) {
      if (!isDuplicateReferenceError(cause)) throw cause
      let existing = null
      try {
        existing = await findDepositByTxid(adminGet, input.txid, ['pending', 'approved', 'rejected', 'settled'])
      } catch {}
      if (existing?.id == null) {
        const error = new Error('Deposit already exists but could not be resolved; refusing to create a duplicate.')
        error.status = 409
        error.cause = cause
        throw error
      }
      depositId = existing.id
      existingStatus = String(existing.status ?? '').toLowerCase()
      recorded = existing
    }
  }
  if (!depositId) throw new Error('Xano did not return a deposit id')
  await remember(depositId, recorded)

  if (APPROVED_DEPOSIT_STATUSES.has(existingStatus)) {
    return {
      deposit_id: depositId,
      reference: input.txid,
      status: existingStatus,
      already_processed: true,
    }
  }
  if (REJECTED_DEPOSIT_STATUSES.has(existingStatus)) {
    throw new Error(`deposit ${depositId} is ${existingStatus}`)
  }

  if (deps.autoApprove === false) {
    return {
      deposit_id: depositId,
      reference: recorded.reference ?? input.txid,
      status: recorded.status ?? 'pending',
      recorded,
    }
  }

  let approved
  try {
    approved = unwrap(
      await adminRequest('/fn_approval_decision', {
        p_item_id: Number(depositId),
        p_kind: 'deposit',
        p_decision: 'approve',
        p_reason: deps.reason ?? 'CryptAPI confirmed on-chain deposit',
        ...(input.txid ? { p_ref: input.txid } : {}),
      }),
    )
  } catch (cause) {
    if (cause && typeof cause === 'object') {
      cause.deposit_id = depositId
      cause.recorded = recorded
    }
    throw cause
  }

  const approvalStatus = String(approved.status ?? '').toLowerCase()
  if (approved.success === false || approvalStatus === 'processing' || approvalStatus === 'failed') {
    const error = new Error(
      approvalStatus === 'processing'
        ? 'Deposit approval is still processing; retry the webhook.'
        : approved.message || 'Deposit approval did not complete.',
    )
    error.status = approvalStatus === 'processing' ? 202 : 409
    error.retryable = approvalStatus === 'processing'
    error.deposit_id = depositId
    error.recorded = recorded
    error.payload = approved
    throw error
  }

  return {
    deposit_id: depositId,
    reference: recorded.reference ?? input.txid,
    status: approved.decision ?? approved.status ?? 'approved',
    requires_second_approver: Boolean(approved.requires_second_approver),
    recorded,
    approved,
  }
}

module.exports = {
  creditConfirmedDeposit,
  getAdminToken,
  isXanoAdminConfigured,
  explorerUrl,
  tokenExpired,
}

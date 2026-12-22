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

function isXanoAdminConfigured() {
  const direct = firstEnv('XANO_ADMIN_TOKEN', 'XANO_CRON_TOKEN')
  const login =
    firstEnv('XANO_ADMIN_EMAIL', 'XANO_CRON_EMAIL') &&
    firstEnv('XANO_ADMIN_PASSWORD', 'XANO_CRON_PASSWORD')
  return Boolean(adminOrigin() && (direct || login))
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
  const direct = firstEnv('XANO_ADMIN_TOKEN', 'XANO_CRON_TOKEN')
  if (direct) return direct.replace(/^Bearer\s+/i, '')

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

/**
 * Record a confirmed CryptAPI deposit in Xano and approve it so the ledger and
 * member wallet are credited. Uses the existing admin functions:
 *   POST /api:yYNRHo4K/fn_admin_record_deposit
 *   POST /api:yYNRHo4K/fn_approval_decision
 */
async function creditConfirmedDeposit(input, deps = {}) {
  const adminRequest = deps.adminRequest ?? defaultAdminRequest
  const adminGet = deps.adminGet ?? defaultAdminGet

  const userId = Number(input.userId)
  if (!Number.isFinite(userId) || userId <= 0) throw new Error(`invalid user id: ${input.userId}`)
  const amount = round6(input.amount)
  if (!(amount > 0)) throw new Error('deposit amount must be positive')

  const note = [
    `CryptAPI ${input.asset ?? 'USDT'} ${input.network ?? ''} deposit`.replace(/\s+/g, ' ').trim(),
    input.orderId ? `order ${input.orderId}` : '',
    input.maturityAt ? `plan maturity ${input.maturityAt}` : '',
  ]
    .filter(Boolean)
    .join('; ')

  const proofUrl = input.proofUrl ?? explorerUrl(input.network, input.txid)
  const channel = deps.channel ?? (firstEnv('CRYPTAPI_DEPOSIT_CHANNEL') || 'other')

  let depositId = deps.depositId
  let existingStatus = ''
  if (!depositId && input.txid) {
    try {
      const pending = await adminGet('/fn_admin_pending?p_kind=deposits&per_page=100')
      const existing = rowsFrom(pending).find((row) => {
        const reference = row.partner_reference ?? row.tx_hash ?? row.gateway_ref ?? row.txid
        return reference != null && String(reference) === String(input.txid)
      })
      if (existing?.id != null) {
        depositId = existing.id
        existingStatus = String(existing.status ?? '').toLowerCase()
      }
    } catch {
      // Fall through to recording if the lookup is unavailable.
    }
  }
  if (depositId && /approved|credited|settled|completed|paid/.test(existingStatus)) {
    return {
      deposit_id: depositId,
      reference: input.txid,
      status: existingStatus,
      already_processed: true,
    }
  }
  if (depositId && /rejected|failed|cancelled|canceled|expired/.test(existingStatus)) {
    throw new Error(`deposit ${depositId} is ${existingStatus}`)
  }

  let recorded = {}
  if (!depositId) {
    recorded = unwrap(
      await adminRequest('/fn_admin_record_deposit', {
        p_user_id: userId,
        p_amount: amount,
        p_channel: channel,
        p_partner_name: deps.partnerName ?? 'CryptAPI',
        ...(input.txid ? { p_partner_reference: input.txid } : {}),
        ...(proofUrl ? { p_proof_url: proofUrl } : {}),
        p_note: note,
      }),
    )
    depositId = recorded.deposit_id ?? recorded.id
  }
  if (!depositId) throw new Error('Xano did not return a deposit id')

  if (deps.autoApprove === false) {
    return {
      deposit_id: depositId,
      reference: recorded.reference ?? input.txid,
      status: recorded.status ?? 'pending',
      recorded,
    }
  }

  const approved = unwrap(
    await adminRequest('/fn_approval_decision', {
      p_item_id: Number(depositId),
      p_kind: 'deposit',
      p_decision: 'approve',
      p_reason: deps.reason ?? 'CryptAPI confirmed on-chain deposit',
      ...(input.txid ? { p_ref: input.txid } : {}),
    }),
  )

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
}

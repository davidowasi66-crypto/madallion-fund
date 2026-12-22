'use strict'

const memory = new Map()

const TOKEN_KEYS = new Set([
  'authtoken',
  'auth_token',
  'authentication_token',
  'authenticationtoken',
  'token',
  'access_token',
])

let cachedToken = ''

function clean(value) {
  let token = String(value ?? '').trim()
  if (
    (token.startsWith('"') && token.endsWith('"')) ||
    (token.startsWith("'") && token.endsWith("'"))
  ) {
    token = token.slice(1, -1).trim()
  }
  return token.replace(/^Bearer\s+/i, '').trim()
}

function firstEnv(env, ...keys) {
  for (const key of keys) {
    const value = clean(env[key])
    if (value) return value
  }
  return ''
}

function origin(value) {
  return clean(value).replace(/\/+$/, '').replace(/\/api:[^/]+$/, '')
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

function tokenCandidates(env) {
  const seen = new Set()
  const candidates = []
  for (const name of ['XANO_SERVICE_TOKEN', 'XANO_ADMIN_TOKEN', 'XANO_CRON_TOKEN']) {
    const token = clean(env[name])
    if (token && !seen.has(token)) {
      seen.add(token)
      candidates.push([name, token])
    }
  }
  return candidates
}

function loginConfig(env) {
  const email = firstEnv(env, 'XANO_SERVICE_EMAIL', 'XANO_ADMIN_EMAIL', 'XANO_CRON_EMAIL')
  const password = firstEnv(env, 'XANO_SERVICE_PASSWORD', 'XANO_ADMIN_PASSWORD', 'XANO_CRON_PASSWORD')
  if (!email || !password) return null
  const base = origin(env.XANO_AUTH_URL) || origin(env.XANO_BASE_URL)
  if (!base) return null
  return { email, password, url: `${base}/api:r2YmAApr/auth/login` }
}

/**
 * Order persistence for crypto checkouts.
 *
 * The app's database is Xano. When a Xano origin and a usable token are set,
 * orders are written through the configured Xano routes. Outside production an
 * in-memory store keeps local development working; production refuses it unless
 * ALLOW_IN_MEMORY_ORDER_STORE=true is set explicitly.
 */
let memoryWarningEmitted = false

function createOrderStore(env = process.env) {
  const baseUrl = origin(env.XANO_BASE_URL) || origin(env.XANO_LEDGER_URL) || origin(env.XANO_ADMIN_URL)
  const candidates = tokenCandidates(env)
  const login = loginConfig(env)
  const createPath = env.XANO_CRYPTO_ORDER_CREATE_PATH || '/api:ledger-api/crypto-orders'
  const getPath = env.XANO_CRYPTO_ORDER_GET_PATH || '/api:ledger-api/crypto-orders'
  const updatePath = env.XANO_CRYPTO_ORDER_UPDATE_PATH || '/api:ledger-api/crypto-orders/{order_id}/status'
  const useXano = Boolean(baseUrl && (candidates.length || login))

  if (!useXano) {
    const reason = !baseUrl
      ? 'XANO_BASE_URL/XANO_LEDGER_URL/XANO_ADMIN_URL is not set'
      : 'no Xano service/admin token or login credentials are configured'
    if (String(env.NODE_ENV ?? '').toLowerCase() === 'production' && env.ALLOW_IN_MEMORY_ORDER_STORE !== 'true') {
      throw new Error(`Crypto order persistence is not configured (${reason}); refusing to use the in-memory store in production.`)
    }
    if (!memoryWarningEmitted) {
      memoryWarningEmitted = true
      console.warn(`[crypto-orders] ${reason}; using the in-memory order store. Orders are not durable and will be lost on restart.`)
    }
  }

  async function request(method, path, body, token) {
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: body == null ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    })
    if (res.status === 204) return { ok: true, status: res.status, body: null }
    const text = await res.text()
    let payload = null
    try {
      payload = text ? JSON.parse(text) : null
    } catch {
      payload = text
    }
    return { ok: res.ok, status: res.status, body: payload }
  }

  async function loginToken() {
    if (!login) return ''
    const res = await fetch(login.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: login.email, username: login.email, password: login.password }),
      signal: AbortSignal.timeout(15_000),
    })
    const text = await res.text()
    let payload = null
    try {
      payload = text ? JSON.parse(text) : null
    } catch {
      payload = text
    }
    if (!res.ok) throw new Error(`Xano login failed: ${res.status}`)
    return findToken(payload) || ''
  }

  function failure(method, path, status, payload, tried) {
    const detail = payload && typeof payload === 'object' ? payload.message || payload.error : payload
    const suffix = detail ? ` ${detail}` : ''
    const sources = tried.length ? ` (tokens: ${tried.join(', ')})` : ''
    return new Error(`Xano ${method} ${path} failed: ${status}${suffix}${sources}`)
  }

  async function xano(method, path, body) {
    const tried = []
    const tokens = []
    if (cachedToken) tokens.push(['cached', cachedToken])
    for (const [name, token] of candidates) {
      if (!tokens.some(([, value]) => value === token)) tokens.push([name, token])
    }

    for (const [name, token] of tokens) {
      const result = await request(method, path, body, token)
      if (result.ok) {
        cachedToken = token
        return result.body
      }
      if (result.status !== 401) throw failure(method, path, result.status, result.body, tried)
      if (name === 'cached') cachedToken = ''
      tried.push(name)
    }

    if (login) {
      const token = await loginToken()
      if (token) {
        const result = await request(method, path, body, token)
        if (result.ok) {
          cachedToken = token
          return result.body
        }
        if (result.status !== 401) throw failure(method, path, result.status, result.body, tried)
        tried.push('login')
      }
    }

    throw failure(method, path, 401, null, tried)
  }

  async function createOrder(order) {
    const record = {
      ...order,
      asset: order.asset ?? order.currency ?? 'USDT',
      amount: order.amount ?? order.expected_amount ?? null,
      status: 'pending',
      created_at: new Date().toISOString(),
    }
    if (useXano) return xano('POST', createPath, record)
    memory.set(record.order_id, record)
    return record
  }

  async function updateOrder(orderId, patch) {
    if (useXano) {
      const path = updatePath.replace('{order_id}', encodeURIComponent(orderId))
      return xano('POST', path, patch)
    }
    const existing = memory.get(orderId)
    if (!existing) return null
    const updated = { ...existing, ...patch, updated_at: new Date().toISOString() }
    memory.set(orderId, updated)
    return updated
  }

  async function getOrder(orderId) {
    if (useXano) return xano('GET', `${getPath}/${encodeURIComponent(orderId)}`)
    return memory.get(orderId) ?? null
  }

  return {
    mode: useXano ? 'xano' : 'memory',
    createOrder,
    updateOrder,
    getOrder,
    markPaid: (orderId, patch = {}) =>
      updateOrder(orderId, { status: 'paid', paid_at: new Date().toISOString(), ...patch }),
  }
}

module.exports = { createOrderStore }

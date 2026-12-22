'use strict'

const crypto = require('node:crypto')

const DEFAULT_TIMEOUT_MS = 5000
const REPLAY_WINDOW_MS = 5 * 60 * 1000

function signAdminAlert(rawBody, secret) {
  return crypto.createHmac('sha256', secret).update(rawBody).digest('hex')
}

function verifyAdminAlert(rawBody, signature, secret, timestamp, now = Date.now()) {
  if (!secret || !signature || timestamp == null || timestamp === '') return false
  const expected = signAdminAlert(rawBody, secret)
  const left = Buffer.from(String(signature))
  const right = Buffer.from(expected)
  if (left.length !== right.length || !crypto.timingSafeEqual(left, right)) return false
  const ts = Number(timestamp)
  return Number.isFinite(ts) && Math.abs(now - ts) <= REPLAY_WINDOW_MS
}

function resolveAlertUrl(env) {
  const raw = String(env.ADMIN_ALERT_WEBHOOK || '').trim()
  if (!raw) return ''
  if (/^https?:\/\//i.test(raw)) return raw
  const base = String(
    env.APP_URL || env.NEXT_PUBLIC_APP_URL || (env.VERCEL_URL ? `https://${env.VERCEL_URL}` : ''),
  ).trim()
  if (!base) return ''
  return `${base.replace(/\/+$/, '')}${raw.startsWith('/') ? raw : `/${raw}`}`
}

function buildTopupAlert(payload = {}) {
  const asset = payload.asset || 'USDT'
  const net = Number(payload.net ?? 0)
  const vaultBalance = Number(payload.vaultBalance ?? 0)
  const shortfall = Math.max(0, Number((net - vaultBalance).toFixed(6)))
  return {
    type: 'withdrawal.queued_for_topup',
    severity: 'warning',
    created_at: new Date().toISOString(),
    environment: process.env.NODE_ENV || 'development',
    requestId: payload.requestId ?? null,
    userId: payload.userId ?? null,
    network: payload.network ?? null,
    asset,
    net,
    fee: Number(payload.fee ?? 0),
    vaultBalance,
    shortfall,
    message: `Withdrawal ${payload.requestId ?? 'unknown'} queued: vault balance ${vaultBalance} ${asset} is below net payout ${net} ${asset}.`,
  }
}

async function postJson(url, body, headers = {}, fetchImpl = fetch, timeoutMs = DEFAULT_TIMEOUT_MS) {
  const rawBody = typeof body === 'string' ? body : JSON.stringify(body)
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: rawBody,
      signal: controller.signal,
    })
    const text = await response.text().catch(() => '')
    return { ok: response.ok, status: response.status, body: text }
  } finally {
    clearTimeout(timer)
  }
}

async function sendAdminAlert(payload, env = process.env, fetchImpl = fetch) {
  const url = resolveAlertUrl(env)
  if (!url) {
    console.warn('[admin-alert]', JSON.stringify(payload))
    return { ok: false, reason: 'not_configured' }
  }
  const rawBody = JSON.stringify(payload)
  const headers = { 'X-Admin-Alert-Timestamp': String(Date.now()) }
  const secret = String(env.ADMIN_ALERT_SECRET || '')
  if (secret) headers['X-Admin-Alert-Signature'] = signAdminAlert(rawBody, secret)
  const timeoutMs = Number(env.ADMIN_ALERT_TIMEOUT_MS || DEFAULT_TIMEOUT_MS)
  let last = null
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      const result = await postJson(url, rawBody, headers, fetchImpl, timeoutMs)
      if (result.ok) return { ok: true, status: result.status, attempts: attempt }
      last = result
      if (result.status < 500) return { ok: false, status: result.status, attempts: attempt }
    } catch (error) {
      last = { ok: false, error: error instanceof Error ? error.message : String(error) }
    }
    if (attempt === 1) await new Promise((resolve) => setTimeout(resolve, 250))
  }
  console.error('[admin-alert] delivery failed', JSON.stringify(last))
  return { ok: false, ...(last || {}), attempts: 2 }
}

async function storeAdminAlert(payload, env = process.env, fetchImpl = fetch) {
  const base = String(env.XANO_ADMIN_URL || env.xanoAdminUrl || '').trim().replace(/\/+$/, '')
  const token = String(env.XANO_ADMIN_TOKEN || env.XANO_SERVICE_TOKEN || '').trim().replace(/^Bearer\s+/i, '')
  if (!base) return { ok: false, reason: 'xano_admin_url_missing' }
  if (!token) return { ok: false, reason: 'xano_admin_token_missing' }
  const body = {
    event_type: payload.type || 'withdrawal.queued_for_topup',
    provider: payload.provider || (String(payload.type || '').startsWith('deposit.') ? 'cryptapi' : 'crypto_chief'),
    reference: payload.requestId ?? null,
    network: payload.network ?? null,
    asset: payload.asset ?? 'USDT',
    amount: Math.round(Number(payload.net ?? 0) * 100),
    status: 'exception',
    message: payload.message ?? null,
    payload,
  }
  return postJson(
    `${base.replace(/\/api:[^/]+$/, '')}/api:yYNRHo4K/admin/alerts`,
    body,
    { Authorization: `Bearer ${token}` },
    fetchImpl,
    Number(env.ADMIN_ALERT_TIMEOUT_MS || DEFAULT_TIMEOUT_MS),
  )
}

module.exports = {
  signAdminAlert,
  verifyAdminAlert,
  resolveAlertUrl,
  buildTopupAlert,
  sendAdminAlert,
  storeAdminAlert,
  DEFAULT_TIMEOUT_MS,
  REPLAY_WINDOW_MS,
}

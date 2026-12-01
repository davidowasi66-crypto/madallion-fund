#!/usr/bin/env node
/**
 * Publishes each plan's referral reward to Xano as metadata.referral_reward_ngn.
 *
 * The app reads rewards from the plan record only, so nothing shows until a plan
 * carries a value. This script is the one-off write that puts it there.
 *
 *   node scripts/seed-plan-referral-rewards.mjs --rewards scripts/plan-referral-rewards.example.json
 *   node scripts/seed-plan-referral-rewards.mjs --rewards ... --apply
 *
 * Dry run unless --apply is passed. Existing metadata keys are preserved: the
 * PATCH body sends the whole merged metadata object.
 */
import { readFile } from 'node:fs/promises'

const args = process.argv.slice(2)
const has = (name) => args.includes(`--${name}`)
const arg = (name, fallback) => {
  const index = args.indexOf(`--${name}`)
  return index >= 0 && args[index + 1] ? args[index + 1] : fallback
}

const BASE = (arg('base', process.env.XANO_BASE_URL ?? process.env.NEXT_PUBLIC_XANO_BASE_URL ?? 'https://x8ki-letl-twmt.n7.xano.io')).replace(/\/+$/, '')
const REWARDS_FILE = arg('rewards', 'scripts/plan-referral-rewards.example.json')
const METADATA_KEY = arg('key', 'referral_reward_ngn')
const APPLY = has('apply')

const TOKEN_KEYS = new Set(['authtoken', 'auth_token', 'authentication_token', 'authenticationtoken', 'token', 'access_token'])

function findToken(value) {
  if (!value || typeof value !== 'object') return undefined
  for (const [key, nested] of Object.entries(value)) {
    if (TOKEN_KEYS.has(key.toLowerCase()) && String(nested ?? '').trim()) return String(nested).trim()
    const found = findToken(nested)
    if (found) return found
  }
  return undefined
}

async function request(url, { token, method = 'GET', body } = {}) {
  const headers = { Accept: 'application/json' }
  if (token) headers.Authorization = `Bearer ${token}`
  if (body) headers['Content-Type'] = 'application/json'
  const response = await fetch(url, { method, headers, body: body ? JSON.stringify(body) : undefined })
  const text = await response.text()
  let payload = null
  try { payload = text ? JSON.parse(text) : null } catch { payload = text }
  if (!response.ok) throw new Error(`${method} ${url} -> ${response.status} ${typeof payload === 'string' ? payload : JSON.stringify(payload)}`)
  return payload
}

async function serviceToken() {
  const configured = (process.env.XANO_ADMIN_TOKEN ?? process.env.XANO_CRON_TOKEN ?? '').trim()
  if (configured) return configured.replace(/^Bearer\s+/i, '')
  const email = (process.env.XANO_ADMIN_EMAIL ?? process.env.XANO_CRON_EMAIL ?? '').trim()
  const password = process.env.XANO_ADMIN_PASSWORD ?? process.env.XANO_CRON_PASSWORD ?? ''
  if (!email || !password) {
    throw new Error('Set XANO_CRON_TOKEN (or XANO_ADMIN_TOKEN), or XANO_CRON_EMAIL + XANO_CRON_PASSWORD.')
  }
  const payload = await request(`${BASE}/api:r2YmAApr/auth/login`, { method: 'POST', body: { email, password } })
  const token = findToken(payload)
  if (!token) throw new Error('Login succeeded but no token was returned.')
  return token
}

function metadataOf(row) {
  if (row?.metadata && typeof row.metadata === 'object' && !Array.isArray(row.metadata)) return row.metadata
  if (typeof row?.metadata === 'string') {
    try {
      const parsed = JSON.parse(row.metadata)
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}
    } catch { return {} }
  }
  return {}
}

function planRows(payload) {
  const rows = Array.isArray(payload) ? payload : payload?.items ?? payload?.plans ?? payload?.data ?? []
  return Array.isArray(rows) ? rows : []
}

async function main() {
  const desired = JSON.parse(await readFile(REWARDS_FILE, 'utf8'))
  const wanted = new Map(Object.entries(desired).map(([name, amount]) => [name.trim().toLowerCase(), Number(amount)]))
  const token = await serviceToken()
  const rows = planRows(await request(`${BASE}/api:ledger-api/plans?per_page=200`, { token }))
  if (!rows.length) throw new Error('No plans returned. Check that the token can read /api:ledger-api/plans.')

  const pending = []
  const unknown = []
  for (const row of rows) {
    const name = String(row?.name ?? '').trim()
    const amount = wanted.get(name.toLowerCase())
    if (amount === undefined || !Number.isFinite(amount) || amount < 0) { unknown.push(name); continue }
    const metadata = metadataOf(row)
    if (Number(metadata[METADATA_KEY]) === amount) continue
    pending.push({ id: row.id, name, amount, metadata })
  }

  console.log(`Plans: ${rows.length} · to update: ${pending.length} · unmatched: ${unknown.length}${unknown.length ? ` (${unknown.join(', ')})` : ''}`)
  for (const item of pending) {
    console.log(`  ${item.name} (#${item.id}): ${JSON.stringify(metadataOf({ metadata: item.metadata })[METADATA_KEY] ?? null)} -> ${item.amount}`)
  }
  if (!APPLY) {
    console.log('\nDry run. Re-run with --apply to PATCH these plans.')
    return
  }
  for (const item of pending) {
    const body = { metadata: { ...item.metadata, [METADATA_KEY]: item.amount } }
    await request(`${BASE}/api:ledger-api/plans/${item.id}`, { token, method: 'PATCH', body })
    console.log(`  patched ${item.name} (#${item.id})`)
  }
  console.log(`\nUpdated ${pending.length} plan(s). Reload the catalogue to see the rewards.`)
}

main().catch((error) => {
  console.error(`\n${error.message}`)
  process.exit(1)
})

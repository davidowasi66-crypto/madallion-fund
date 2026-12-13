'use strict'

const memory = new Map()

/**
 * Order persistence for crypto checkouts.
 *
 * The app's database is Xano. When XANO_BASE_URL and XANO_SERVICE_TOKEN are set,
 * orders are written through the configured Xano routes. Otherwise an in-memory
 * store is used so local development works without the backend. The in-memory
 * store is per-process and is not durable.
 */
function createOrderStore(env = process.env) {
  const baseUrl = (env.XANO_BASE_URL || '').replace(/\/+$/, '')
  const token = env.XANO_SERVICE_TOKEN || ''
  const createPath = env.XANO_CRYPTO_ORDER_CREATE_PATH || '/api:ledger-api/crypto-orders'
  const getPath = env.XANO_CRYPTO_ORDER_GET_PATH || '/api:ledger-api/crypto-orders'
  const updatePath = env.XANO_CRYPTO_ORDER_UPDATE_PATH || '/api:ledger-api/crypto-orders/{order_id}/status'
  const useXano = Boolean(baseUrl && token)

  async function xano(method, path, body) {
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: body == null ? undefined : JSON.stringify(body),
    })
    if (!res.ok) throw new Error(`Xano ${method} ${path} failed: ${res.status}`)
    return res.status === 204 ? null : res.json()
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

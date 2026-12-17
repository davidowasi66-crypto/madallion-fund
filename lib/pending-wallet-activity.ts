export type PendingDepositOrder = {
  order_id: string
  network: string
  asset: string
  amount: number | null
  status: string
  provider?: string
  user_id?: string
  created_at: number
}

const STORAGE_KEY = 'madallion_pending_deposit_orders'
const MAX_AGE_MS = 6 * 60 * 60 * 1000
const MAX_ORDERS = 10

function read(): PendingDepositOrder[] {
  if (typeof window === 'undefined') return []
  try {
    const parsed = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? '[]')
    if (!Array.isArray(parsed)) return []
    const now = Date.now()
    return parsed
      .filter((row): row is PendingDepositOrder => Boolean(row) && typeof row === 'object' && typeof row.order_id === 'string')
      .filter((row) => Number.isFinite(Number(row.created_at)) && now - Number(row.created_at) < MAX_AGE_MS)
      .slice(0, MAX_ORDERS)
  } catch {
    return []
  }
}

function write(orders: PendingDepositOrder[]) {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(orders.slice(0, MAX_ORDERS)))
  } catch {}
}

export function listPendingDeposits(userId?: string): PendingDepositOrder[] {
  const rows = read()
  return userId ? rows.filter((row) => !row.user_id || row.user_id === userId) : rows
}

export function rememberPendingDeposit(order: Omit<PendingDepositOrder, 'created_at'> & { created_at?: number }): PendingDepositOrder {
  const next: PendingDepositOrder = {
    ...order,
    amount: order.amount == null ? null : Number(order.amount),
    status: order.status || 'pending',
    created_at: order.created_at ?? Date.now(),
  }
  const existing = read().filter((row) => row.order_id !== next.order_id)
  write([next, ...existing])
  return next
}

export function updatePendingDeposit(orderId: string, patch: Partial<Omit<PendingDepositOrder, 'order_id'>>) {
  const next = read().map((row) => (row.order_id === orderId ? { ...row, ...patch } : row))
  write(next)
  return next
}

export function forgetPendingDeposit(orderId: string) {
  write(read().filter((row) => row.order_id !== orderId))
}

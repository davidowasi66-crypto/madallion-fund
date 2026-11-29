import { xanoRequest } from '@/lib/xano-auth'
import { isPendingRoute, toTimestamp } from '@/lib/pending-route'

export type MemberNotification = {
  id: string | number
  title: string
  message: string
  category?: string
  icon?: string
  created_at: number | null
  read: boolean
  action_url?: string
}

function rowsFrom(payload: unknown): Record<string, any>[] {
  if (Array.isArray(payload)) return payload as Record<string, any>[]
  if (!payload || typeof payload !== 'object') return []
  const record = payload as Record<string, any>
  for (const key of ['notifications', 'items', 'data']) {
    const value = key.split('.').reduce<any>((current, part) => current?.[part], record)
    if (Array.isArray(value)) return value
  }
  return []
}

function normalize(row: Record<string, any>, index: number): MemberNotification | null {
  const title = String(row.title ?? row.subject ?? row.heading ?? '').trim()
  const message = String(row.message ?? row.body ?? row.description ?? row.text ?? '').trim()
  if (!title && !message) return null
  return {
    id: row.id ?? row.notification_id ?? index,
    title: title || 'Madallion update',
    message,
    category: row.category ?? row.type ?? row.kind,
    icon: row.icon,
    created_at: toTimestamp(row.created_at ?? row.createdAt ?? row.sent_at ?? row.date),
    read: Boolean(row.read ?? row.is_read ?? row.seen),
    action_url: row.action_url ?? row.url ?? undefined,
  }
}

/** GET /api:ledger-api/notifications. Returns null when the route is not connected. */
export async function getMemberNotifications(): Promise<MemberNotification[] | null> {
  try {
    const payload = await xanoRequest('/api:ledger-api/notifications', { method: 'GET' }, { auth: true })
    return rowsFrom(payload).map(normalize).filter((item): item is MemberNotification => item !== null)
  } catch (cause) {
    if (isPendingRoute(cause)) return null
    throw cause
  }
}

export type CreateNotificationInput = {
  title: string
  message: string
  type?: string
  icon?: string
  action_url?: string
  priority?: 'normal' | 'high' | 'urgent'
  user_id?: number
  metadata?: Record<string, unknown>
}

/** POST /api:ledger-api/notifications. */
export async function createMemberNotification(input: CreateNotificationInput) {
  try {
    const payload = await xanoRequest(
      '/api:ledger-api/notifications',
      { method: 'POST', body: JSON.stringify(input) },
      { auth: true },
    )
    const body = (payload ?? {}) as Record<string, unknown>
    const success = body.success
    return {
      success: success == null || success === true || success === 'true' || success === 1 || success === '1',
      message: body.message == null ? undefined : String(body.message),
    }
  } catch (cause) {
    if (isPendingRoute(cause)) return null
    throw cause
  }
}

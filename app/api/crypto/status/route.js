import { NextResponse } from 'next/server'
import ordersModule from '../../../../crypto-orders.js'
import { getXanoSessionUser, isAdminRole } from '../../../../lib/xano-session'

const { createOrderStore } = ordersModule

export async function GET(request) {
  const url = new URL(request.url)
  const orderId = url.searchParams.get('orderId') ?? url.searchParams.get('order_id')
  if (!orderId) return NextResponse.json({ error: 'orderId is required' }, { status: 400 })

  const session = await getXanoSessionUser(request)
  if (!session) return NextResponse.json({ error: 'Sign in to view this order.' }, { status: 401 })

  const store = createOrderStore()
  try {
    const order = await store.getOrder(orderId)
    if (!order) return NextResponse.json({ error: 'order not found' }, { status: 404 })
    const owner = order.user_id != null && String(order.user_id) === String(session.user.id)
    if (!owner && !isAdminRole(session.user.role)) {
      return NextResponse.json({ error: 'order not found' }, { status: 404 })
    }

    return NextResponse.json(
      {
        order_id: orderId,
        status: order.status ?? 'pending',
        ledger_status: order.ledger_status ?? null,
        address_in: order.address_in || order.metadata?.address_in || null,
        txid_in: order.txid_in ?? null,
      },
      { headers: { 'Cache-Control': 'no-store' } },
    )
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unable to load order'
    return NextResponse.json({ error: message }, { status: 502 })
  }
}

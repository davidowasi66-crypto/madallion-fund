import { NextResponse } from 'next/server'
import ordersModule from '../../../../crypto-orders.js'

const { createOrderStore } = ordersModule

export async function GET(request) {
  const url = new URL(request.url)
  const orderId = url.searchParams.get('orderId') ?? url.searchParams.get('order_id')
  if (!orderId) return NextResponse.json({ error: 'orderId is required' }, { status: 400 })

  const store = createOrderStore()
  const order = await store.getOrder(orderId)
  if (!order) return NextResponse.json({ error: 'order not found' }, { status: 404 })

  return NextResponse.json({
    order_id: orderId,
    status: order.status ?? 'pending',
    ledger_status: order.ledger_status ?? null,
    address_in: order.address_in ?? null,
    txid_in: order.txid_in ?? null,
  })
}

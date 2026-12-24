import { NextResponse } from 'next/server'
import crypto from 'node:crypto'
import ledgerCore from '../../../../ledger-core.js'
import cryptapiClientModule from '../../../../cryptapi-client.js'
import cryptapiWebhookModule from '../../../../cryptapi-webhook-handler.js'
import depositCreditModule from '../../../../xano-deposit-credit.js'
import ordersModule from '../../../../crypto-orders.js'

const { getConfig } = ledgerCore
const { createCryptApiClient, parseCryptApiCallback } = cryptapiClientModule
const { handleCryptApiWebhook, nonceRecord } = cryptapiWebhookModule
const { isXanoAdminConfigured } = depositCreditModule
const { createOrderStore } = ordersModule

const OK = () => new NextResponse('*ok*', { status: 200, headers: { 'Content-Type': 'text/plain' } })

function safeEqual(a, b) {
  const left = Buffer.from(String(a))
  const right = Buffer.from(String(b))
  return left.length === right.length && crypto.timingSafeEqual(left, right)
}

function webhookSecretFor(orderId) {
  const secret = process.env.CRYPTAPI_WEBHOOK_SECRET
  if (!secret) throw new Error('CRYPTAPI_WEBHOOK_SECRET is not configured')
  return crypto.createHmac('sha256', secret).update(orderId).digest('hex')
}

export async function POST(request) {
  const rawBody = await request.text()
  const url = new URL(request.url)
  const orderId = url.searchParams.get('order_id')
  const secret = url.searchParams.get('secret')

  if (!orderId || !secret || !safeEqual(secret, webhookSecretFor(orderId))) {
    return new NextResponse('invalid secret', { status: 401 })
  }

  const cfg = getConfig()
  const client = createCryptApiClient(cfg)
  const publicKeyPem = process.env.CRYPTAPI_PUBLIC_KEY || cfg.cryptapi.publicKey || (await client.fetchPublicKey())
  const signatureB64 = request.headers.get('x-ca-signature')

  if (!client.verifyCallback({ rawBody, signatureB64, publicKeyPem })) {
    return new NextResponse('invalid signature', { status: 401 })
  }

  const payload = Object.fromEntries(new URLSearchParams(rawBody))
  for (const [key, value] of url.searchParams) if (!(key in payload)) payload[key] = value
  const callback = parseCryptApiCallback(payload)

  const store = createOrderStore()
  const order = await store.getOrder(orderId)
  if (!order) return new NextResponse('unknown order', { status: 404 })

  const orderMetadata = order.metadata && typeof order.metadata === 'object' ? order.metadata : {}
  const xanoConfigured = isXanoAdminConfigured()
  if (!xanoConfigured) {
    if (callback.confirmed) {
      console.warn('[crypto/webhook] Xano admin is not configured; order marked paid without a ledger credit')
      await store.markPaid(orderId, {
        txid_in: callback.txidIn,
        value_coin: callback.valueCoin,
        value_forwarded_coin: callback.valueForwardedCoin,
        ledger_status: 'pending_configuration',
      })
    }
    return OK()
  }

  let result
  try {
    result = await handleCryptApiWebhook({
      rawBody,
      signatureB64,
      payload,
      deps: {
        publicKeyPem,
        cryptapi: client,
        verifySignature: () => true,
        lookupNonce: async (nonce) =>
          order.nonce && nonce === order.nonce ? nonceRecord(order, orderId) : null,
        wasProcessed: async (txid) =>
          order.status === 'paid' &&
          order.txid_in === txid &&
          String(order.ledger_status ?? '').toLowerCase() !== 'pending_configuration',
        creditDeps: {
          onRecorded: async (depositId) => {
            await store.updateOrder(orderId, {
              deposit_id: depositId,
              metadata: { ...orderMetadata, deposit_id: depositId },
            })
          },
        },
        markProcessed: async (txid, credited) =>
          store.markPaid(orderId, {
            txid_in: txid,
            credited,
            ledger_status: credited?.requires_second_approver ? 'pending_second_approval' : 'credited',
          }),
      },
    })
  } catch (error) {
    console.error('[crypto/webhook] Xano ledger credit failed', error)
    return new NextResponse('ledger credit failed', { status: 500 })
  }

  if (!result.ok) return new NextResponse(result.responseText || 'rejected', { status: 401 })

  if (result.status === 'credited' || result.reason === 'already_processed') {
    const ledgerStatus = result.credited?.requires_second_approver ? 'pending_second_approval' : 'credited'
    await store.markPaid(orderId, {
      txid_in: callback.txidIn,
      value_coin: callback.valueCoin,
      value_forwarded_coin: callback.valueForwardedCoin,
      ledger_status: ledgerStatus,
    })
  }
  if (result.status === 'credited' && !result.credited?.requires_second_approver) {
    const amount = Number(callback.valueForwardedCoin ?? callback.valueCoin ?? order.expected_amount ?? 0)
    if (amount > 0) {
      try {
        const { sendTelegramProof, plansUrl, telegramDepositPostsEnabled } = await import('../../../../lib/telegram-broadcast')
        if (telegramDepositPostsEnabled()) {
          await sendTelegramProof({
            kind: 'deposit',
            amount,
            asset: order.currency ?? 'USDT',
            network: order.network,
            reference: orderId,
            txHash: callback.txidIn,
            plansUrl: plansUrl(),
          })
        }
      } catch (error) {
        console.error('[crypto/webhook] telegram broadcast failed', error)
      }
    }
  }
  return OK()
}

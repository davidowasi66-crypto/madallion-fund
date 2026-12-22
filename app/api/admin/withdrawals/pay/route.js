import { NextResponse } from 'next/server'
import ledgerCore from '../../../../../ledger-core.js'
import cryptoChiefClientModule from '../../../../../crypto-chief-client.js'
import adminAlertModule from '../../../../../admin-alert.js'
import { getXanoSessionUser, isAdminRole } from '../../../../../lib/xano-session'
import { publicBaseUrl } from '../../../../../lib/telegram-broadcast'
import { xanoGroupBase } from '../../../../../lib/xano-server'

const { getConfig, vaultAddressFor, cryptoChiefNetworkFor, tokenContractFor } = ledgerCore
const { createCryptoChiefClient } = cryptoChiefClientModule
const { buildTopupAlert, storeAdminAlert } = adminAlertModule

function adminBase() {
  try {
    return `${xanoGroupBase('yYNRHo4K')}/api:yYNRHo4K`
  } catch {
    return ''
  }
}

async function xano(path, token, body) {
  const base = adminBase()
  if (!base) throw new Error('XANO_ADMIN_URL is not configured')
  const res = await fetch(`${base}${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: body ? JSON.stringify(body) : undefined,
    cache: 'no-store',
    signal: AbortSignal.timeout(15_000),
  })
  const text = await res.text()
  let payload = null
  try { payload = text ? JSON.parse(text) : null } catch { payload = text }
  if (!res.ok) {
    const message = payload?.message || payload?.error || `Xano ${res.status}`
    const error = new Error(message)
    error.status = res.status
    error.payload = payload
    throw error
  }
  return payload
}

function maskAddress(address) {
  const value = String(address || '')
  return value.length > 12 ? `${value.slice(0, 6)}…${value.slice(-4)}` : value
}

export async function POST(request) {
  const session = await getXanoSessionUser(request)
  if (!session) return NextResponse.json({ error: 'Admin session required' }, { status: 401 })
  if (!isAdminRole(session.user.role)) return NextResponse.json({ error: 'Admin role required' }, { status: 403 })
  const token = session.token

  let input = {}
  try { input = await request.json() } catch { input = {} }
  const withdrawalId = Number(input.withdrawalId ?? input.withdrawal_id)
  if (!Number.isFinite(withdrawalId)) {
    return NextResponse.json({ error: 'withdrawalId is required' }, { status: 400 })
  }
  if (input.confirm !== true && input.dryRun !== true) {
    return NextResponse.json({ error: 'Set confirm: true to execute the payout', status: 'confirmation_required' }, { status: 409 })
  }

  try {
    const context = await xano(`/admin/withdrawal-payout-context/${withdrawalId}`, token)
    const withdrawal = context?.withdrawal ?? {}
    const destination = context?.payout_destination ?? {}
    const net = Number(context?.net_amount ?? withdrawal.amount ?? 0)
    const fee = Number(context?.fee_amount ?? 0)
    const network = String(context?.network ?? withdrawal.partner_name ?? destination.network ?? '')
    const asset = String(context?.asset ?? withdrawal.currency ?? withdrawal.payout_asset ?? 'USDT').toUpperCase()
    const address = String(destination.address ?? '')
    const status = String(withdrawal.status ?? '').toLowerCase()

    if (status !== 'pending') {
      return NextResponse.json({ error: 'Withdrawal is not pending', status }, { status: 409 })
    }
    if (!(net > 0)) {
      return NextResponse.json({ error: 'Net payout amount is missing' }, { status: 400 })
    }
    if (!address) {
      return NextResponse.json({ error: 'Saved payout destination is missing' }, { status: 400 })
    }

    const cfg = getConfig()
    const vaultAddress = vaultAddressFor(cfg, network)
    const chain = cryptoChiefNetworkFor(cfg, network)
    const contract = tokenContractFor(cfg, network, asset)
    if (!vaultAddress || !chain) {
      return NextResponse.json({ error: `No Crypto Chief vault configured for ${asset} on ${network}` }, { status: 400 })
    }
    if (!contract) {
      return NextResponse.json({ error: `No Crypto Chief token contract configured for ${asset} on ${network}` }, { status: 400 })
    }

    const client = createCryptoChiefClient(cfg)
    const vaultBalance = Number(await client.getBalance({ address: vaultAddress, chain, contract, coin: asset }))
    const plan = {
      withdrawalId,
      reference: withdrawal.reference,
      asset,
      network,
      net,
      fee,
      vaultBalance,
      destination: maskAddress(address),
    }

    if (vaultBalance < net) {
      if (input.dryRun !== true) {
        await storeAdminAlert(buildTopupAlert({
          requestId: withdrawal.reference,
          userId: withdrawal.user_id,
          asset,
          network,
          net,
          fee,
          vaultBalance,
        }))
      }
      return NextResponse.json({ ok: true, status: 'queued_for_topup', plan })
    }

    if (input.dryRun === true) {
      return NextResponse.json({ ok: true, status: 'ready', plan })
    }

    const payout = await client.executePayout({
      network: chain,
      coin: asset,
      amount: net.toString(),
      toAddress: address,
      orderId: withdrawal.reference,
    })

    const payoutRef =
      payout?.txid ?? payout?.tx_id ?? payout?.transaction_id ?? payout?.id ??
      payout?.data?.txid ?? payout?.data?.tx_id ?? payout?.data?.transaction_id ?? payout?.data?.id ??
      withdrawal.reference

    let ledger = null
    try {
      ledger = await xano('/fn_approval_decision', token, {
        p_item_id: withdrawalId,
        p_kind: 'withdrawal',
        p_decision: 'pay',
        p_reason: String(input.reason || 'Crypto Chief payout executed'),
        p_ref: String(payoutRef),
      })
    } catch (error) {
      return NextResponse.json({
        ok: false,
        status: 'payout_sent_ledger_pending',
        plan,
        payout,
        error: error instanceof Error ? error.message : String(error),
      }, { status: 502 })
    }

    // Broadcast through the public route, falling back to the shared helper if the internal call fails.
    try {
      const { sendTelegramProof, withdrawalProofUrl, plansUrl } = await import('../../../../../lib/telegram-broadcast')
      const memberName =
        context?.user?.name ??
        context?.member?.name ??
        withdrawal.user?.name ??
        withdrawal.member?.name ??
        withdrawal.user_name ??
        withdrawal.member_name ??
        withdrawal.display_name ??
        ''
      const txHash =
        payout?.txid ?? payout?.tx_id ?? payout?.transaction_id ?? payout?.tx_hash ?? payout?.hash ?? payout?.transactionHash ??
        payout?.data?.txid ?? payout?.data?.tx_id ?? payout?.data?.transaction_id ??
        payout?.data?.tx_hash ?? payout?.data?.hash ?? payout?.data?.transactionHash ?? ''
      const payload = {
        kind: 'withdrawal',
        amount: net,
        asset,
        network,
        member: memberName,
        reference: withdrawal.reference,
        txHash,
        verifyUrl: withdrawalProofUrl(withdrawalId),
        plansUrl: plansUrl(),
      }
      let delivered = false
      try {
        const secret = String(process.env.TELEGRAM_BROADCAST_SECRET || '').trim()
        const response = await fetch(`${publicBaseUrl()}/api/telegram/broadcast`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(secret
              ? { 'x-telegram-broadcast-secret': secret }
              : token
                ? { Authorization: `Bearer ${token}` }
                : {}),
          },
          body: JSON.stringify(payload),
          cache: 'no-store',
          signal: AbortSignal.timeout(10_000),
        })
        delivered = response.ok
        if (!response.ok) {
          const detail = await response.text().catch(() => '')
          console.warn('[withdrawals/pay] telegram route failed', response.status, detail.slice(0, 300))
        }
      } catch (error) {
        console.warn('[withdrawals/pay] telegram route unreachable', error)
      }
      if (!delivered) await sendTelegramProof(payload)
    } catch (error) {
      console.error('[withdrawals/pay] telegram broadcast failed', error)
    }

    return NextResponse.json({ ok: true, status: 'paid', plan, payout, ledger })
  } catch (error) {
    const status = Number(error?.status) || 502
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Unable to execute payout' }, { status })
  }
}

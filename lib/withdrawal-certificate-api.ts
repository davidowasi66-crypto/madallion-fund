import { xanoRequest } from '@/lib/xano-auth'
import { isPendingRoute } from '@/lib/pending-route'

export type WithdrawalCertificate = {
  certificate_id?: string
  withdrawal_id?: string
  reference?: string
  amount?: number
  amount_minor?: number
  display_amount?: number
  currency?: string
  payout_asset?: string
  payout_network?: string
  payout_address_masked?: string
  status?: string
  channel?: string
  bank_name?: string
  payout_reference?: string
  txid?: string
  tx_hash?: string
  transaction_hash?: string
  payout_txid?: string
  explorer_url?: string
  created_at?: string
  settled_at?: string
  masked_member_name?: string
  member_alias?: string
  share_url?: string
  signed_share_url?: string
  expires_at?: string
  is_verified: boolean
}

export type WithdrawalCertificateShareInput = {
  title?: string
  hide_balance?: boolean
  duration_days?: number
}

const asRecord = (value: unknown): Record<string, unknown> => {
  const body = value as Record<string, unknown> | null
  return body && typeof body === 'object' && !Array.isArray(body) ? body : {}
}

const unwrap = (value: unknown) => {
  const body = asRecord(value)
  return asRecord(body.data ?? body)
}

const optionalString = (value: unknown): string | undefined =>
  value == null || value === '' ? undefined : String(value)

const optionalNumber = (value: unknown): number | undefined => {
  if (value == null || value === '') return undefined
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : undefined
}

function normalize(value: unknown): WithdrawalCertificate | null {
  const body = unwrap(value)
  if (!Object.keys(body).length) return null
  const verified = body.is_verified === true || body.is_verified === 'true' || body.is_verified === 1 || body.is_verified === '1'
  return {
    certificate_id: optionalString(body.certificate_id),
    withdrawal_id: optionalString(body.withdrawal_id),
    reference: optionalString(body.reference),
    amount: optionalNumber(body.amount),
    amount_minor: optionalNumber(body.amount_minor),
    display_amount: optionalNumber(body.display_amount),
    currency: optionalString(body.currency),
    payout_asset: optionalString(body.payout_asset),
    payout_network: optionalString(body.payout_network),
    payout_address_masked: optionalString(body.payout_address_masked),
    status: optionalString(body.status),
    channel: optionalString(body.channel),
    bank_name: optionalString(body.bank_name),
    payout_reference: optionalString(body.payout_reference),
    txid: optionalString(body.txid),
    tx_hash: optionalString(body.tx_hash),
    transaction_hash: optionalString(body.transaction_hash),
    payout_txid: optionalString(body.payout_txid),
    explorer_url: optionalString(body.explorer_url),
    created_at: optionalString(body.created_at),
    settled_at: optionalString(body.settled_at),
    masked_member_name: optionalString(body.masked_member_name),
    member_alias: optionalString(body.member_alias),
    share_url: optionalString(body.share_url),
    signed_share_url: optionalString(body.signed_share_url),
    expires_at: optionalString(body.expires_at),
    is_verified: verified,
  }
}

const certificatePath = (withdrawalId: string | number) =>
  `/api:ledger-api/withdrawals/${encodeURIComponent(String(withdrawalId))}/certificate`

/** GET /api:ledger-api/withdrawals/{id}/certificate */
export async function getWithdrawalCertificate(withdrawalId: string | number): Promise<WithdrawalCertificate | null> {
  try {
    return normalize(await xanoRequest(certificatePath(withdrawalId), { method: 'GET' }, { auth: true }))
  } catch (cause) {
    if (isPendingRoute(cause)) return null
    throw cause
  }
}

/** Public certificate lookup used by the shareable proof page; no member session required. */
export async function getPublicWithdrawalCertificate(withdrawalId: string | number): Promise<WithdrawalCertificate | null> {
  try {
    return normalize(await xanoRequest(certificatePath(withdrawalId), { method: 'GET' }, { auth: false }))
  } catch (cause) {
    if (isPendingRoute(cause)) return null
    throw cause
  }
}

/** POST /api:ledger-api/withdrawals/{id}/certificate */
export async function createWithdrawalCertificateShare(
  withdrawalId: string | number,
  input: WithdrawalCertificateShareInput = {},
): Promise<WithdrawalCertificate | null> {
  try {
    return normalize(
      await xanoRequest(
        certificatePath(withdrawalId),
        { method: 'POST', body: JSON.stringify({ duration_days: 30, ...input }) },
        { auth: true },
      ),
    )
  } catch (cause) {
    if (isPendingRoute(cause)) return null
    throw cause
  }
}

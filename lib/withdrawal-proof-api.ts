import { xanoRequest } from '@/lib/xano-auth'
import { isPendingRoute, toTimestamp } from '@/lib/pending-route'

export type WithdrawalProof = {
  id?: string | number
  withdrawal_id?: string | number
  transaction_id?: string | number
  reference?: string
  proof_url?: string
  payout_reference?: string
  note?: string
  amount?: number
  status?: string
  created_at?: number | null
}

export type WithdrawalProofInput = {
  withdrawalId?: number
  transactionId?: number
  reference?: string
  proofUrl: string
  payoutReference?: string
  note?: string
  amountMinor?: number
}

function rowsFrom(value: unknown): Record<string, any>[] {
  if (Array.isArray(value)) return value.filter((row) => row && typeof row === 'object') as Record<string, any>[]
  if (!value || typeof value !== 'object') return []
  const record = value as Record<string, any>
  for (const key of ['proofs', 'items', 'rows', 'data']) {
    const candidate = key.split('.').reduce<any>((current, part) => current?.[part], record)
    if (Array.isArray(candidate)) return candidate.filter((row) => row && typeof row === 'object') as Record<string, any>[]
    if (typeof candidate === 'string') {
      try {
        const parsed = JSON.parse(candidate)
        if (Array.isArray(parsed)) return parsed.filter((row) => row && typeof row === 'object') as Record<string, any>[]
      } catch {}
    }
  }
  return []
}

function normalize(row: Record<string, any>, index: number): WithdrawalProof {
  return {
    id: row.id ?? row.proof_id ?? index,
    withdrawal_id: row.withdrawal_id,
    transaction_id: row.transaction_id,
    reference: row.reference == null ? undefined : String(row.reference),
    proof_url: row.proof_url == null ? undefined : String(row.proof_url),
    payout_reference: row.payout_reference == null ? undefined : String(row.payout_reference),
    note: row.note == null ? undefined : String(row.note),
    amount: row.amount == null ? undefined : Number(row.amount),
    status: row.status == null ? undefined : String(row.status),
    created_at: toTimestamp(row.created_at ?? row.createdAt),
  }
}

/** GET /api:ledger-api/withdrawal/proof */
export async function getWithdrawalProofs(): Promise<WithdrawalProof[] | null> {
  try {
    return rowsFrom(await xanoRequest('/api:ledger-api/withdrawal/proof', { method: 'GET' }, { auth: true })).map(normalize)
  } catch (cause) {
    if (isPendingRoute(cause)) return null
    throw cause
  }
}

/** POST /api:ledger-api/withdrawal/proof */
export async function submitWithdrawalProof(input: WithdrawalProofInput) {
  try {
    const payload = await xanoRequest(
      '/api:ledger-api/withdrawal/proof',
      {
        method: 'POST',
        body: JSON.stringify({
          ...(input.withdrawalId ? { withdrawal_id: input.withdrawalId } : {}),
          ...(input.transactionId ? { transaction_id: input.transactionId } : {}),
          ...(input.reference ? { reference: input.reference } : {}),
          proof_url: input.proofUrl,
          ...(input.payoutReference ? { payout_reference: input.payoutReference } : {}),
          ...(input.note ? { note: input.note } : {}),
          ...(input.amountMinor ? { amount: input.amountMinor } : {}),
        }),
      },
      { auth: true },
    )
    const body = (payload ?? {}) as Record<string, unknown>
    const success = body.success
    return {
      success: success == null || success === true || success === 'true' || success === 1 || success === '1',
      message: body.message == null ? undefined : String(body.message),
      status: body.status == null ? undefined : String(body.status),
      reference: body.reference == null ? undefined : String(body.reference),
    }
  } catch (cause) {
    if (isPendingRoute(cause)) return null
    throw cause
  }
}

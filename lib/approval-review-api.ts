import { xanoRequest } from '@/lib/xano-auth'
import { isPendingRoute } from '@/lib/pending-route'

export type ApprovalKind = 'deposits' | 'withdrawals' | 'kyc'
export type ApprovalDecision = 'approve' | 'reject' | 'pay'

export const APPROVAL_REASONS = [
  { value: 'verified-proof', label: 'Proof verified against the bank credit' },
  { value: 'amount-mismatch', label: 'Amount does not match the transfer' },
  { value: 'duplicate-request', label: 'Duplicate of an existing request' },
  { value: 'suspected-fraud', label: 'Suspected fraud or third-party account' },
  { value: 'policy-limit', label: 'Outside programme limits' },
  { value: 'maturity-payout', label: 'Maturity payout approved' },
  { value: 'other', label: 'Other (explain in the note)' },
] as const

export type ApprovalReviewInput = {
  kind: ApprovalKind
  id: string | number
  reference?: string
  decision: ApprovalDecision
  reason: string
  note?: string
}

export type ApprovalReviewResult = {
  status: string
  requiresSecondApprover: boolean
  message?: string
}

/** Turns raw Xano ledger errors into an instruction the admin can act on. */
export function approvalErrorMessage(cause: unknown): string {
  const message = cause instanceof Error ? cause.message : String(cause ?? '')
  if (/different ledger/i.test(message)) {
    return 'This deposit is linked to an account in another ledger. Fix the account/ledger mapping in the ledger API, then refresh the queue and retry.'
  }
  if (/idempotency key is currently processing/i.test(message)) {
    return 'This approval is already processing. Wait a few seconds, refresh the queue, and check the item status before retrying.'
  }
  if (/idempotency/i.test(message)) {
    return 'This looks like a duplicate approval. Refresh the queue to see the latest status.'
  }
  if (/insufficient|available balance/i.test(message)) {
    return 'The member does not have enough available balance for this withdrawal.'
  }
  if (/not authenticated|401/i.test(message)) {
    return 'Your admin session expired. Sign in again and retry.'
  }
  if (/403|forbidden/i.test(message)) {
    return 'This account does not have permission to approve this item.'
  }
  if (/timed out|network|failed to fetch/i.test(message)) {
    return 'The approval service did not respond. Refresh the queue before retrying.'
  }
  return message || 'Unable to record this decision.'
}

/** The RPC accepts singular kinds; the admin tables use plural tab names. */
const BACKEND_KIND: Record<ApprovalKind, string> = {
  deposits: 'deposit',
  withdrawals: 'withdrawal',
  kyc: 'kyc',
}

const asRecord = (value: unknown): Record<string, unknown> => {
  const body = value as Record<string, unknown> | null
  return body && typeof body === 'object' && !Array.isArray(body) ? body : {}
}

const optionalString = (value: unknown): string | undefined =>
  value == null || value === '' ? undefined : String(value)

const optionalBoolean = (value: unknown): boolean | undefined => {
  if (typeof value === 'boolean') return value
  if (value === 1 || value === '1' || value === 'true') return true
  if (value === 0 || value === '0' || value === 'false') return false
  return undefined
}

/**
 * POST /api:yYNRHo4K/fn_approval_decision
 * Maker-checker: every decision carries a reason code plus an optional note, and
 * the backend records who decided what before any money moves.
 */
export async function submitApprovalDecision(input: ApprovalReviewInput): Promise<ApprovalReviewResult | null> {
  const itemId = Number(input.id)
  if (!Number.isFinite(itemId)) {
    throw new Error('This request has no numeric id, so it cannot be sent to the approval service.')
  }
  const reasonLabel = APPROVAL_REASONS.find((option) => option.value === input.reason)?.label ?? input.reason
  const reason = [reasonLabel, input.note?.trim()].filter(Boolean).join(' — ')

  try {
    const payload = await xanoRequest(
      '/api:yYNRHo4K/fn_approval_decision',
      {
        method: 'POST',
        body: JSON.stringify({
          p_item_id: itemId,
          p_kind: BACKEND_KIND[input.kind],
          p_decision: input.decision,
          p_reason: reason,
          ...(input.reference ? { p_ref: input.reference } : {}),
        }),
      },
      { auth: true },
    )
    const outer = asRecord(payload)
    const body = asRecord(outer.data ?? outer)
    if (optionalBoolean(body.success) === false) {
      return {
        status: 'failed',
        requiresSecondApprover: false,
        message: optionalString(body.message),
      }
    }
    return {
      status: optionalString(body.decision) ?? (input.decision === 'approve' ? 'approved' : input.decision === 'pay' ? 'paid' : 'rejected'),
      requiresSecondApprover: optionalBoolean(body.requires_second_approver) ?? false,
      message: optionalString(body.message),
    }
  } catch (cause) {
    if (isPendingRoute(cause)) return null
    throw cause
  }
}

export type WithdrawalPayoutResult = {
  ok: boolean
  status: string
  plan?: Record<string, unknown>
  payout?: Record<string, unknown>
  ledger?: unknown
  error?: string
}

export async function payWithdrawal(input: {
  withdrawalId: string | number
  reason?: string
  confirm?: boolean
  dryRun?: boolean
}): Promise<WithdrawalPayoutResult> {
  const withdrawalId = Number(input.withdrawalId)
  if (!Number.isFinite(withdrawalId)) throw new Error('This withdrawal has no numeric id.')
  const response = await fetch('/api/admin/withdrawals/pay', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      withdrawalId,
      confirm: input.confirm ?? true,
      dryRun: input.dryRun === true,
      reason: input.reason,
    }),
  })
  const payload = await response.json().catch(() => null)
  if (!response.ok) {
    const message = payload?.error || payload?.message || `Payout failed (${response.status})`
    throw new Error(message)
  }
  return payload as WithdrawalPayoutResult
}

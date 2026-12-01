import { xanoRequest } from '@/lib/xano-auth'
import { isPendingRoute } from '@/lib/pending-route'
import { recordOtcWithdrawal, type RecordMovementResult } from '@/lib/otc-partner-api'
import { createMemberNotification } from '@/lib/notifications-api'
import { submitApprovalDecision, type ApprovalReviewResult } from '@/lib/approval-review-api'

export const maturityPayoutMarker = (investmentId: string | number) => `Maturity payout for investment #${investmentId}`

export function isMaturityPayoutText(value: unknown, investmentId: string | number): boolean {
  const text = String(value ?? '').toLowerCase()
  if (!text) return false
  return text.includes(`investment #${String(investmentId).toLowerCase()}`) && /maturity|payout/.test(text)
}

export function rowsFrom(value: unknown): Record<string, any>[] {
  if (Array.isArray(value)) return value.filter((row) => row && typeof row === 'object') as Record<string, any>[]
  if (!value || typeof value !== 'object') return []
  const record = value as Record<string, any>
  for (const key of ['transactions', 'items', 'rows', 'data']) {
    const candidate = key.split('.').reduce<any>((current, part) => current?.[part], record)
    if (Array.isArray(candidate)) return candidate.filter((row) => row && typeof row === 'object') as Record<string, any>[]
  }
  return []
}

/** Admin view of ledger transactions, used to show the final paid step. */
export async function getMaturityLedgerTransactions(): Promise<Record<string, any>[] | null> {
  try {
    return rowsFrom(await xanoRequest('/api:ledger-api/transactions', { method: 'GET' }, { auth: true }))
  } catch (cause) {
    if (isPendingRoute(cause)) return null
    throw cause
  }
}

export type PrepareMaturityPayoutInput = {
  userId: number
  investmentId: string | number
  amount: number
  maturityAt: number | null
  planName?: string
}

/** Creates a pending withdrawal row; approval still goes through fn_approval_decision. */
export function prepareMaturityPayout(input: PrepareMaturityPayoutInput): Promise<RecordMovementResult | null> {
  const note = [
    maturityPayoutMarker(input.investmentId),
    input.planName ? `plan: ${input.planName}` : '',
    input.maturityAt ? `maturity: ${new Date(input.maturityAt).toISOString()}` : '',
  ].filter(Boolean).join(' | ')
  return recordOtcWithdrawal({
    userId: input.userId,
    amount: input.amount,
    channel: 'bank_transfer',
    note,
  })
}

export type NotifyMaturityInput = {
  userId: number
  investmentId: string | number
  amount: number
  maturityAt: number | null
  planName?: string
}

export async function notifyMaturityPayout(input: NotifyMaturityInput) {
  const payoutDate = input.maturityAt ? new Date(input.maturityAt).toLocaleDateString('en-NG', { dateStyle: 'medium' }) : 'the maturity date'
  return createMemberNotification({
    user_id: input.userId,
    title: 'Maturity payout scheduled',
    message: `Your ${input.planName ?? 'investment'} matures on ${payoutDate}. Estimated payout: ${Math.round(input.amount).toLocaleString('en-US')} USDT. We are preparing it for review.`,
    type: 'maturity',
    icon: 'calendar',
    action_url: '/dashboard/investments',
    priority: 'normal',
    metadata: {
      investment_id: input.investmentId,
      maturity_at: input.maturityAt,
      estimated_payout: input.amount,
    },
  })
}

export function approveMaturityPayout(pendingId: string | number, note?: string): Promise<ApprovalReviewResult | null> {
  return submitApprovalDecision({
    kind: 'withdrawals',
    id: pendingId,
    decision: 'approve',
    reason: 'maturity-payout',
    note,
  })
}

export function markMaturityPayoutPaid(pendingId: string | number, reference: string, note?: string): Promise<ApprovalReviewResult | null> {
  return submitApprovalDecision({
    kind: 'withdrawals',
    id: pendingId,
    decision: 'pay',
    reason: 'maturity-payout',
    note,
    reference,
  })
}

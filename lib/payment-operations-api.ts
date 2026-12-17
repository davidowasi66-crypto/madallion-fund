import { xanoAdminFunctionRequest, xanoPaymentRequest } from '@/lib/xano-auth'

export type PaymentEventRecord = {
  id: number
  created_at?: number
  event_type: string
  provider?: string | null
  reference?: string | null
  tx_hash?: string | null
  network?: string | null
  asset?: string | null
  amount?: number | null
  status: string
  message?: string | null
  processed_at?: number | null
}

export type DepositVerificationResult = {
  success?: boolean
  verified?: boolean
  credited?: boolean
  already_processed?: boolean
  submitted?: boolean
  review_required?: boolean
  message?: string
  reason?: string
  amount?: number | null
  amount_minor?: number | null
  expected_amount?: number | null
  value_coin?: number | string | null
  confirmations?: number
  required_confirmations?: number
  network?: string
  asset?: string
  event_id?: number
  auto_credit?: { credited?: boolean; reason?: string; sweep?: Record<string, any> | null }
}

export type ReconciliationResult = {
  success?: boolean
  counts?: Record<string, number>
  stale_deposits?: Record<string, any>[]
  stale_withdrawals?: Record<string, any>[]
  missing_payout_refs?: Record<string, any>[]
  missing_addresses?: Record<string, any>[]
  payment_exceptions?: PaymentEventRecord[]
}

const asRecord = (value: unknown): Record<string, any> =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, any>) : {}

export async function listPaymentEvents(params: { event_type?: string; status?: string; search?: string } = {}): Promise<PaymentEventRecord[]> {
  const query = new URLSearchParams()
  if (params.event_type) query.set('event_type', params.event_type)
  if (params.status) query.set('status', params.status)
  if (params.search) query.set('search', params.search)
  const suffix = query.size ? `?${query.toString()}` : ''
  const response = await xanoAdminFunctionRequest<Record<string, any>>(`/admin/payment-events${suffix}`, { method: 'GET' })
  const body = asRecord(response)
  const rows = body.events ?? body.data?.events ?? body.items ?? body.data ?? []
  return Array.isArray(rows) ? (rows as PaymentEventRecord[]) : []
}

export type VerifyDepositInput = {
  reference: string
  orderId?: string
  expectedAmount?: number | null
  network?: string
  asset?: string
}

export async function verifyDeposit(input: string | VerifyDepositInput): Promise<DepositVerificationResult> {
  const details = typeof input === 'string' ? { reference: input } : input
  const response = await xanoPaymentRequest<Record<string, any>>('payments/verify-deposit', {
    method: 'POST',
    body: JSON.stringify({
      reference: details.reference,
      ...(details.orderId ? { order_id: details.orderId } : {}),
      ...(details.expectedAmount != null ? { expected_amount: details.expectedAmount } : {}),
      ...(details.network ? { network: details.network } : {}),
      ...(details.asset ? { asset: details.asset } : {}),
    }),
  }, true)
  const body = asRecord(response)
  return asRecord(body.data ?? body) as DepositVerificationResult
}

export async function verifyCryptoOrder(
  orderId: string,
  txHash: string,
  details: { expectedAmount?: number | null; network?: string; asset?: string } = {},
): Promise<DepositVerificationResult> {
  const response = await fetch('/api/crypto/verify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      orderId,
      txHash,
      ...(details.expectedAmount != null ? { expectedAmount: details.expectedAmount } : {}),
      ...(details.network ? { network: details.network } : {}),
      ...(details.asset ? { asset: details.asset } : {}),
    }),
    credentials: 'include',
  })
  const body = await response.json().catch(() => null)
  if (!response.ok) throw new Error(body?.error || 'Verification failed')
  return (body ?? {}) as DepositVerificationResult
}

export async function getReconciliation(): Promise<ReconciliationResult> {
  const response = await xanoAdminFunctionRequest<Record<string, any>>('/admin/reconciliation', { method: 'GET' })
  const body = asRecord(response)
  return asRecord(body.data ?? body) as ReconciliationResult
}

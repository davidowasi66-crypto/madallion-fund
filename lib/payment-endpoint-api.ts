import { xanoAdminFunctionRequest } from '@/lib/xano-auth'
import type { CryptoNetwork, Stablecoin } from '@/lib/stablecoins'

export type PaymentEndpointRecord = {
  id: number
  asset: Stablecoin
  network: CryptoNetwork
  address: string
  memo?: string | null
  label?: string | null
  status: 'active' | 'paused' | 'archived'
  confirmations: number
  min_amount: number
  max_amount?: number | null
  instructions?: string | null
  created_at?: number
  updated_at?: number
}

export type PaymentEndpointInput = {
  id?: number
  asset: Stablecoin
  network: CryptoNetwork
  address: string
  memo?: string
  label?: string
  status?: PaymentEndpointRecord['status']
  confirmations?: number
  min_amount?: number
  max_amount?: number | null
  instructions?: string
}

const asRecord = (value: unknown): Record<string, any> =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, any>) : {}

export async function listPaymentEndpoints(): Promise<PaymentEndpointRecord[]> {
  const response = await xanoAdminFunctionRequest<Record<string, any>>('/admin/payment-endpoints', { method: 'GET' })
  const body = asRecord(response)
  const rows = body.endpoints ?? body.data?.endpoints ?? body.items ?? body.data ?? []
  return Array.isArray(rows) ? (rows as PaymentEndpointRecord[]) : []
}

export async function savePaymentEndpoint(input: PaymentEndpointInput): Promise<PaymentEndpointRecord | null> {
  const response = await xanoAdminFunctionRequest<Record<string, any>>('/admin/payment-endpoints', {
    method: 'POST',
    body: JSON.stringify({
      ...(input.id ? { id: input.id } : {}),
      asset: input.asset,
      network: input.network,
      address: input.address,
      ...(input.memo ? { memo: input.memo } : {}),
      ...(input.label ? { label: input.label } : {}),
      status: input.status ?? 'active',
      ...(input.confirmations != null ? { confirmations: input.confirmations } : {}),
      ...(input.min_amount != null ? { min_amount: input.min_amount } : {}),
      ...(input.max_amount != null ? { max_amount: input.max_amount } : {}),
      ...(input.instructions ? { instructions: input.instructions } : {}),
    }),
  })
  const body = asRecord(response)
  const endpoint = body.endpoint ?? body.data?.endpoint ?? body.data
  return endpoint && typeof endpoint === 'object' ? (endpoint as PaymentEndpointRecord) : null
}

export async function archivePaymentEndpoint(id: number): Promise<PaymentEndpointRecord | null> {
  const response = await xanoAdminFunctionRequest<Record<string, any>>(`/admin/payment-endpoints/${id}`, { method: 'DELETE' })
  const body = asRecord(response)
  const endpoint = body.endpoint ?? body.data?.endpoint ?? body.data
  return endpoint && typeof endpoint === 'object' ? (endpoint as PaymentEndpointRecord) : null
}

import { xanoAdminFunctionRequest } from '@/lib/xano-auth'
import type { CryptoNetwork, Stablecoin } from '@/lib/stablecoins'

export type FeeKey =
  | 'deposit'
  | 'withdrawal'
  | 'first_withdrawal'
  | 'on_demand_withdrawal'
  | 'early_exit'
  | 'management'
  | 'rollover'
  | 'scheduled_settlement'
  | 'maturity_principal'

export type FeeAsset = Stablecoin | 'ALL'
export type FeeNetwork = CryptoNetwork | 'ALL'

export type FeeSettingRecord = {
  id: number
  created_at?: number
  updated_at?: number
  fee_key: FeeKey
  label: string
  enabled: boolean
  fee_bps: number
  min_fee: number
  max_fee: number
  min_amount: number
  asset: FeeAsset
  network: FeeNetwork
  notes?: string | null
  updated_by?: number | null
}

export type FeeSettingInput = {
  id?: number
  fee_key: FeeKey
  label: string
  enabled: boolean
  fee_bps: number
  min_fee: number
  max_fee: number
  min_amount: number
  asset: FeeAsset
  network: FeeNetwork
  notes?: string | null
}

const asRecord = (value: unknown): Record<string, any> =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, any>) : {}

export async function getFeeSettings(): Promise<FeeSettingRecord[]> {
  const response = await xanoAdminFunctionRequest<Record<string, any>>('/admin/fee-settings', { method: 'GET' })
  const body = asRecord(response)
  const rows = body.fees ?? body.data?.fees ?? body.items ?? body.data ?? []
  return Array.isArray(rows) ? (rows as FeeSettingRecord[]) : []
}

export async function saveFeeSetting(input: FeeSettingInput): Promise<FeeSettingRecord | null> {
  const response = await xanoAdminFunctionRequest<Record<string, any>>('/admin/fee-settings', {
    method: 'POST',
    body: JSON.stringify({
      ...(input.id ? { id: input.id } : {}),
      fee_key: input.fee_key,
      label: input.label,
      enabled: input.enabled,
      fee_bps: input.fee_bps,
      min_fee: input.min_fee,
      max_fee: input.max_fee,
      min_amount: input.min_amount,
      asset: input.asset,
      network: input.network,
      notes: input.notes ?? null,
    }),
  })
  const body = asRecord(response)
  const fee = body.fee ?? body.data?.fee ?? body.data
  return fee && typeof fee === 'object' ? (fee as FeeSettingRecord) : null
}

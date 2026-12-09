import { xanoAdminFunctionRequest } from '@/lib/xano-auth'
import type { CryptoNetwork, Stablecoin } from '@/lib/stablecoins'

export type PaymentSettingsRecord = {
  id: number
  auto_credit_enabled: boolean
  fee_split_enabled: boolean
  fee_split_bps: number
  sweep_enabled: boolean
  sweep_threshold: number
  notes?: string | null
  updated_at?: number
}

export type SweepTargetRecord = {
  id: number
  asset: Stablecoin
  network: CryptoNetwork
  cold_address: string
  threshold: number
  enabled: boolean
  note?: string | null
}

export type WalletSweepRecord = {
  id: number
  created_at?: number
  asset: Stablecoin
  network: CryptoNetwork
  amount: number
  from_address?: string | null
  to_address: string
  status: 'pending' | 'broadcast' | 'completed' | 'failed' | 'cancelled'
  tx_hash?: string | null
  deposit_reference?: string | null
  note?: string | null
  processed_at?: number | null
}

const asRecord = (value: unknown): Record<string, any> =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, any>) : {}

export async function getPaymentSettings(): Promise<PaymentSettingsRecord | null> {
  const response = await xanoAdminFunctionRequest<Record<string, any>>('/admin/payment-settings', { method: 'GET' })
  const body = asRecord(response)
  const settings = body.settings ?? body.data?.settings ?? body.data
  return settings && typeof settings === 'object' ? (settings as PaymentSettingsRecord) : null
}

export async function savePaymentSettings(input: Partial<PaymentSettingsRecord>): Promise<PaymentSettingsRecord | null> {
  const response = await xanoAdminFunctionRequest<Record<string, any>>('/admin/payment-settings', {
    method: 'POST',
    body: JSON.stringify({
      auto_credit_enabled: input.auto_credit_enabled,
      fee_split_enabled: input.fee_split_enabled,
      fee_split_bps: input.fee_split_bps,
      sweep_enabled: input.sweep_enabled,
      sweep_threshold: input.sweep_threshold,
      notes: input.notes,
    }),
  })
  const body = asRecord(response)
  const settings = body.settings ?? body.data?.settings ?? body.data
  return settings && typeof settings === 'object' ? (settings as PaymentSettingsRecord) : null
}

export async function listSweepTargets(): Promise<SweepTargetRecord[]> {
  const response = await xanoAdminFunctionRequest<Record<string, any>>('/admin/wallet-sweep-targets', { method: 'GET' })
  const body = asRecord(response)
  const rows = body.targets ?? body.data?.targets ?? body.items ?? body.data ?? []
  return Array.isArray(rows) ? (rows as SweepTargetRecord[]) : []
}

export async function saveSweepTarget(input: Partial<SweepTargetRecord> & { asset: Stablecoin; network: CryptoNetwork; cold_address: string }): Promise<SweepTargetRecord | null> {
  const response = await xanoAdminFunctionRequest<Record<string, any>>('/admin/wallet-sweep-targets', {
    method: 'POST',
    body: JSON.stringify({
      ...(input.id ? { id: input.id } : {}),
      asset: input.asset,
      network: input.network,
      cold_address: input.cold_address,
      ...(input.threshold != null ? { threshold: input.threshold } : {}),
      enabled: input.enabled ?? true,
      ...(input.note ? { note: input.note } : {}),
    }),
  })
  const body = asRecord(response)
  const target = body.target ?? body.data?.target ?? body.data
  return target && typeof target === 'object' ? (target as SweepTargetRecord) : null
}

export async function listWalletSweeps(status?: string): Promise<WalletSweepRecord[]> {
  const suffix = status ? `?status=${encodeURIComponent(status)}` : ''
  const response = await xanoAdminFunctionRequest<Record<string, any>>(`/admin/wallet-sweeps${suffix}`, { method: 'GET' })
  const body = asRecord(response)
  const rows = body.sweeps ?? body.data?.sweeps ?? body.items ?? body.data ?? []
  return Array.isArray(rows) ? (rows as WalletSweepRecord[]) : []
}

export async function updateWalletSweep(input: { id: number; status?: string; tx_hash?: string; note?: string }): Promise<WalletSweepRecord | null> {
  const response = await xanoAdminFunctionRequest<Record<string, any>>('/admin/wallet-sweeps', {
    method: 'POST',
    body: JSON.stringify(input),
  })
  const body = asRecord(response)
  const sweep = body.sweep ?? body.data?.sweep ?? body.data
  return sweep && typeof sweep === 'object' ? (sweep as WalletSweepRecord) : null
}

export async function applyFeeSplit(): Promise<{ applied?: number; skipped?: number; message?: string }> {
  const response = await xanoAdminFunctionRequest<Record<string, any>>('/admin/apply-fee-split', { method: 'POST' })
  return asRecord(response.data ?? response)
}

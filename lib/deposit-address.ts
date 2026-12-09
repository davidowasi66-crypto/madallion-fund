import { xanoPaymentRequest } from '@/lib/xano-auth'
import type { CryptoNetwork, Stablecoin } from '@/lib/stablecoins'

export type DepositAddressInfo = {
  asset: Stablecoin
  network: CryptoNetwork
  address: string | null
  memo: string | null
  label: string | null
  instructions: string | null
  configured: boolean
  confirmations: number
  min_amount: number
  max_amount: number | null
}

export function depositAddressKey(asset: Stablecoin, network: CryptoNetwork) {
  return ['deposit-address', asset, network] as const
}

export async function getDepositAddress(asset: Stablecoin, network: CryptoNetwork): Promise<DepositAddressInfo> {
  const params = new URLSearchParams({ asset, network })
  const response = await xanoPaymentRequest<Record<string, any>>(`deposit/address?${params.toString()}`, { method: 'GET' }, true)
  const body = response?.data && typeof response.data === 'object' ? response.data : response
  return {
    asset,
    network,
    address: body?.address ? String(body.address) : null,
    memo: body?.memo ? String(body.memo) : null,
    label: body?.label ? String(body.label) : null,
    instructions: body?.instructions ? String(body.instructions) : null,
    configured: Boolean(body?.configured),
    confirmations: Number(body?.confirmations ?? 19),
    min_amount: Number(body?.min_amount ?? 1000),
    max_amount: body?.max_amount != null ? Number(body.max_amount) : null,
  }
}

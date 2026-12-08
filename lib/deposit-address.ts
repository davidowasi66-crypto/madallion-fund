import type { CryptoNetwork, Stablecoin } from '@/lib/stablecoins'

export type DepositAddressInfo = {
  asset: Stablecoin
  network: CryptoNetwork
  address: string | null
  configured: boolean
  confirmations: number
}

export function depositAddressKey(asset: Stablecoin, network: CryptoNetwork) {
  return ['deposit-address', asset, network] as const
}

export async function getDepositAddress(asset: Stablecoin, network: CryptoNetwork): Promise<DepositAddressInfo> {
  const params = new URLSearchParams({ asset, network })
  const response = await fetch(`/api/deposit-address?${params.toString()}`, { cache: 'no-store' })
  if (!response.ok) {
    let message = 'Unable to load the deposit address.'
    try {
      const body = await response.json()
      if (body?.error) message = String(body.error)
    } catch {}
    throw new Error(message)
  }
  return (await response.json()) as DepositAddressInfo
}

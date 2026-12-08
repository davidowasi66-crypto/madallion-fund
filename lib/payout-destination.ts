import { getPayoutDestination } from '@/lib/investment-api'
import {
  isCryptoNetwork,
  isStablecoin,
  maskCryptoAddress,
  type CryptoNetwork,
  type Stablecoin,
} from '@/lib/stablecoins'

export type PayoutDestination = {
  asset: Stablecoin
  network: CryptoNetwork
  address_masked?: string
  address_last4?: string
  memo?: string | null
  updated_at?: string
}

const record = (value: unknown): Record<string, any> | null =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, any>) : null

export function normalizePayoutDestination(response: unknown): PayoutDestination | null {
  const body = record(response)
  if (!body) return null
  const value =
    record(body.data?.payout_destination) ??
    record(body.payout_destination) ??
    record(body.data) ??
    body
  if (!value) return null

  const asset = String(value.asset ?? value.currency ?? '').trim().toUpperCase()
  const network = String(value.network ?? '').trim().toUpperCase()
  if (!isStablecoin(asset) || !isCryptoNetwork(network)) return null

  const address = typeof value.address === 'string' ? value.address : ''
  const masked = String(value.address_masked ?? value.addressMasked ?? '').trim()
  const last4 = String(value.address_last4 ?? value.addressLast4 ?? '').trim()
  if (!masked && !last4 && !address) return null

  return {
    asset,
    network,
    address_masked: masked || (address ? maskCryptoAddress(address) : undefined),
    address_last4: last4 || (address ? address.slice(-4) : undefined),
    memo: value.memo == null || value.memo === '' ? null : String(value.memo),
    updated_at: value.updated_at == null ? undefined : String(value.updated_at),
  }
}

export async function loadPayoutDestination(): Promise<PayoutDestination | null> {
  try {
    return normalizePayoutDestination(await getPayoutDestination())
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error ?? '')
    if (/^404\b/.test(message) || /Unable to locate var: .*payout_destination/i.test(message)) return null
    throw error
  }
}

export const PAYOUT_DESTINATION_SWR_KEY = 'member-payout-destination'

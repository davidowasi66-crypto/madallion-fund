import { NextResponse } from 'next/server'
import {
  isCryptoNetwork,
  isNetworkAllowed,
  isStablecoin,
  NETWORK_CONFIRMATIONS,
} from '@/lib/stablecoins'

export const dynamic = 'force-dynamic'

function configuredAddress(asset: string, network: string): string | null {
  const keys = [
    `DEPOSIT_ADDRESS_${asset}_${network}`,
    `DEPOSIT_ADDRESS_${network}_${asset}`,
    `DEPOSIT_ADDRESS_${network}`,
    `NEXT_PUBLIC_DEPOSIT_ADDRESS_${asset}_${network}`,
    `NEXT_PUBLIC_DEPOSIT_ADDRESS_${network}`,
  ]
  for (const key of keys) {
    const value = process.env[key]?.trim()
    if (value) return value
  }
  return null
}

export async function GET(request: Request) {
  const url = new URL(request.url)
  const asset = String(url.searchParams.get('asset') ?? '').trim().toUpperCase()
  const network = String(url.searchParams.get('network') ?? '').trim().toUpperCase()

  if (!isStablecoin(asset) || !isCryptoNetwork(network) || !isNetworkAllowed(asset, network)) {
    return NextResponse.json(
      { error: 'Choose a supported stablecoin and network.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    )
  }

  const address = configuredAddress(asset, network)
  return NextResponse.json(
    {
      asset,
      network,
      address,
      configured: Boolean(address),
      confirmations: NETWORK_CONFIRMATIONS[network],
    },
    { headers: { 'Cache-Control': 'no-store' } },
  )
}

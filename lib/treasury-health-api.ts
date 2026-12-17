export type TreasuryWalletBalance = {
  address: string | null
  balance: number | null
  error?: string | null
}

export type TreasuryRailHealth = {
  network: string
  asset: string
  label: string
  hot: TreasuryWalletBalance
  cold: TreasuryWalletBalance
  total: number | null
  error: string | null
}

export type TreasuryHealthResponse = {
  generated_at: number
  configured: boolean
  rails: TreasuryRailHealth[]
  totals: {
    hot: number | null
    cold: number | null
    total: number | null
  }
  errors: string[]
}

export async function getTreasuryRailHealth(): Promise<TreasuryHealthResponse> {
  const response = await fetch('/api/admin/treasury/rail-health', {
    credentials: 'include',
    cache: 'no-store',
  })
  const body = await response.json().catch(() => null)
  if (!response.ok) throw new Error(body?.error || 'Unable to load treasury rail health')
  return body as TreasuryHealthResponse
}

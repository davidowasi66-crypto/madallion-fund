import { xanoRequest } from '@/lib/xano-auth'
import { unwrapList } from '@/lib/investment-api'

export type PublicProof = {
  id: string
  kind: string
  amount: number
  currency: string
  status: string
  created_at?: string | number
  member: string
  reference?: string
  share_url?: string
  tx_hash?: string
  network?: string
  is_sample: boolean
}

function httpsUrl(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && !url.username && !url.password ? url.toString() : undefined
  } catch {
    return undefined
  }
}

function maskName(value: unknown): string {
  const raw = String(value ?? '').trim()
  if (!raw) return 'Verified member'
  const parts = raw.split(/\s+/).filter(Boolean)
  const first = parts[0] ?? 'Member'
  const last = parts.length > 1 ? parts[parts.length - 1] : ''
  return `${first.slice(0, 2)}***${last ? ` ${last.slice(0, 1)}.` : ''}`
}

function optionalString(value: unknown): string | undefined {
  if (value == null || value === '') return undefined
  return String(value)
}

function normalizeActivityProof(row: Record<string, any>, index: number): PublicProof | null {
  const kind = String(row.type ?? row.kind ?? row.event_type ?? row.transaction_type ?? '').toLowerCase()
  const isPayout = kind.includes('payout') || kind.includes('maturity')
  const isWithdrawal = kind.includes('withdraw') || kind.includes('cashout') || kind.includes('cash out')
  const isDeposit = kind.includes('deposit')
  if (!isPayout && !isWithdrawal && !isDeposit) return null

  const rawCurrency = String(row.currency ?? row.currency_code ?? '').trim().toUpperCase()
  const currency = ['USDT', 'USDC', 'USD', '$'].includes(rawCurrency)
    ? rawCurrency === 'USDC' ? 'USDC' : 'USDT'
    : ''
  if (!currency) return null

  const amount = Number(row.amount ?? row.value ?? row.total_amount ?? 0)
  if (!Number.isFinite(amount) || amount <= 0) return null

  return {
    id: String(row.id ?? row.event_id ?? row.transaction_id ?? `feed-${index}`),
    kind: isPayout ? 'Maturity payout' : isWithdrawal ? 'Withdrawal paid' : 'Deposit confirmed',
    amount: Math.abs(amount),
    currency,
    status: optionalString(row.status) ?? 'Recorded',
    created_at: row.created_at ?? row.createdAt ?? row.timestamp ?? row.date,
    member: maskName(row.display_name ?? row.displayName ?? row.alias ?? row.public_name ?? row.name),
    reference: optionalString(row.reference ?? row.txn_ref ?? row.payment_reference),
    share_url: httpsUrl(row.share_url ?? row.signed_share_url ?? row.proof_url),
    tx_hash: optionalString(row.tx_hash ?? row.txid ?? row.tx_id ?? row.txid_in ?? row.txid_out ?? row.transaction_hash ?? row.hash),
    network: optionalString(row.network ?? row.chain ?? row.payout_network),
    is_sample: false,
  }
}

/** Public proof cards use the sanitized public activity feed. */
export async function getPublicProofs(): Promise<{ rows: PublicProof[]; available: boolean }> {
  try {
    const payload = await xanoRequest('/api:ledger-api/activity/feed', { method: 'GET' })
    const rows = unwrapList(payload, ['items', 'activities', 'events', 'feed', 'data'])
      .map(normalizeActivityProof)
      .filter((row): row is PublicProof => row !== null)
    return { rows, available: rows.length > 0 }
  } catch {
    return { rows: [], available: false }
  }
}

const SAMPLE_ANCHOR = Date.now()

export function sampleProofs(): PublicProof[] {
  const rows = [
    ['Withdrawal paid', 850, 'Completed', 1000 * 60 * 38, 'Ad*** O.'],
    ['Deposit confirmed', 500, 'Credited', 1000 * 60 * 96, 'Ch*** E.'],
    ['Maturity payout', 1_240, 'Paid', 1000 * 60 * 60 * 5, 'Fu*** A.'],
    ['Withdrawal paid', 325, 'Completed', 1000 * 60 * 60 * 11, 'Bl*** K.'],
    ['Deposit confirmed', 2_400, 'Credited', 1000 * 60 * 60 * 19, 'Ol*** M.'],
    ['Referral payment', 10, 'Credited', 1000 * 60 * 60 * 27, 'Ai*** D.'],
  ] as const

  return rows.map(([kind, amount, status, offset, member], index) => ({
    id: `sample-${index}`,
    kind,
    amount,
    currency: 'USDT',
    status,
    created_at: SAMPLE_ANCHOR - offset,
    member,
    reference: `MDL-${String(4820 + index).padStart(4, '0')}`,
    is_sample: true,
  }))
}

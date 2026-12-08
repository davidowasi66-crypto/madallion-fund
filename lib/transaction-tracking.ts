import { explorerTxUrl, isCryptoNetwork, NETWORK_CONFIRMATIONS, type CryptoNetwork } from '@/lib/stablecoins'

export type OnChainStage = 'broadcast' | 'confirming' | 'settled' | 'failed'
export type TransactionKind = 'deposit' | 'withdrawal' | 'other'

export type TransactionTracking = {
  kind: TransactionKind
  network: CryptoNetwork | null
  txHash: string | null
  explorerUrl: string | null
  stage: OnChainStage
  delayed: boolean
  confirmations: number | null
  statusLabel: string
}

function record(value: unknown): Record<string, any> {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, any>) : {}
}

function text(value: unknown): string {
  return value == null ? '' : String(value).trim()
}

export function transactionKind(row: Record<string, any>): TransactionKind {
  const combined = [row.type, row.kind, row.description, row.narration, row.category]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
  if (/withdraw|cash.?out|payout|disbur/.test(combined)) return 'withdrawal'
  if (/deposit|fund|credit/.test(combined)) return 'deposit'
  return 'other'
}

export function transactionNetwork(row: Record<string, any>): CryptoNetwork | null {
  const metadata = record(row.metadata)
  const proof = record(metadata.deposit_proof)
  const value = text(proof.network ?? metadata.network ?? metadata.asset_network ?? row.network ?? row.payout_network).toUpperCase()
  return isCryptoNetwork(value) ? value : null
}

export function transactionHash(row: Record<string, any>): string | null {
  const metadata = record(row.metadata)
  const proof = record(metadata.deposit_proof)
  const value = text(
    proof.tx_hash ??
      metadata.tx_hash ??
      metadata.txHash ??
      metadata.transaction_hash ??
      metadata.transactionHash ??
      row.tx_hash ??
      row.txHash ??
      row.transaction_hash,
  )
  return value || null
}

export function transactionTracking(row: Record<string, any>, now = Date.now()): TransactionTracking {
  const kind = transactionKind(row)
  const network = transactionNetwork(row)
  const txHash = transactionHash(row)
  const metadata = record(row.metadata)
  const status = `${text(row.status)} ${text(metadata.provider_status)}`.toLowerCase()
  const createdAt = Number(row.created_at ?? row.createdAt ?? row.date ?? 0)
  const age = createdAt > 0 ? now - createdAt : 0

  let stage: OnChainStage = 'broadcast'
  if (/failed|rejected|void|error/.test(status)) stage = 'failed'
  else if (/completed|confirmed|settled|credited|posted|approved|paid|success/.test(status)) stage = 'settled'
  else if (txHash) stage = 'confirming'

  const delayed = stage !== 'settled' && stage !== 'failed' && age > 45 * 60_000
  const statusLabel =
    stage === 'settled'
      ? 'Settled'
      : stage === 'failed'
        ? 'Failed'
        : delayed
          ? 'Delayed'
          : stage === 'confirming'
            ? 'Confirming'
            : kind === 'withdrawal'
              ? 'Awaiting approval'
              : 'Awaiting broadcast'

  return {
    kind,
    network,
    txHash,
    explorerUrl: network && txHash ? explorerTxUrl(network, txHash) : null,
    stage,
    delayed,
    confirmations: network ? NETWORK_CONFIRMATIONS[network] : null,
    statusLabel,
  }
}

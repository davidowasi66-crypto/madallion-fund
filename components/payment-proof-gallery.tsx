'use client'

import useSWR from 'swr'
import { useMemo } from 'react'
import { BadgeCheck, ExternalLink, FileCheck2 } from 'lucide-react'
import { getPublicProofs, sampleProofs, type PublicProof } from '@/lib/public-proofs-api'
import { explorerTxUrl, isCryptoNetwork, type CryptoNetwork } from '@/lib/stablecoins'
import { antiThrottleSwrConfig } from '@/lib/swr'

const money = (value: number, currency: string) => `${(Number.isFinite(value) ? value : 0).toLocaleString('en-US')} ${currency}`.trim()

function proofDate(value: unknown): string {
  if (value == null || value === '') return 'Date not shown'
  const numeric = Number(value)
  const date = Number.isFinite(numeric) ? new Date(numeric < 1e12 ? numeric * 1000 : numeric) : new Date(String(value))
  return Number.isNaN(date.getTime())
    ? 'Date not shown'
    : date.toLocaleDateString('en-US', { dateStyle: 'medium' })
}

const NETWORK_ALIASES: Record<string, CryptoNetwork> = {
  tron: 'TRC20',
  trc20: 'TRC20',
  ethereum: 'ERC20',
  erc20: 'ERC20',
  bsc: 'BEP20',
  bep20: 'BEP20',
  solana: 'SOLANA',
  sol: 'SOLANA',
  polygon: 'POLYGON',
  matic: 'POLYGON',
  base: 'BASE',
}

function proofNetwork(value?: string): CryptoNetwork | null {
  if (!value) return null
  const upper = value.trim().toUpperCase()
  if (isCryptoNetwork(upper)) return upper as CryptoNetwork
  return NETWORK_ALIASES[value.trim().toLowerCase()] ?? null
}

function ProofCard({ proof }: { proof: PublicProof }) {
  const txHash = proof.tx_hash?.trim()
  const network = proofNetwork(proof.network)
  const txUrl = txHash && network ? explorerTxUrl(network, txHash) : null
  const shortTx = txHash ? `${txHash.slice(0, 8)}…${txHash.slice(-6)}` : null

  return (
    <article className="relative overflow-hidden rounded-2xl border border-white/10 bg-white/[.03] p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className={`flex size-8 items-center justify-center rounded-full ${proof.is_sample ? 'bg-[#C7A566]/10 text-[#E7C98F]' : 'bg-[#B9F47F]/10 text-[#D9FFB2]'}`} aria-hidden="true">
            <FileCheck2 size={15} />
          </span>
          <div>
            <p className="text-[11px] font-semibold text-[#F3F6F2]">{proof.kind}</p>
            <p className="mt-0.5 text-[10px] text-[#9EB0A8]">{proof.status}</p>
          </div>
        </div>
        <span className={`rounded-full px-2 py-1 text-[9px] font-bold uppercase tracking-[.12em] ${proof.is_sample ? 'bg-[#C7A566]/10 text-[#E7C98F]' : 'bg-[#B9F47F]/10 text-[#D9FFB2]'}`}>
          {proof.is_sample ? 'Preview' : 'Live'}
        </span>
      </div>
      <p className="mt-4 text-2xl font-semibold tracking-tight text-[#F3F6F2]">{money(proof.amount, proof.currency)}</p>
      <p className="mt-1 text-[11px] text-[#9EB0A8]">{proof.member} · {proofDate(proof.created_at)}</p>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-2 text-[10px] text-[#A8C7B8]">
        <span className="font-mono">{proof.reference ?? 'Reference withheld'}</span>
        <span className="flex items-center gap-3">
          {txUrl && shortTx ? (
            <a href={txUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-mono text-[#9EB0A8] transition hover:text-[#D9FFB2]">
              Tx {shortTx} <ExternalLink size={10} aria-hidden="true" />
            </a>
          ) : null}
          {proof.share_url ? (
            <a href={proof.share_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-semibold text-[#B9F47F]">
              Open proof <ExternalLink size={10} aria-hidden="true" />
            </a>
          ) : (
            <span>{proof.is_sample ? 'Illustrative' : 'Permissioned'}</span>
          )}
        </span>
      </div>
    </article>
  )
}

export function PaymentProofGallery() {
  const { data, isLoading } = useSWR('public-payment-proofs', getPublicProofs, antiThrottleSwrConfig)
  const samples = useMemo(() => sampleProofs(), [])
  const live = data?.rows ?? []

  return (
    <section className="mt-8 rounded-[2rem] border border-[#C7A566]/20 bg-[#081421]/90 p-4 sm:p-6" aria-labelledby="payment-proof-title">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[.18em] text-[#C7A566]">Payment proof</p>
          <h2 id="payment-proof-title" className="mt-1 text-xl font-semibold text-[#F3F6F2]">Permissioned receipts and payouts</h2>
          <p className="mt-1 max-w-2xl text-xs leading-5 text-[#9EB0A8]">
            Live cards appear only when the ledger returns a public, member-permissioned proof. Preview cards show the format and are never counted as live activity.
          </p>
        </div>
        <span className="inline-flex w-fit items-center gap-1.5 rounded-full border border-[#B9F47F]/25 bg-[#B9F47F]/10 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[.12em] text-[#D9FFB2]">
          <BadgeCheck size={12} aria-hidden="true" /> Permissioned
        </span>
      </div>

      {isLoading && <p className="mt-5 text-sm text-[#9EB0A8]">Checking for permissioned proof…</p>}

      {live.length > 0 && (
        <div className="mt-5">
          <p className="text-[10px] font-bold uppercase tracking-[.14em] text-[#B9F47F]">Live public proof</p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {live.map((proof) => <ProofCard key={`live-${proof.id}`} proof={proof} />)}
          </div>
        </div>
      )}

      <div className="mt-5">
        <p className="text-[10px] font-bold uppercase tracking-[.14em] text-[#E7C98F]">Preview proof</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {(live.length ? samples.slice(0, 3) : samples).map((proof) => (
            <ProofCard key={proof.id} proof={proof} />
          ))}
        </div>
      </div>
    </section>
  )
}

'use client'

import { useEffect, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import useSWR from 'swr'
import { BadgeCheck, ExternalLink, FileCheck2, Search, ShieldAlert } from 'lucide-react'
import { certificateIsVerified } from '@/lib/certificate-verification'
import { getPublicWithdrawalCertificate } from '@/lib/withdrawal-certificate-api'
import { explorerTxUrl, isCryptoNetwork, type CryptoNetwork } from '@/lib/stablecoins'
import { maskMemberName } from '@/lib/shareable-image'

function titleCase(value: string): string {
  return value.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/\b\w/g, (letter) => letter.toUpperCase())
}

const NETWORK_ALIASES: Record<string, CryptoNetwork> = {
  tron: 'TRC20',
  trc20: 'TRC20',
  ethereum: 'ERC20',
  erc20: 'ERC20',
  bsc: 'BEP20',
  bep20: 'BEP20',
  polygon: 'POLYGON',
  matic: 'POLYGON',
  solana: 'SOLANA',
  sol: 'SOLANA',
  base: 'BASE',
}

function explorerNetwork(value?: string): CryptoNetwork | null {
  if (!value) return null
  const upper = value.trim().toUpperCase()
  if (isCryptoNetwork(upper)) return upper as CryptoNetwork
  return NETWORK_ALIASES[value.trim().toLowerCase()] ?? null
}

export function PublicProofVerification() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const reference = searchParams.get('ref') ?? ''
  const withdrawalId = searchParams.get('withdrawal_id') ?? searchParams.get('id') ?? ''
  const lookup = withdrawalId || reference
  const [query, setQuery] = useState(lookup)

  useEffect(() => {
    setQuery(lookup)
  }, [lookup])

  const { data: certificate, isLoading, error } = useSWR(
    lookup ? ['public-withdrawal-certificate', lookup] : null,
    () => getPublicWithdrawalCertificate(lookup),
  )

  const status = certificate?.status ?? ''
  const verified = certificate ? certificateIsVerified(certificate.is_verified, status) : false
  const displayReference = certificate?.reference ?? certificate?.payout_reference ?? reference
  const amount = certificate?.display_amount ?? certificate?.amount
  const asset = String(certificate?.payout_asset ?? certificate?.currency ?? 'USDT').toUpperCase() === 'USDC' ? 'USDC' : 'USDT'
  const network = certificate?.payout_network
  const addressMasked = certificate?.payout_address_masked
  const txHash = certificate?.txid ?? certificate?.tx_hash ?? certificate?.transaction_hash ?? certificate?.payout_txid
  const explorerNetworkValue = explorerNetwork(network)
  const explorerUrl = certificate?.explorer_url?.startsWith('https://')
    ? certificate.explorer_url
    : txHash && explorerNetworkValue
      ? explorerTxUrl(explorerNetworkValue, txHash)
      : null

  return (
    <section className="mt-8 rounded-[2rem] border border-[#C7A566]/35 bg-[#0b2420] p-5 text-[#eaf2ed] shadow-sm sm:p-6" aria-label="Payment certificate">
      <form
        onSubmit={(event) => {
          event.preventDefault()
          const value = query.trim()
          if (!value) return
          router.push(`/proof?withdrawal_id=${encodeURIComponent(value)}`)
        }}
      >
        <p className="text-[10px] font-bold uppercase tracking-[.18em] text-[#C7A566]">Verify a record</p>
        <p className="mt-1 text-sm text-[#A8C7B8]">Enter a certificate ID, withdrawal ID, or public reference to read the ledger record directly.</p>
        <div className="mt-3 flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#789589]" aria-hidden="true" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="e.g. MDL-4820 or 12345"
              aria-label="Certificate, withdrawal ID, or reference"
              className="w-full rounded-xl border border-white/15 bg-[#06130F] py-2.5 pl-9 pr-3 text-sm text-white outline-none placeholder:text-[#6f8b7d] focus:border-[#C7A566]"
            />
          </div>
          <button
            type="submit"
            disabled={!query.trim()}
            className="rounded-xl bg-[#C7A566] px-4 py-2.5 text-sm font-semibold text-[#171208] disabled:opacity-50"
          >
            Verify
          </button>
        </div>
      </form>

      {!lookup && <p className="mt-4 text-xs text-[#8eaea0]">No record selected yet. Paste an ID above to verify a payout.</p>}

      {lookup && (
        <div className="mt-5 border-t border-white/10 pt-5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-[#C7A566]/15 text-[#E7D3A1]">
                <FileCheck2 size={18} aria-hidden="true" />
              </span>
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[.18em] text-[#C7A566]">Withdrawal certificate</p>
                <h2 className="mt-1 text-xl font-semibold">{verified ? 'Verified payout record' : 'Payout record'}</h2>
                <p className="mt-1 break-all font-mono text-xs text-[#A8C7B8]">{displayReference || `Withdrawal #${lookup}`}</p>
              </div>
            </div>
            {verified ? (
              <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-emerald-400/20 bg-emerald-400/10 px-3 py-1 text-[10px] font-semibold text-emerald-200">
                <BadgeCheck size={13} aria-hidden="true" /> Verified
              </span>
            ) : (
              <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-amber-400/20 bg-amber-400/10 px-3 py-1 text-[10px] font-semibold text-amber-200">
                <ShieldAlert size={13} aria-hidden="true" /> Verification pending
              </span>
            )}
          </div>

          {isLoading && <p className="mt-4 text-xs text-[#8eaea0]">Checking the ledger record…</p>}
          {error && <p className="mt-4 text-xs text-amber-200">This record could not be verified from the ledger.</p>}

          {certificate && (
            <dl className="mt-4 grid gap-3 text-xs sm:grid-cols-3">
              <div>
                <dt className="uppercase tracking-wide text-[#789589]">Status</dt>
                <dd className="mt-1 text-[#eaf2ed]">{titleCase(status || 'Unknown')}</dd>
              </div>
              <div>
                <dt className="uppercase tracking-wide text-[#789589]">Amount</dt>
                <dd className="mt-1 text-[#eaf2ed]">
                  {amount != null
                    ? `${Number(amount).toLocaleString('en-US', { maximumFractionDigits: 2 })} ${asset}`.trim()
                    : '—'}
                </dd>
              </div>
              <div>
                <dt className="uppercase tracking-wide text-[#789589]">Holder</dt>
                <dd className="mt-1 text-[#eaf2ed]">{maskMemberName(certificate.masked_member_name ?? certificate.member_alias)}</dd>
              </div>
              <div>
                <dt className="uppercase tracking-wide text-[#789589]">Network</dt>
                <dd className="mt-1 text-[#eaf2ed]">{network ?? '—'}</dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="uppercase tracking-wide text-[#789589]">Payout wallet</dt>
                <dd className="mt-1 break-all font-mono text-[11px] text-[#eaf2ed]">{addressMasked ?? '—'}</dd>
              </div>
            </dl>
          )}

          {explorerUrl && (
            <a
              href={explorerUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs font-semibold text-[#D9FFB2] hover:border-[#B9F47F]/40"
            >
              View transaction on explorer <ExternalLink size={12} aria-hidden="true" />
            </a>
          )}

          <p className="mt-4 text-xs leading-5 text-[#8eaea0]">
            {verified
              ? 'This page reads the payout status directly from the Madallion ledger. It does not expose account access or full member details.'
              : 'This page reads the payout status directly from the Madallion ledger. The record is not marked as settled, so it is not presented as verified.'}
          </p>
        </div>
      )}
    </section>
  )
}

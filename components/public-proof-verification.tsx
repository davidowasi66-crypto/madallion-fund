'use client'

import { useSearchParams } from 'next/navigation'
import useSWR from 'swr'
import { BadgeCheck, FileCheck2, ShieldAlert } from 'lucide-react'
import { certificateIsVerified } from '@/lib/certificate-verification'
import { getPublicWithdrawalCertificate } from '@/lib/withdrawal-certificate-api'

function titleCase(value: string): string {
  return value.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/\b\w/g, (letter) => letter.toUpperCase())
}

export function PublicProofVerification() {
  const searchParams = useSearchParams()
  const reference = searchParams.get('ref') ?? ''
  const withdrawalId = searchParams.get('withdrawal_id') ?? searchParams.get('id') ?? ''
  const { data: certificate, isLoading, error } = useSWR(
    withdrawalId ? ['public-withdrawal-certificate', withdrawalId] : null,
    () => getPublicWithdrawalCertificate(withdrawalId),
  )

  if (!reference && !withdrawalId) return null

  const status = certificate?.status ?? ''
  const verified = certificate ? certificateIsVerified(certificate.is_verified, status) : false
  const displayReference = certificate?.reference ?? certificate?.payout_reference ?? reference
  const amount = certificate?.display_amount ?? certificate?.amount
  const asset = String(certificate?.payout_asset ?? certificate?.currency ?? 'USDT').toUpperCase() === 'USDC' ? 'USDC' : 'USDT'
  const network = certificate?.payout_network
  const addressMasked = certificate?.payout_address_masked

  return (
    <section className="mt-8 rounded-[2rem] border border-[#C7A566]/35 bg-[#0b2420] p-5 text-[#eaf2ed] shadow-sm sm:p-6" aria-label="Payment certificate">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-[#C7A566]/15 text-[#E7D3A1]">
            <FileCheck2 size={18} aria-hidden="true" />
          </span>
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[.18em] text-[#C7A566]">Withdrawal certificate</p>
            <h2 className="mt-1 text-xl font-semibold">{verified ? 'Verified payout record' : 'Payout record'}</h2>
            <p className="mt-1 break-all font-mono text-xs text-[#A8C7B8]">{displayReference || `Withdrawal #${withdrawalId}`}</p>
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
            <dd className="mt-1 text-[#eaf2ed]">{certificate.masked_member_name ?? certificate.member_alias ?? 'Madallion member'}</dd>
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

      <p className="mt-4 text-xs leading-5 text-[#8eaea0]">
        {verified
          ? 'This page reads the payout status directly from the Madallion ledger. It does not expose account access or full member details.'
          : 'This page reads the payout status directly from the Madallion ledger. The record is not marked as settled, so it is not presented as verified.'}
      </p>
    </section>
  )
}

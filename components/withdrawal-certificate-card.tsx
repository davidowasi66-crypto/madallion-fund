'use client'

import useSWR from 'swr'
import { useEffect, useMemo, useState } from 'react'
import { ArrowRight, BadgeCheck, Banknote, Clock3, Share2 } from 'lucide-react'
import { proofSvg } from '@/components/payment-proof'
import { certificateIsVerified } from '@/lib/certificate-verification'
import { getWithdrawalCertificate } from '@/lib/withdrawal-certificate-api'
import { dateLabel, makeQrDataUrl, money, safeHttpsUrl, stableShareId } from '@/lib/shareable-image'
import type { WithdrawalShareDetails } from '@/components/withdrawal-share-dialog'
import { useMemberReferralCode } from '@/lib/member-referral-code'
import { withReferralCode } from '@/lib/referral-invite'
import { SITE_URL } from '@/lib/site-url'

function titleCase(value: string): string {
  return value.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/\b\w/g, (letter) => letter.toUpperCase())
}

export function WithdrawalCertificateCard({
  withdrawal,
  memberName = '',
  onPreview,
}: {
  withdrawal: WithdrawalShareDetails | null
  memberName?: string
  onPreview?: () => void
}) {
  const [origin, setOrigin] = useState(SITE_URL)
  const [qrDataUrl, setQrDataUrl] = useState('')
  const referralCode = useMemberReferralCode()
  const withdrawalId = withdrawal?.id
  const { data: certificate, isLoading } = useSWR(
    withdrawalId == null ? null : ['withdrawal-certificate', withdrawalId],
    () => getWithdrawalCertificate(withdrawalId!).catch(() => null),
    { revalidateOnFocus: false },
  )

  useEffect(() => {
    if (typeof window !== 'undefined') setOrigin(window.location.origin)
  }, [])

  const status = String(certificate?.status ?? withdrawal?.status ?? 'Processing')
  const verified = certificateIsVerified(certificate?.is_verified, status)
  const signedUrl = verified ? safeHttpsUrl(certificate?.signed_share_url ?? certificate?.share_url) : null
  const holder = certificate?.masked_member_name ?? certificate?.member_alias ?? (memberName.trim() || 'Madallion member')
  const reference = String(certificate?.reference ?? certificate?.payout_reference ?? withdrawal?.reference ?? 'Ledger entry').slice(0, 34)
  const date = dateLabel(certificate?.settled_at ?? certificate?.created_at ?? withdrawal?.createdAt, 'Today')
  const proofId = certificate?.certificate_id ?? stableShareId('MDF-P', [withdrawalId ?? reference, date, 'withdrawal'])
  const verifyUrl = withReferralCode(signedUrl || `${origin}/proof?utm_source=withdrawal_certificate&utm_medium=share&utm_campaign=withdrawal`, referralCode)
  const plansUrl = withReferralCode(`${origin}/plans?utm_source=withdrawal_certificate&utm_medium=share&utm_campaign=withdrawal`, referralCode)
  const displayHost = origin.replace(/^https?:\/\//, '').replace(/\/$/, '')
  const certificateDisplayUrl = (() => {
    if (!signedUrl) return `${displayHost}/proof`
    try {
      return new URL(signedUrl).host
    } catch {
      return displayHost
    }
  })()
  const asset = String(certificate?.payout_asset ?? certificate?.currency ?? withdrawal?.currency ?? 'USDT').toUpperCase() === 'USDC' ? 'USDC' : 'USDT'
  const network = certificate?.payout_network ?? withdrawal?.network
  const addressMasked = certificate?.payout_address_masked ?? withdrawal?.addressMasked
  const amount = money(Math.abs(withdrawal?.amount ?? 0), asset)
  const statusLabel = `${titleCase(status)}${network ? ` · ${network}` : ''}`

  useEffect(() => {
    if (!withdrawal) return
    let active = true
    makeQrDataUrl(verifyUrl)
      .then((value) => {
        if (active) setQrDataUrl(value)
      })
      .catch(() => undefined)
    return () => {
      active = false
    }
  }, [verifyUrl, withdrawal])

  const svg = useMemo(
    () =>
      !withdrawal ? '' : proofSvg({
        typeLabel: 'WITHDRAWAL PROOF',
        headline: 'Payout confirmed',
        holder,
        amount,
        status: statusLabel,
        date,
        reference,
        proofId,
        displayUrl: certificateDisplayUrl,
        plansUrl: withReferralCode(`${displayHost}/plans`, referralCode),
        qrDataUrl,
        accentA: '#ffd38a',
        accentB: '#f5b84b',
        title: 'Withdrawal Certificate',
        verified,
        asset,
        network,
        addressMasked,
      }),
    [withdrawal, holder, amount, statusLabel, date, reference, proofId, certificateDisplayUrl, displayHost, qrDataUrl, verified, asset, network, addressMasked, referralCode],
  )
  const previewSrc = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`

  if (!withdrawal) {
    return (
      <section className="rounded-3xl border border-dashed border-white/15 bg-white/[.035] p-4" aria-label="Withdrawal certificate">
        <div className="flex items-start gap-3">
          <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/5 text-[#E7D3A1]">
            <Banknote size={18} aria-hidden="true" />
          </span>
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[.16em] text-[#C7A566]">Withdrawal certificate</p>
            <h3 className="mt-1 text-sm font-semibold text-white">Your payout proof will appear here</h3>
            <p className="mt-1 text-xs leading-5 text-[#94A69D]">
              Request a withdrawal to generate a shareable certificate with a masked payout record.
            </p>
          </div>
        </div>
      </section>
    )
  }

  return (
    <section className="overflow-hidden rounded-3xl border border-[#C7A566]/25 bg-[#0b2420] p-4" aria-label="Withdrawal certificate">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[.16em] text-[#C7A566]">Withdrawal certificate</p>
          <h3 className="mt-1 text-sm font-semibold text-white">Your payout proof</h3>
          <p className="mt-1 text-xs leading-5 text-[#94A69D]">Masked payout record · no account access is shared.</p>
        </div>
        <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-semibold ${verified ? 'border-emerald-400/25 bg-emerald-400/10 text-emerald-200' : 'border-amber-400/25 bg-amber-400/10 text-amber-200'}`}>
          {verified ? <BadgeCheck size={12} aria-hidden="true" /> : <Clock3 size={12} aria-hidden="true" />}
          {verified ? 'Verified' : 'Pending'}
        </span>
      </div>

      <div className="mt-3 overflow-hidden rounded-2xl border border-[#C7A566]/25 bg-[#062b24] p-1.5">
        <img referrerPolicy="no-referrer" src={previewSrc} alt={`Withdrawal certificate for ${holder}`} className="mx-auto block max-h-80 w-auto rounded-xl" />
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2">
        {[
          ['Amount', amount],
          ['Network', network ?? 'On-chain'],
          ['Reference', reference],
          ['Date', date],
        ].map(([label, value]) => (
          <div key={label} className="rounded-xl border border-white/10 bg-white/[.045] px-2.5 py-2">
            <p className="text-[9px] font-bold uppercase tracking-[.12em] text-[#94A69D]">{label}</p>
            <p className="mt-1 truncate text-[11px] font-semibold text-[#F3F6F2]">{value}</p>
          </div>
        ))}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        {onPreview && (
          <button
            type="button"
            onClick={onPreview}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#b9f47f] px-3.5 py-2.5 text-xs font-semibold text-[#06130F]"
          >
            <Share2 size={14} aria-hidden="true" /> Preview &amp; share
          </button>
        )}
        {signedUrl && (
          <a href={verifyUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#b9f47f] underline underline-offset-4">
            Public certificate <ArrowRight size={12} aria-hidden="true" />
          </a>
        )}
        {isLoading && <span className="text-[10px] text-[#94A69D]">Checking ledger certificate…</span>}
      </div>
    </section>
  )
}

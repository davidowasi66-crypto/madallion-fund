'use client'

import useSWR from 'swr'
import { useEffect, useMemo, useState } from 'react'
import { ArrowDownLeft, ArrowRight, BadgeCheck, Banknote, Clock3, ExternalLink, Share2 } from 'lucide-react'
import { PaymentProof, explorerDetails, proofSvg } from '@/components/payment-proof'
import { certificateIsVerified } from '@/lib/certificate-verification'
import { getWithdrawalCertificate } from '@/lib/withdrawal-certificate-api'
import { dateLabel, makeQrDataUrl, maskMemberName, money, safeHttpsUrl, stableShareId } from '@/lib/shareable-image'
import { useMemberReferralCode } from '@/lib/member-referral-code'
import { withReferralCode } from '@/lib/referral-invite'
import { SITE_URL } from '@/lib/site-url'

export type PaymentCertificateKind = 'deposit' | 'withdrawal'

export type PaymentCertificateDetails = {
  id?: string | number
  amount: number
  currency?: string
  network?: string
  addressMasked?: string
  status?: string
  reference?: string
  createdAt?: string | number
  txHash?: string
}

const CONFIRMED_STATUS = /paid|completed|success|settled|credited|approved/i

const CONFIG = {
  deposit: {
    typeLabel: 'DEPOSIT PROOF',
    headline: 'Deposit confirmed',
    title: 'Deposit Certificate',
    accentA: '#d9f7a8',
    accentB: '#8fe35c',
    eyebrow: 'Deposit certificate',
    heading: 'Your deposit proof',
    description: 'Masked deposit record · no account access is shared.',
    emptyTitle: 'Your deposit proof will appear here',
    emptyBody: 'Make a deposit to generate a shareable certificate with a masked payment record.',
    proofPrefix: 'MDF-D',
    utmCampaign: 'deposit',
  },
  withdrawal: {
    typeLabel: 'WITHDRAWAL PROOF',
    headline: 'Payout confirmed',
    title: 'Withdrawal Certificate',
    accentA: '#ffd38a',
    accentB: '#f5b84b',
    eyebrow: 'Withdrawal certificate',
    heading: 'Your payout proof',
    description: 'Masked payout record · no account access is shared.',
    emptyTitle: 'Your payout proof will appear here',
    emptyBody: 'Request a withdrawal to generate a shareable certificate with a masked payout record.',
    proofPrefix: 'MDF-P',
    utmCampaign: 'withdrawal',
  },
} as const

function titleCase(value: string): string {
  return value.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/\b\w/g, (letter) => letter.toUpperCase())
}

function transactionFrom(payment: PaymentCertificateDetails) {
  return {
    id: payment.id,
    type: 'deposit',
    amount: payment.amount,
    currency: payment.currency,
    status: payment.status,
    created_at: payment.createdAt,
    reference: payment.reference,
    network: payment.network,
    payout_address_masked: payment.addressMasked,
    tx_hash: payment.txHash,
  }
}

export function PaymentCertificateCard({
  kind,
  payment,
  memberName = '',
  onPreview,
}: {
  kind: PaymentCertificateKind
  payment: PaymentCertificateDetails | null
  memberName?: string
  onPreview?: () => void
}) {
  const config = CONFIG[kind]
  const [origin, setOrigin] = useState(SITE_URL)
  const [qrDataUrl, setQrDataUrl] = useState('')
  const referralCode = useMemberReferralCode()
  const paymentId = payment?.id
  const { data: certificate, isLoading } = useSWR(
    kind === 'withdrawal' && paymentId != null ? ['withdrawal-certificate', paymentId] : null,
    () => getWithdrawalCertificate(paymentId!).catch(() => null),
    { revalidateOnFocus: false },
  )

  useEffect(() => {
    if (typeof window !== 'undefined') setOrigin(window.location.origin)
  }, [])

  const status = String(certificate?.status ?? payment?.status ?? 'Processing')
  const verified = kind === 'withdrawal'
    ? certificateIsVerified(certificate?.is_verified, status)
    : CONFIRMED_STATUS.test(status)
  const signedUrl = kind === 'withdrawal' && verified
    ? safeHttpsUrl(certificate?.signed_share_url ?? certificate?.share_url)
    : null
  const holder = maskMemberName(certificate?.masked_member_name ?? certificate?.member_alias ?? memberName)
  const reference = String(certificate?.reference ?? certificate?.payout_reference ?? payment?.reference ?? 'Ledger entry').slice(0, 34)
  const date = dateLabel(certificate?.settled_at ?? certificate?.created_at ?? payment?.createdAt, 'Today')
  const proofId = certificate?.certificate_id ?? stableShareId(config.proofPrefix, [paymentId ?? reference, date, kind])
  const verifyUrl = withReferralCode(
    signedUrl || `${origin}/proof?utm_source=${kind}_certificate&utm_medium=share&utm_campaign=${config.utmCampaign}`,
    referralCode,
  )
  const plansUrl = withReferralCode(
    `${origin}/plans?utm_source=${kind}_certificate&utm_medium=share&utm_campaign=${config.utmCampaign}`,
    referralCode,
  )
  const displayHost = origin.replace(/^https?:\/\//, '').replace(/\/$/, '')
  const certificateDisplayUrl = (() => {
    if (!signedUrl) return `${displayHost}/proof`
    try {
      return new URL(signedUrl).host
    } catch {
      return displayHost
    }
  })()
  const asset = String(certificate?.payout_asset ?? certificate?.currency ?? payment?.currency ?? 'USDT').toUpperCase() === 'USDC' ? 'USDC' : 'USDT'
  const network = certificate?.payout_network ?? payment?.network
  const addressMasked = certificate?.payout_address_masked ?? payment?.addressMasked
  const txHash = String(
    certificate?.txid ?? certificate?.tx_hash ?? certificate?.transaction_hash ?? certificate?.payout_txid ?? payment?.txHash ?? '',
  ).trim()
  const explorer = explorerDetails(network, txHash, certificate?.explorer_url)
  const amount = money(Math.abs(payment?.amount ?? 0), asset)
  const statusLabel = `${titleCase(status)}${network ? ` · ${network}` : ''}`

  useEffect(() => {
    if (!payment) return
    let active = true
    makeQrDataUrl(explorer.url || verifyUrl)
      .then((value) => {
        if (active) setQrDataUrl(value)
      })
      .catch(() => undefined)
    return () => {
      active = false
    }
  }, [verifyUrl, payment, explorer.url])

  const svg = useMemo(
    () =>
      !payment ? '' : proofSvg({
        typeLabel: config.typeLabel,
        headline: config.headline,
        holder,
        amount,
        status: statusLabel,
        date,
        reference,
        proofId,
        displayUrl: certificateDisplayUrl,
        plansUrl: withReferralCode(`${displayHost}/plans`, referralCode),
        qrDataUrl,
        accentA: config.accentA,
        accentB: config.accentB,
        title: config.title,
        verified,
        asset,
        network,
        addressMasked,
        txHash: explorer.txHash,
        explorerName: explorer.name,
        explorerUrl: explorer.url,
      }),
    [payment, config, holder, amount, statusLabel, date, reference, proofId, certificateDisplayUrl, displayHost, qrDataUrl, verified, asset, network, addressMasked, explorer, referralCode],
  )
  const previewSrc = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
  const EmptyIcon = kind === 'deposit' ? ArrowDownLeft : Banknote

  if (!payment) {
    return (
      <section className="rounded-3xl border border-dashed border-white/15 bg-white/[.035] p-4" aria-label={config.eyebrow}>
        <div className="flex items-start gap-3">
          <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/5 text-[#E7D3A1]">
            <EmptyIcon size={18} aria-hidden="true" />
          </span>
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[.16em] text-[#C7A566]">{config.eyebrow}</p>
            <h3 className="mt-1 text-sm font-semibold text-white">{config.emptyTitle}</h3>
            <p className="mt-1 text-xs leading-5 text-[#94A69D]">{config.emptyBody}</p>
          </div>
        </div>
      </section>
    )
  }

  return (
    <section className="overflow-hidden rounded-3xl border border-[#C7A566]/25 bg-[#0b2420] p-4" aria-label={config.eyebrow}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[.16em] text-[#C7A566]">{config.eyebrow}</p>
          <h3 className="mt-1 text-sm font-semibold text-white">{config.heading}</h3>
          <p className="mt-1 text-xs leading-5 text-[#94A69D]">{config.description}</p>
        </div>
        <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-semibold ${verified ? 'border-emerald-400/25 bg-emerald-400/10 text-emerald-200' : 'border-amber-400/25 bg-amber-400/10 text-amber-200'}`}>
          {verified ? <BadgeCheck size={12} aria-hidden="true" /> : <Clock3 size={12} aria-hidden="true" />}
          {verified ? (kind === 'deposit' ? 'Confirmed' : 'Verified') : 'Pending'}
        </span>
      </div>

      <div className="mt-3 overflow-hidden rounded-2xl border border-[#C7A566]/25 bg-[#062b24] p-1.5">
        <a href={explorer.url || verifyUrl} target="_blank" rel="noopener noreferrer" className="block" aria-label={`Open ${explorer.name} to verify this ${kind}`}>
          <img referrerPolicy="no-referrer" src={previewSrc} alt={`${config.eyebrow} for ${holder}`} className="mx-auto block max-h-80 w-auto rounded-xl" />
        </a>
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

      <div className="mt-3 rounded-2xl border border-[#C7A566]/35 bg-[#0B2B23] p-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[9px] font-black uppercase tracking-[.2em] text-[#C7A566]">On-chain verification</p>
            <p className="mt-1 text-base font-black text-white">{explorer.name}</p>
            <p className="mt-0.5 text-[10px] font-semibold uppercase tracking-[.14em] text-[#94A69D]">{asset}{network ? ` · ${network}` : ''}</p>
          </div>
          <span className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-1 text-[9px] font-black uppercase tracking-[.12em] ${verified ? 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200' : 'border-amber-400/30 bg-amber-400/10 text-amber-200'}`}>
            <BadgeCheck size={11} aria-hidden="true" /> {verified ? 'Verified' : 'Pending'}
          </span>
        </div>
        <div className="mt-2 rounded-xl border border-white/10 bg-black/25 p-2.5">
          <p className="text-[9px] font-bold uppercase tracking-[.14em] text-[#94A69D]">Transaction hash</p>
          <p className="mt-1 break-all font-mono text-[10px] leading-4 text-[#E7D3A1]">{txHash || 'Awaiting transaction hash'}</p>
        </div>
        {qrDataUrl && explorer.url && (
          <div className="mt-2 flex items-center gap-3 rounded-xl border border-white/10 bg-white/[.03] p-2">
            <img src={qrDataUrl} alt={`Scan to open ${explorer.name}`} className="size-16 shrink-0 rounded-md bg-white p-1" />
            <div>
              <p className="text-[9px] font-bold uppercase tracking-[.14em] text-[#94A69D]">Scan to verify</p>
              <p className="mt-1 text-[10px] font-semibold text-[#E7D3A1]">Opens {explorer.name}</p>
            </div>
          </div>
        )}
        {explorer.url ? (
          <a href={explorer.url} target="_blank" rel="noopener noreferrer" className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-[#C7A566] px-3 py-2.5 text-[11px] font-black uppercase tracking-[.1em] text-[#06130F] transition hover:bg-[#E7D3A1]">
            <ExternalLink size={13} aria-hidden="true" /> Open on {explorer.name}
          </a>
        ) : (
          <p className="mt-2 rounded-xl border border-white/10 bg-white/[.03] px-3 py-2 text-center text-[10px] text-[#94A69D]">Explorer link appears after the transaction is broadcast.</p>
        )}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        {kind === 'deposit' ? (
          <PaymentProof
            transaction={transactionFrom(payment)}
            memberName={memberName}
            triggerLabel="Preview & share"
            triggerClassName="inline-flex items-center justify-center gap-2 rounded-xl bg-[#b9f47f] px-3.5 py-2.5 text-xs font-semibold text-[#06130F]"
          />
        ) : onPreview && verified ? (
          <button
            type="button"
            onClick={onPreview}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#b9f47f] px-3.5 py-2.5 text-xs font-semibold text-[#06130F]"
          >
            <Share2 size={14} aria-hidden="true" /> Preview &amp; share
          </button>
        ) : null}
        {signedUrl && (
          <a href={verifyUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#b9f47f] underline underline-offset-4">
            Public certificate <ArrowRight size={12} aria-hidden="true" />
          </a>
        )}
        {kind === 'withdrawal' && isLoading && <span className="text-[10px] text-[#94A69D]">Checking ledger certificate…</span>}
      </div>
    </section>
  )
}

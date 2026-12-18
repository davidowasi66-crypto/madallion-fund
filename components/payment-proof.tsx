'use client'

import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import useSWR from 'swr'
import { CheckCircle2, Copy, Download, Link2, Share2, X } from 'lucide-react'
import { dateLabel, makeQrDataUrl, money, renderPng, safeHttpsUrl, saveFile, shareImage, stableShareId, xml } from '@/lib/shareable-image'
import { createWithdrawalCertificateShare, getWithdrawalCertificate } from '@/lib/withdrawal-certificate-api'
import { certificateIsVerified } from '@/lib/certificate-verification'
import { useMemberReferralCode } from '@/lib/member-referral-code'
import { withReferralCode } from '@/lib/referral-invite'
import { SITE_URL } from '@/lib/site-url'
import { SocialShareButtons } from '@/components/social-share-buttons'
import { useDialogBehavior } from '@/lib/use-dialog-behavior'

type Row = Record<string, any>

function titleCase(value: string): string {
  return value.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/\b\w/g, (letter) => letter.toUpperCase())
}

export function proofSvg({
  typeLabel,
  headline,
  holder,
  amount,
  status,
  date,
  reference,
  proofId,
  displayUrl,
  plansUrl,
  qrDataUrl,
  accentA,
  accentB,
  title = 'Payment Proof',
  verified,
  asset = 'USDT',
  network,
  addressMasked,
}: {
  typeLabel: string
  headline: string
  holder: string
  amount: string
  status: string
  date: string
  reference: string
  proofId: string
  displayUrl: string
  plansUrl: string
  qrDataUrl: string
  accentA: string
  accentB: string
  title?: string
  verified: boolean
  asset?: string
  network?: string
  addressMasked?: string
}) {
  const nameSize = holder.length > 28 ? 32 : holder.length > 20 ? 38 : 46
  const urlSize = displayUrl.length > 50 ? 17 : displayUrl.length > 40 ? 20 : displayUrl.length > 30 ? 23 : 27
  const assetLabel = xml(asset.toUpperCase() === 'USDC' ? 'USDC' : 'USDT')
  const networkLabel = network ? xml(network) : 'On-chain'
  const watermark = verified ? 'VERIFIED BY MADALLION FUND' : 'UNVERIFIED RECORD'
  const sealColor = verified ? accentA : '#f5b84b'
  const sealLabel = verified ? 'VERIFIED' : 'PENDING'
  const sealPath = verified
    ? `<path d="M-20 1l14 14 28-31" fill="none" stroke="${accentA}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>`
    : '<path d="M0 -20v28M0 20v2" fill="none" stroke="#f5b84b" stroke-width="7" stroke-linecap="round"/>'

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350" viewBox="0 0 1080 1350">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        <stop stop-color="#041f1a"/><stop offset=".46" stop-color="#0b4537"/><stop offset=".78" stop-color="#082c25"/><stop offset="1" stop-color="#03100d"/>
      </linearGradient>
      <linearGradient id="accent" x1="0" y1="0" x2="1" y2="0">
        <stop stop-color="${accentA}"/><stop offset="1" stop-color="${accentB}"/>
      </linearGradient>
      <linearGradient id="gold" x1="0" y1="0" x2="1" y2="1">
        <stop stop-color="#fff2cf"/><stop offset=".48" stop-color="#e7d3a1"/><stop offset="1" stop-color="#b88932"/>
      </linearGradient>
      <linearGradient id="sheen" x1="0" y1="0" x2="1" y2="1">
        <stop stop-color="#ffffff" stop-opacity=".16"/><stop offset=".5" stop-color="#ffffff" stop-opacity=".02"/><stop offset="1" stop-color="#ffffff" stop-opacity="0"/>
      </linearGradient>
      <radialGradient id="halo" cx=".5" cy=".5" r=".5">
        <stop stop-color="${accentB}" stop-opacity=".28"/><stop offset="1" stop-color="${accentB}" stop-opacity="0"/>
      </radialGradient>
      <pattern id="grid" width="42" height="42" patternUnits="userSpaceOnUse">
        <path d="M42 0H0V42" fill="none" stroke="#ffffff" stroke-opacity=".028"/>
      </pattern>
      <pattern id="guilloche" width="26" height="26" patternUnits="userSpaceOnUse" patternTransform="rotate(35)">
        <path d="M0 13h26M13 0v26" stroke="#ffffff" stroke-opacity=".035" stroke-width="1"/>
      </pattern>
      <filter id="soft" x="-30%" y="-30%" width="160%" height="160%">
        <feGaussianBlur stdDeviation="22"/>
      </filter>
    </defs>

    <rect width="1080" height="1350" fill="url(#bg)"/>
    <rect width="1080" height="1350" fill="url(#grid)"/>
    <rect width="1080" height="1350" fill="url(#guilloche)" opacity=".7"/>
    <path d="M-170 0H280L-30 1350H-470Z" fill="url(#sheen)" opacity=".5"/>
    <path d="M1080 0H860L1120 620Z" fill="#ffffff" opacity=".025"/>
    <circle cx="972" cy="98" r="330" fill="url(#halo)"/>
    <circle cx="74" cy="1248" r="300" fill="${accentB}" opacity=".07" filter="url(#soft)"/>
    <path d="M-40 1080C210 960 300 1180 560 1080s330-180 560-40" fill="none" stroke="${accentB}" stroke-opacity=".09" stroke-width="64"/>

    <rect x="34" y="34" width="1012" height="1282" rx="42" fill="none" stroke="url(#gold)" stroke-opacity=".78" stroke-width="2"/>
    <rect x="50" y="50" width="980" height="1250" rx="32" fill="none" stroke="#ffffff" stroke-opacity=".13"/>
    <rect x="66" y="66" width="948" height="1218" rx="26" fill="none" stroke="${accentA}" stroke-opacity=".22" stroke-dasharray="2 7"/>

    <path d="M72 206V72h134" fill="none" stroke="url(#gold)" stroke-opacity=".55" stroke-width="2"/>
    <path d="M1008 1144v134H874" fill="none" stroke="url(#gold)" stroke-opacity=".45" stroke-width="2"/>
    <circle cx="72" cy="72" r="5" fill="#E7D3A1" opacity=".75"/>
    <circle cx="1008" cy="1278" r="5" fill="#E7D3A1" opacity=".55"/>

    <g transform="translate(126 122)">
      <circle r="38" fill="url(#accent)" opacity=".16"/>
      <circle r="38" fill="none" stroke="url(#accent)" stroke-opacity=".62" stroke-width="2"/>
      <circle r="30" fill="none" stroke="#ffffff" stroke-opacity=".16"/>
      <text x="0" y="12" text-anchor="middle" fill="${accentA}" font-family="Georgia,serif" font-size="35" font-weight="700">M</text>
    </g>
    <text x="180" y="112" fill="${accentA}" font-family="Arial,Helvetica,sans-serif" font-size="22" font-weight="700" letter-spacing="5">MADALLION FUND</text>
    <text x="180" y="142" fill="#8fb6a6" font-family="Arial,Helvetica,sans-serif" font-size="12" font-weight="700" letter-spacing="3.4">STABLECOIN PAYOUT PROOF · LEDGER BACKED</text>

    <text x="88" y="218" fill="#ffffff" font-family="Arial,Helvetica,sans-serif" font-size="50" font-weight="700">${xml(title)}</text>
    <text x="88" y="258" fill="#9fc4b4" font-family="Arial,Helvetica,sans-serif" font-size="18" letter-spacing="2">${xml(typeLabel)} · ${assetLabel}${network ? ` · ${networkLabel}` : ''}</text>

    <g transform="translate(914 132)">
      <circle r="84" fill="${sealColor}" opacity=".12"/>
      <circle r="68" fill="none" stroke="${sealColor}" stroke-opacity=".58" stroke-width="2"/>
      <circle r="55" fill="none" stroke="${sealColor}" stroke-opacity=".24"/>
      <circle r="48" fill="none" stroke="${sealColor}" stroke-opacity=".14" stroke-dasharray="2 5"/>
      ${sealPath}
      <text x="0" y="44" text-anchor="middle" fill="${sealColor}" font-family="Arial,Helvetica,sans-serif" font-size="12" font-weight="700" letter-spacing="2.4">${sealLabel}</text>
    </g>

    <g transform="translate(744 218)">
      <rect width="216" height="36" rx="18" fill="${accentB}" fill-opacity=".13" stroke="${accentA}" stroke-opacity=".42"/>
      <text x="108" y="24" text-anchor="middle" fill="${accentA}" font-family="Arial,Helvetica,sans-serif" font-size="13" font-weight="700" letter-spacing="2">${assetLabel}${network ? ` · ${networkLabel}` : ' · STABLECOIN'}</text>
    </g>

    <g transform="rotate(-24 540 675)" fill="${accentA}" fill-opacity=".045" font-family="Arial,Helvetica,sans-serif" font-size="32" font-weight="700" letter-spacing="10" text-anchor="middle">
      <text x="540" y="430">${watermark}</text>
      <text x="540" y="690">${watermark}</text>
      <text x="540" y="950">${watermark}</text>
    </g>

    <text x="88" y="326" fill="#9fc4b4" font-family="Arial,Helvetica,sans-serif" font-size="16" letter-spacing="4.2">THIS CERTIFIES THAT</text>
    <text x="88" y="392" fill="#ffffff" font-family="Arial,Helvetica,sans-serif" font-size="${nameSize}" font-weight="700">${xml(holder)}</text>
    <text x="88" y="426" fill="#9fc4b4" font-family="Arial,Helvetica,sans-serif" font-size="15">${verified ? 'completed a verified' : 'has a recorded'} ${xml(typeLabel.toLowerCase().replace(' proof', ''))} on Madallion Fund.</text>
    <line x1="88" y1="462" x2="992" y2="462" stroke="#ffffff" stroke-opacity=".16"/>
    <line x1="88" y1="466" x2="360" y2="466" stroke="url(#accent)" stroke-opacity=".6" stroke-width="2"/>

    <rect x="88" y="502" width="904" height="224" rx="26" fill="${accentB}" fill-opacity=".1" stroke="${accentA}" stroke-opacity=".36"/>
    <rect x="88" y="502" width="7" height="224" rx="3" fill="url(#accent)" opacity=".85"/>
    <text x="120" y="556" fill="${accentA}" font-family="Arial,Helvetica,sans-serif" font-size="15" letter-spacing="3.2">${xml(headline.toUpperCase())}</text>
    <text x="120" y="662" fill="#ffffff" font-family="Arial,Helvetica,sans-serif" font-size="68" font-weight="700">${xml(amount)}</text>
    <rect x="120" y="684" width="${Math.min(320, 64 + status.length * 12)}" height="30" rx="15" fill="${accentB}" fill-opacity=".18"/>
    <text x="136" y="705" fill="${accentA}" font-family="Arial,Helvetica,sans-serif" font-size="13" font-weight="700">${xml(status.toUpperCase())}</text>
    <g transform="translate(744 536)">
      <rect width="216" height="42" rx="21" fill="#ffffff" fill-opacity=".07" stroke="#ffffff" stroke-opacity=".14"/>
      <text x="108" y="27" text-anchor="middle" fill="${accentA}" font-family="Arial,Helvetica,sans-serif" font-size="14" font-weight="700" letter-spacing="2.4">${assetLabel}</text>
    </g>

    <rect x="88" y="758" width="432" height="146" rx="24" fill="#ffffff" fill-opacity=".06" stroke="#ffffff" stroke-opacity=".13"/>
    <text x="118" y="804" fill="#9fc4b4" font-family="Arial,Helvetica,sans-serif" font-size="14" letter-spacing="3">NETWORK</text>
    <text x="118" y="860" fill="#ffffff" font-family="Arial,Helvetica,sans-serif" font-size="26" font-weight="700">${networkLabel}</text>

    <rect x="560" y="758" width="432" height="146" rx="24" fill="#ffffff" fill-opacity=".06" stroke="#ffffff" stroke-opacity=".13"/>
    <text x="590" y="804" fill="#9fc4b4" font-family="Arial,Helvetica,sans-serif" font-size="14" letter-spacing="3">DATE</text>
    <text x="590" y="860" fill="#ffffff" font-family="Arial,Helvetica,sans-serif" font-size="25" font-weight="700">${xml(date)}</text>

    <rect x="88" y="928" width="432" height="146" rx="24" fill="#ffffff" fill-opacity=".06" stroke="#ffffff" stroke-opacity=".13"/>
    <text x="118" y="974" fill="#9fc4b4" font-family="Arial,Helvetica,sans-serif" font-size="14" letter-spacing="3">REFERENCE</text>
    <text x="118" y="1030" fill="#ffffff" font-family="'Courier New',monospace" font-size="20" font-weight="700">${xml(reference)}</text>

    <rect x="560" y="928" width="432" height="146" rx="24" fill="#ffffff" fill-opacity=".06" stroke="#ffffff" stroke-opacity=".13"/>
    <text x="590" y="974" fill="#9fc4b4" font-family="Arial,Helvetica,sans-serif" font-size="14" letter-spacing="3">PROOF ID</text>
    <text x="590" y="1030" fill="#ffffff" font-family="'Courier New',monospace" font-size="20" font-weight="700">${xml(proofId)}</text>

    <text x="88" y="1112" fill="#789589" font-family="Arial,Helvetica,sans-serif" font-size="13">PAYOUT WALLET</text>
    <text x="88" y="1136" fill="#A8C7B8" font-family="'Courier New',monospace" font-size="14">${addressMasked ? xml(addressMasked) : 'No account access is shared.'}</text>
    <text x="88" y="1168" fill="#789589" font-family="Arial,Helvetica,sans-serif" font-size="14">${verified ? 'No account access is shared. Verify this proof at the link below.' : 'No account access is shared. This record is awaiting verification.'}</text>

    <line x1="88" y1="1194" x2="992" y2="1194" stroke="#ffffff" stroke-opacity=".14"/>
    <text x="88" y="1238" fill="${accentA}" font-family="Arial,Helvetica,sans-serif" font-size="15" font-weight="700" letter-spacing="3">${verified ? 'VERIFY THIS PROOF' : 'PROOF REFERENCE'}</text>
    <text x="88" y="1282" fill="#ffffff" font-family="Arial,Helvetica,sans-serif" font-size="${urlSize}" font-weight="700">${xml(displayUrl)}</text>
    <text x="88" y="1312" fill="#9fc4b4" font-family="Arial,Helvetica,sans-serif" font-size="13">Explore plans: ${xml(plansUrl)}</text>
    <rect x="878" y="1194" width="124" height="124" rx="18" fill="#ffffff"/>
    <image href="${qrDataUrl}" x="890" y="1206" width="100" height="100" />
    <text x="940" y="1334" text-anchor="middle" fill="#789589" font-family="Arial,Helvetica,sans-serif" font-size="10" font-weight="700" letter-spacing="2.4">MADALLION FUND · USDT / USDC</text>
  </svg>`
}

export function PaymentProof({ transaction, memberName = '' }: { transaction: Row; memberName?: string }) {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [copied, setCopied] = useState(false)
  const [origin, setOrigin] = useState(SITE_URL)
  const [qrDataUrl, setQrDataUrl] = useState('')
  const [shareBusy, setShareBusy] = useState(false)
  const [shareMessage, setShareMessage] = useState('')
  const [shareError, setShareError] = useState('')
  const referralCode = useMemberReferralCode()
  useDialogBehavior(open, () => setOpen(false))
  const kind = String(transaction.type ?? transaction.kind ?? transaction.description ?? '').toLowerCase()
  const rawTransactionAmount = Number(transaction.amount ?? transaction.total_amount ?? transaction.value ?? 0)
  const withdrawal = /withdraw|cash.?out|payout|disbur/.test(kind) || rawTransactionAmount < 0
  const withdrawalId = withdrawal ? transaction.withdrawal_id ?? transaction.withdrawalId ?? transaction.id : null
  const { data: certificate, isLoading: certificateLoading, mutate: mutateCertificate } = useSWR(
    open && withdrawalId != null ? ['withdrawal-certificate', withdrawalId] : null,
    () => getWithdrawalCertificate(withdrawalId!),
  )
  const status = String(certificate?.status ?? transaction.status ?? 'recorded')
  const verified = certificateIsVerified(certificate?.is_verified, status)
  const signedUrl = verified ? safeHttpsUrl(certificate?.signed_share_url ?? certificate?.share_url) : null
  const confirmed = verified || /paid|completed|success|settled|credited|approved/i.test(status)
  const typeLabel = withdrawal ? 'WITHDRAWAL PROOF' : 'DEPOSIT PROOF'
  const headline = withdrawal ? 'Payout confirmed' : 'Deposit confirmed'
  const rawAmount = Number(certificate?.amount ?? transaction.amount ?? transaction.total_amount ?? transaction.value ?? 0)
  const asset = String(certificate?.payout_asset ?? certificate?.currency ?? transaction.currency ?? 'USDT').toUpperCase() === 'USDC' ? 'USDC' : 'USDT'
  const amount = money(Math.abs(rawAmount), asset)
  const network = certificate?.payout_network ?? transaction.payout_network ?? transaction.network
  const addressMasked = certificate?.payout_address_masked ?? transaction.payout_address_masked
  const date = dateLabel(
    certificate?.settled_at ?? certificate?.created_at ?? transaction.created_at ?? transaction.createdAt ?? transaction.posted_at ?? transaction.date,
    'Today',
  )
  const reference = String(
    certificate?.reference ?? certificate?.payout_reference ?? transaction.reference ?? transaction.txn_ref ?? transaction.id ?? 'Ledger entry',
  ).slice(0, 34)
  const holder = certificate?.masked_member_name ?? certificate?.member_alias ?? (memberName.trim() || 'Madallion member')
  const proofId = certificate?.certificate_id ?? stableShareId(withdrawal ? 'MDF-P' : 'MDF-D', [transaction.id ?? reference, date, kind])
  const verifyUrl = withReferralCode(signedUrl || `${origin}/proof?utm_source=payment_proof&utm_medium=share&utm_campaign=${withdrawal ? 'withdrawal' : 'deposit'}`, referralCode)
  const plansUrl = withReferralCode(`${origin}/plans?utm_source=payment_proof&utm_medium=share&utm_campaign=${withdrawal ? 'withdrawal' : 'deposit'}`, referralCode)
  const displayHost = origin.replace(/^https?:\/\//, '').replace(/\/$/, '')
  const certificateDisplayUrl = (() => {
    if (!signedUrl) return `${displayHost}/proof`
    try { return new URL(signedUrl).host } catch { return displayHost }
  })()
  const caption = `${headline} · Verify at ${verifyUrl} · Explore Madallion plans: ${plansUrl}`

  useEffect(() => {
    if (typeof window !== 'undefined') setOrigin(window.location.origin)
  }, [])

  useEffect(() => {
    if (!open) return
    let active = true
    makeQrDataUrl(verifyUrl)
      .then((value) => { if (active) setQrDataUrl(value) })
      .catch(() => undefined)
    return () => { active = false }
  }, [open, verifyUrl])

  const svg = useMemo(
    () => proofSvg({
      typeLabel,
      headline,
      holder,
      amount,
      status: titleCase(status),
      date,
      reference,
      proofId,
      displayUrl: certificateDisplayUrl,
      plansUrl: withReferralCode(`${displayHost}/plans`, referralCode),
      qrDataUrl,
      accentA: withdrawal ? '#ffd38a' : '#d9f7a8',
      accentB: withdrawal ? '#f5b84b' : '#8fe35c',
      title: withdrawal ? 'Withdrawal Certificate' : 'Payment Proof',
      verified,
      asset,
      network,
      addressMasked,
    }),
    [typeLabel, headline, holder, amount, status, date, reference, proofId, certificateDisplayUrl, displayHost, qrDataUrl, withdrawal, verified, asset, network, addressMasked, referralCode],
  )
  const previewSrc = useMemo(() => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`, [svg])

  if (!confirmed) return <span className="text-[10px] text-[#829088]">Proof after confirmation</span>

  async function createFile() {
    const qr = qrDataUrl || await makeQrDataUrl(verifyUrl)
    const exportSvg = proofSvg({
      typeLabel,
      headline,
      holder,
      amount,
      status: titleCase(status),
      date,
      reference,
      proofId,
      displayUrl: certificateDisplayUrl,
      plansUrl: withReferralCode(`${displayHost}/plans`, referralCode),
      qrDataUrl: qr,
      accentA: withdrawal ? '#ffd38a' : '#d9f7a8',
      accentB: withdrawal ? '#f5b84b' : '#8fe35c',
      title: withdrawal ? 'Withdrawal Certificate' : 'Payment Proof',
      verified,
      asset,
      network,
      addressMasked,
    })
    const blob = await renderPng(exportSvg, 1080, 1350)
    return new File([blob], `madallion-${withdrawal ? 'withdrawal' : 'deposit'}-proof-${proofId}.png`, { type: 'image/png' })
  }

  async function share() {
    setBusy(true)
    setMessage('')
    try {
      const file = await createFile()
      const result = await shareImage(file, withdrawal ? 'Madallion withdrawal certificate' : 'Madallion payment proof', caption)
      setMessage(result === 'shared' ? 'Certificate shared.' : 'Certificate downloaded. Share the image anywhere.')
    } catch (cause) {
      if (cause instanceof Error && cause.name === 'AbortError') return
      setMessage(cause instanceof Error ? cause.message : 'Unable to share this proof.')
    } finally {
      setBusy(false)
    }
  }

  async function download() {
    setBusy(true)
    setMessage('')
    try {
      saveFile(await createFile())
      setMessage('Certificate image downloaded.')
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : 'Unable to download this proof.')
    } finally {
      setBusy(false)
    }
  }

  async function createShare() {
    if (withdrawalId == null) return
    setShareBusy(true)
    setShareMessage('')
    setShareError('')
    try {
      const result = await createWithdrawalCertificateShare(withdrawalId, { duration_days: 30 })
      if (!result) {
        setShareError('Unable to generate a withdrawal certificate share right now.')
        return
      }
      await mutateCertificate(result, { revalidate: false })
      setShareMessage(result.signed_share_url ? 'Signed certificate link created.' : 'Withdrawal certificate generated.')
    } catch (cause) {
      setShareError(cause instanceof Error ? cause.message : 'Unable to create the certificate share.')
    } finally {
      setShareBusy(false)
    }
  }

  async function copyCaption() {
    try {
      await navigator.clipboard.writeText(caption)
      setCopied(true)
      setMessage('Caption copied. Paste it with your certificate image.')
      window.setTimeout(() => setCopied(false), 2200)
    } catch {
      setMessage('Copy is unavailable in this browser — select the caption text manually.')
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2 py-1 text-[10px] font-semibold text-[#b9f47f]"
      >
        <Share2 size={10} aria-hidden="true" /> {withdrawal ? 'Share certificate' : 'Share proof'}
      </button>

      {open && typeof document !== 'undefined' && createPortal(
        <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/70 p-3 backdrop-blur-sm sm:items-center" onClick={() => setOpen(false)}>
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={`payment-proof-${proofId}`}
            onClick={(event) => event.stopPropagation()}
            className="max-h-[94vh] w-full max-w-lg overflow-y-auto rounded-3xl border border-[#C7A566]/35 bg-[#06130F] p-4 shadow-2xl sm:p-5"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[.18em] text-[#C7A566]">{withdrawal ? 'Withdrawal certificate' : 'Payment certificate'}</p>
                <h2 id={`payment-proof-${proofId}`} className="mt-1 text-xl font-semibold text-[#F3F6F2]">{withdrawal ? 'Your payout milestone, ready to share' : 'Your deposit milestone, ready to share'}</h2>
                <p className="mt-1 max-w-sm text-xs leading-5 text-[#A8C7B8]">
                  Generated from your ledger record. The QR code opens the public proof page; the caption links visitors back to Madallion plans.
                </p>
              </div>
              <button type="button" onClick={() => setOpen(false)} aria-label="Close share certificate" className="rounded-full border border-white/10 px-3 py-2 text-xs font-semibold text-[#F3F6F2]">
                <X size={14} aria-hidden="true" />
              </button>
            </div>

            <div className="mt-4 overflow-hidden rounded-2xl border border-[#C7A566]/30 bg-[#062b24] p-2">
              <a href={verifyUrl} target="_blank" rel="noopener noreferrer" aria-label="Open public proof page" className="group relative block rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C7A566]">
                <img referrerPolicy="no-referrer" src={previewSrc} alt={`Madallion ${withdrawal ? 'withdrawal' : 'payment'} certificate for ${holder}`} className="block w-full rounded-xl" />
                <span className="absolute bottom-2 right-2 rounded-full border border-[#C7A566]/40 bg-[#06130F]/85 px-2.5 py-1 text-[10px] font-semibold text-[#E7D3A1] opacity-0 shadow-lg transition group-hover:opacity-100 group-focus-visible:opacity-100">
                  Open public proof ↗
                </span>
              </a>
            </div>

            <div className="mt-3 grid grid-cols-3 gap-2">
              {[
                ['Amount', amount],
                ['Status', titleCase(status)],
                ['Date', date],
              ].map(([label, value]) => (
                <div key={label} className="rounded-xl border border-white/10 bg-white/[.045] px-3 py-2">
                  <p className="text-[9px] font-bold uppercase tracking-[.12em] text-[#94A69D]">{label}</p>
                  <p className="mt-1 truncate text-xs font-semibold text-[#F3F6F2]">{value}</p>
                </div>
              ))}
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-2">
              <button type="button" disabled={busy} onClick={() => void share()} className="soft-3d-button inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold disabled:cursor-wait disabled:opacity-50">
                <Share2 size={14} aria-hidden="true" /> {busy ? 'Preparing…' : 'Share image'}
              </button>
              <button type="button" disabled={busy} onClick={() => void download()} className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/15 px-4 py-2.5 text-xs font-semibold text-white disabled:cursor-wait disabled:opacity-50">
                <Download size={14} aria-hidden="true" /> Download
              </button>
              <SocialShareButtons url={safeHttpsUrl(verifyUrl) || plansUrl} text={caption} className="w-full" />
              <button type="button" onClick={() => void copyCaption()} className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/15 px-4 py-2.5 text-xs font-semibold text-white hover:bg-white/5">
                {copied ? <CheckCircle2 size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />} {copied ? 'Caption copied' : 'Copy caption'}
              </button>
              <a href={safeHttpsUrl(verifyUrl)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/15 px-4 py-2.5 text-xs font-semibold text-white hover:bg-white/5">
                <Link2 size={14} aria-hidden="true" /> {withdrawal ? 'Public certificate' : 'Public proof'}
              </a>
              <a href={plansUrl} target="_blank" rel="noopener noreferrer" className="text-[11px] font-semibold text-[#C7A566] underline underline-offset-4">
                Explore plans ↗
              </a>
            </div>
            <p className="mt-3 text-[10px] leading-4 text-[#8eaea0]">No account access is shared. The public proof page shows only the masked payment record.</p>
            {withdrawal && (
              <div className="mt-3 rounded-xl border border-white/10 bg-white/[.045] p-3">
                <p className="text-[9px] font-bold uppercase tracking-[.12em] text-[#94A69D]">{verified ? 'Verified withdrawal certificate' : 'Withdrawal certificate'}</p>
                {certificateLoading ? (
                  <p className="mt-1 text-[11px] text-[#A8C7B8]">Checking for a signed certificate…</p>
                ) : certificate ? (
                  <p className="mt-1 text-[11px] leading-4 text-[#A8C7B8]">
                    {verified ? 'Verified by Madallion Fund.' : 'Certificate generated · verification pending.'}
                    {certificate.expires_at ? ` Link expires ${dateLabel(certificate.expires_at, 'per terms')}.` : ''}
                  </p>
                ) : (
                  <p className="mt-1 text-[11px] leading-4 text-[#A8C7B8]">Generate a signed public certificate for this payout.</p>
                )}
                {!signedUrl && (
                  <button
                    type="button"
                    disabled={shareBusy || withdrawalId == null}
                    onClick={() => void createShare()}
                    className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-[#C7A566]/40 bg-[#C7A566]/10 px-2.5 py-1.5 text-[10px] font-semibold text-[#E7D3A1] disabled:opacity-50"
                  >
                    <Link2 size={11} aria-hidden="true" /> {shareBusy ? 'Creating…' : 'Create signed certificate'}
                  </button>
                )}
                {shareMessage && <p role="status" className="mt-2 text-[10px] text-[#b9f47f]">{shareMessage}</p>}
                {shareError && <p role="alert" className="mt-2 text-[10px] text-rose-300">{shareError}</p>}
              </div>
            )}
            {message && <p role="status" className="mt-2 text-xs text-[#E7D3A1]">{message}</p>}
          </div>
        </div>,
        document.body,
      )}
    </>
  )
}

'use client'

import { useEffect, useMemo, useState } from 'react'
import { BadgeCheck, ExternalLink, Eye, ShieldCheck } from 'lucide-react'
import { PaymentProof, proofSvg } from '@/components/payment-proof'
import { InvestmentCertificatePreview } from '@/components/investment-certificate-preview'
import { WithdrawalShareDialog } from '@/components/withdrawal-share-dialog'
import { makeQrDataUrl } from '@/lib/shareable-image'
import type { Investment } from '@/lib/investment-api'

const PREVIEW_DATE = 'Dec 13, 2026'
const PREVIEW_HOLDER = 'Ma***n F.'
const PREVIEW_HOST = 'madallion.fund'
const PREVIEW_REFERRAL = `${PREVIEW_HOST}/plans`

const PREVIEW_INVESTMENT: Investment = {
  id: 'preview-investment',
  principal: 2500,
  currency: 'USDT',
  status: 'active',
  created_at: '2026-11-13T10:00:00.000Z',
  ends_at: '2027-02-11T10:00:00.000Z',
  plan: { name: 'Growth 90', duration_days: 90, daily_rate_bps: 65 },
}

const PREVIEW_INVESTMENT_CERTIFICATE = {
  is_verified: true,
  status: 'active',
  plan_name: 'Growth 90',
  principal: 2500,
  currency: 'USDT',
  daily_rate_bps: 65,
  duration_days: 90,
  expected_return: 146.25,
  certificate_id: 'MDF-I-PREVIEW-001',
  issued_at: '2026-11-13T10:00:00.000Z',
  maturity_at: '2027-02-11T10:00:00.000Z',
  signed_share_url: `https://${PREVIEW_HOST}/proof?investment=preview`,
}

type PreviewKind = 'deposit' | 'withdrawal'

const PREVIEWS: Record<PreviewKind, {
  label: string
  title: string
  description: string
  typeLabel: string
  headline: string
  amount: string
  status: string
  reference: string
  proofId: string
  network: string
  addressMasked: string
  txHash: string
  explorerName: string
  explorerUrl: string
  accentA: string
  accentB: string
}> = {
  deposit: {
    label: 'Deposit certificate',
    title: 'Deposit confirmed',
    description: 'Masked deposit record with an on-chain BscScan link and public verification QR. No account access is shared.',
    typeLabel: 'DEPOSIT PROOF',
    headline: 'Deposit confirmed',
    amount: '5,000 USDT',
    status: 'Credited · BEP20',
    reference: 'MDF-D-PREVIEW',
    proofId: 'MDF-D-PREVIEW-001',
    network: 'BEP20',
    addressMasked: '0x72…379c',
    txHash: '0x8f4c2a7d9e1b6f3c5a8d0e2b7c4f9a1d6e3b8c5f2a7d9e1b6f3c5a8d0e2b7c4f',
    explorerName: 'BscScan',
    explorerUrl: 'https://bscscan.com/tx/0x8f4c2a7d9e1b6f3c5a8d0e2b7c4f9a1d6e3b8c5f2a7d9e1b6f3c5a8d0e2b7c4f',
    accentA: '#d9f7a8',
    accentB: '#8fe35c',
  },
  withdrawal: {
    label: 'Withdrawal certificate',
    title: 'Payout confirmed',
    description: 'Masked payout record with an on-chain Etherscan link and public verification QR. No account access is shared.',
    typeLabel: 'WITHDRAWAL PROOF',
    headline: 'Payout confirmed',
    amount: '250 USDT',
    status: 'Paid · ERC20',
    reference: 'MDF-P-PREVIEW',
    proofId: 'MDF-P-PREVIEW-001',
    network: 'ERC20',
    addressMasked: '0x9F4…7a21',
    txHash: '0x3c5a8d0e2b7c4f9a1d6e3b8c5f2a7d9e1b6f3c5a8d0e2b7c4f9a1d6e3b8c5f2a',
    explorerName: 'Etherscan',
    explorerUrl: 'https://etherscan.io/tx/0x3c5a8d0e2b7c4f9a1d6e3b8c5f2a7d9e1b6f3c5a8d0e2b7c4f9a1d6e3b8c5f2a',
    accentA: '#ffd38a',
    accentB: '#f5b84b',
  },
}

export function CertificatePreviewGallery() {
  const [qrDataUrls, setQrDataUrls] = useState<Record<PreviewKind, string>>({ deposit: '', withdrawal: '' })
  const [withdrawalOpen, setWithdrawalOpen] = useState(false)

  useEffect(() => {
    let active = true
    Promise.all(
      (Object.keys(PREVIEWS) as PreviewKind[]).map(async (kind) => [kind, await makeQrDataUrl(PREVIEWS[kind].explorerUrl)] as const),
    )
      .then((entries) => { if (active) setQrDataUrls(Object.fromEntries(entries) as Record<PreviewKind, string>) })
      .catch(() => undefined)
    return () => { active = false }
  }, [])

  const previews = useMemo(
    () => (Object.keys(PREVIEWS) as PreviewKind[]).map((kind) => {
      const preview = PREVIEWS[kind]
      const svg = proofSvg({
        typeLabel: preview.typeLabel,
        headline: preview.headline,
        holder: PREVIEW_HOLDER,
        amount: preview.amount,
        status: preview.status,
        date: PREVIEW_DATE,
        reference: preview.reference,
        proofId: preview.proofId,
        displayUrl: PREVIEW_HOST,
        plansUrl: PREVIEW_REFERRAL,
        qrDataUrl: qrDataUrls[kind],
        accentA: preview.accentA,
        accentB: preview.accentB,
        title: preview.label,
        verified: true,
        asset: 'USDT',
        network: preview.network,
        addressMasked: preview.addressMasked,
        txHash: preview.txHash,
        explorerName: preview.explorerName,
        explorerUrl: preview.explorerUrl,
      })
      return {
        kind,
        ...preview,
        src: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`,
      }
    }),
    [qrDataUrls],
  )

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      {previews.map((preview) => (
        <section key={preview.kind} className="overflow-hidden rounded-[2rem] border border-[#C7A566]/25 bg-[#081421]/90 p-4 sm:p-5" aria-label={`${preview.label} preview`}>
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[.18em] text-[#C7A566]">{preview.label}</p>
              <h2 className="mt-1 text-lg font-semibold text-[#F3F6F2]">{preview.title}</h2>
              <p className="mt-1 max-w-sm text-xs leading-5 text-[#91A39B]">{preview.description}</p>
            </div>
            <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[#B9F47F]/25 bg-[#B9F47F]/10 px-2.5 py-1 text-[10px] font-semibold text-[#D9FFB2]">
              <BadgeCheck size={12} aria-hidden="true" /> Verified sample
            </span>
          </div>

          <div className="mt-4 overflow-hidden rounded-2xl border border-[#C7A566]/25 bg-[#062b24] p-1.5">
            <a href={preview.explorerUrl} target="_blank" rel="noopener noreferrer" className="block" aria-label={`Open ${preview.explorerName} to verify this sample`}>
              <img referrerPolicy="no-referrer" src={preview.src} alt={`${preview.label} sample preview`} className="mx-auto block max-h-[34rem] w-auto rounded-xl" />
            </a>
          </div>
          <a href={preview.explorerUrl} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-[#b9f47f] underline underline-offset-4">
            Open on {preview.explorerName} <ExternalLink size={12} aria-hidden="true" />
          </a>

          <div className="mt-3 grid grid-cols-2 gap-2">
            {[
              ['Amount', preview.amount],
              ['Network', preview.network],
              ['Reference', preview.reference],
              ['Date', PREVIEW_DATE],
              ['Explorer', preview.explorerName],
              ['Tx hash', `${preview.txHash.slice(0, 10)}…${preview.txHash.slice(-6)}`],
            ].map(([label, value]) => (
              <div key={label} className="rounded-xl border border-white/10 bg-white/[.045] px-2.5 py-2">
                <p className="text-[9px] font-bold uppercase tracking-[.12em] text-[#94A69D]">{label}</p>
                <p className="mt-1 truncate text-[11px] font-semibold text-[#F3F6F2]">{value}</p>
              </div>
            ))}
          </div>

          <div className="mt-3 flex items-start gap-2 rounded-xl border border-white/10 bg-white/[.03] px-3 py-2 text-[10px] leading-4 text-[#91A39B]">
            <ShieldCheck size={13} className="mt-0.5 shrink-0 text-[#B9F47F]" aria-hidden="true" />
            Sample preview only. Production certificates are generated from ledger records and show masked member and payout details.
          </div>

          <div className="mt-3">
            {preview.kind === 'deposit' ? (
              <PaymentProof
                transaction={{
                  type: 'deposit',
                  amount: 5000,
                  currency: 'USDT',
                  status: 'credited',
                  reference: 'MDF-D-PREVIEW',
                  network: 'BEP20',
                  tx_hash: '0x8f4c2a7d9e1b6f3c5a8d0e2b7c4f9a1d6e3b8c5f2a7d9e1b6f3c5a8d0e2b7c4f',
                  created_at: '2026-12-13T10:00:00.000Z',
                }}
                memberName={PREVIEW_HOLDER}
                triggerLabel="Preview deposit share popup"
                triggerClassName="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-[#B9F47F]/30 bg-[#B9F47F]/10 px-3 py-2.5 text-xs font-semibold text-[#D9FFB2]"
              />
            ) : (
              <button
                type="button"
                onClick={() => setWithdrawalOpen(true)}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-[#C7A566]/30 bg-[#C7A566]/10 px-3 py-2.5 text-xs font-semibold text-[#E7D3A1]"
              >
                <Eye size={14} aria-hidden="true" /> Preview verified withdrawal share popup
              </button>
            )}
          </div>
        </section>
      ))}
      <section className="lg:col-span-2 overflow-hidden rounded-[2rem] border border-[#C7A566]/25 bg-[#081421]/90 p-4 sm:p-5" aria-label="Investment certificate preview">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[.18em] text-[#C7A566]">Investment certificate</p>
            <h2 className="mt-1 text-lg font-semibold text-[#F3F6F2]">Position recorded</h2>
            <p className="mt-1 max-w-xl text-xs leading-5 text-[#91A39B]">
              Investment certificates verify the ledger position and plan terms. They do not claim an on-chain payout transaction.
            </p>
          </div>
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[#B9F47F]/25 bg-[#B9F47F]/10 px-2.5 py-1 text-[10px] font-semibold text-[#D9FFB2]">
            <BadgeCheck size={12} aria-hidden="true" /> Verified sample
          </span>
        </div>
        <InvestmentCertificatePreview
          investment={PREVIEW_INVESTMENT}
          memberName={PREVIEW_HOLDER}
          certificate={PREVIEW_INVESTMENT_CERTIFICATE}
          signedShareUrl={PREVIEW_INVESTMENT_CERTIFICATE.signed_share_url}
        />
      </section>
      <p className="lg:col-span-2 flex items-center justify-center gap-2 text-center text-[10px] uppercase tracking-[.16em] text-[#72857C]">
        <Eye size={12} aria-hidden="true" /> Internal preview · no live member data
      </p>
      <WithdrawalShareDialog
        preview
        memberName={PREVIEW_HOLDER}
        withdrawal={withdrawalOpen ? {
          id: 'preview',
          amount: 250,
          currency: 'USDT',
          network: 'ERC20',
          addressMasked: '0x9F4…7a21',
          status: 'paid',
          reference: 'MDF-P-PREVIEW',
          createdAt: '2026-12-13T10:00:00.000Z',
          txHash: '0x3c5a8d0e2b7c4f9a1d6e3b8c5f2a7d9e1b6f3c5a8d0e2b7c4f9a1d6e3b8c5f2a',
        } : null}
        onClose={() => setWithdrawalOpen(false)}
      />
    </div>
  )
}

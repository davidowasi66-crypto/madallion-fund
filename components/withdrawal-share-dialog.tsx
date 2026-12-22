'use client'

import Link from 'next/link'
import useSWR from 'swr'
import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  ArrowRight,
  Banknote,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Globe2,
  Link2,
  Share2,
  Sparkles,
  X,
} from 'lucide-react'
import { explorerDetails, proofSvg } from '@/components/payment-proof'
import { certificateIsVerified } from '@/lib/certificate-verification'
import {
  createWithdrawalCertificateShare,
  getWithdrawalCertificate,
} from '@/lib/withdrawal-certificate-api'
import { dateLabel, makeQrDataUrl, maskMemberName, popupPosterSvg, renderPng, safeHttpsUrl, saveFile, shareImage, stableShareId } from '@/lib/shareable-image'
import { useMemberReferralCode } from '@/lib/member-referral-code'
import { withReferralCode } from '@/lib/referral-invite'
import { SITE_URL } from '@/lib/site-url'
import { SocialShareButtons } from '@/components/social-share-buttons'
import { useDialogBehavior } from '@/lib/use-dialog-behavior'

export type WithdrawalShareDetails = {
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

function titleCase(value: string): string {
  return value.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/\b\w/g, (letter) => letter.toUpperCase())
}

function PosterBackdrop() {
  return (
    <>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage:
            'radial-gradient(circle at 50% 0%, rgba(245,184,75,.20), transparent 52%), radial-gradient(circle at 88% 72%, rgba(185,244,127,.12), transparent 46%)',
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-[.055]"
        style={{
          backgroundImage:
            'linear-gradient(rgba(255,255,255,.7) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.7) 1px, transparent 1px)',
          backgroundSize: '34px 34px',
        }}
      />
    </>
  )
}

export function WithdrawalShareDialog({
  withdrawal,
  memberName = '',
  onClose,
  preview = false,
}: {
  withdrawal: WithdrawalShareDetails | null
  memberName?: string
  onClose: () => void
  preview?: boolean
}) {
  if (!withdrawal) return null
  return <WithdrawalRewardPoster withdrawal={withdrawal} memberName={memberName} onClose={onClose} preview={preview} />
}

function WithdrawalRewardPoster({
  withdrawal,
  memberName,
  onClose,
  preview,
}: {
  withdrawal: WithdrawalShareDetails
  memberName: string
  onClose: () => void
  preview: boolean
}) {
  const [origin, setOrigin] = useState(SITE_URL)
  const [qrDataUrl, setQrDataUrl] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [copied, setCopied] = useState(false)
  const [hashCopied, setHashCopied] = useState(false)
  const [shareBusy, setShareBusy] = useState(false)
  const [shareMessage, setShareMessage] = useState('')
  const [shareError, setShareError] = useState('')
  const referralCode = useMemberReferralCode()

  const withdrawalId = withdrawal.id
  const { data: certificate, isLoading: certificateLoading, mutate: mutateCertificate } = useSWR(
    withdrawalId == null || preview ? null : ['withdrawal-certificate', withdrawalId],
    () => getWithdrawalCertificate(withdrawalId!),
  )

  useEffect(() => {
    if (typeof window !== 'undefined') setOrigin(window.location.origin)
  }, [])

  useDialogBehavior(true, onClose)

  const status = String(certificate?.status ?? withdrawal.status ?? 'Processing')
  const verified = preview ? true : certificateIsVerified(certificate?.is_verified, status)
  const signedUrl = preview ? null : verified ? safeHttpsUrl(certificate?.signed_share_url ?? certificate?.share_url) : null
  const holder = maskMemberName(certificate?.masked_member_name ?? certificate?.member_alias ?? memberName)
  const reference = String(
    certificate?.reference ?? certificate?.payout_reference ?? withdrawal.reference ?? 'Ledger entry',
  ).slice(0, 34)
  const date = dateLabel(certificate?.settled_at ?? certificate?.created_at ?? withdrawal.createdAt, 'Today')
  const proofId = certificate?.certificate_id ?? stableShareId('MDF-P', [withdrawalId ?? reference, date, 'withdrawal'])
  const verifyUrl = withReferralCode(signedUrl || `${origin}/proof?utm_source=withdrawal_certificate&utm_medium=share&utm_campaign=withdrawal`, referralCode)
  const plansUrl = withReferralCode(`${origin}/plans?utm_source=withdrawal_certificate&utm_medium=share&utm_campaign=withdrawal`, referralCode)
  const displayHost = origin.replace(/^https?:\/\//, '').replace(/\/$/, '')
  const certificateDisplayUrl = (() => {
    if (!signedUrl) return `${displayHost}/proof`
    try { return new URL(signedUrl).host } catch { return displayHost }
  })()
  const asset = String(certificate?.payout_asset ?? certificate?.currency ?? withdrawal.currency ?? 'USDT').toUpperCase() === 'USDC' ? 'USDC' : 'USDT'
  const network = certificate?.payout_network ?? withdrawal.network
  const addressMasked = certificate?.payout_address_masked ?? withdrawal.addressMasked
  const txHash = String(
    certificate?.txid ?? certificate?.tx_hash ?? certificate?.transaction_hash ?? certificate?.payout_txid ?? withdrawal.txHash ?? '',
  ).trim()
  const explorer = explorerDetails(network, txHash, certificate?.explorer_url)
  const amount = `${Math.abs(withdrawal.amount).toLocaleString('en-US')} ${asset}`
  const statusLabel = `${titleCase(status)}${network ? ` · ${network}` : ''}`
  const caption = `Withdrawal receipt · ${amount}${network ? ` on ${network}` : ''}${explorer.url ? ` · On-chain: ${explorer.url}` : ''} · Verify at ${verifyUrl} · Explore Madallion plans: ${plansUrl}`

  useEffect(() => {
    let active = true
    makeQrDataUrl(explorer.url || verifyUrl)
      .then((value) => { if (active) setQrDataUrl(value) })
      .catch(() => undefined)
    return () => { active = false }
  }, [verifyUrl, explorer.url])

  const svg = useMemo(
    () => proofSvg({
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
      txHash: explorer.txHash,
      explorerName: explorer.name,
      explorerUrl: explorer.url,
    }),
    [holder, amount, status, date, reference, proofId, certificateDisplayUrl, displayHost, qrDataUrl, verified, asset, network, addressMasked, explorer, referralCode],
  )
  const previewSrc = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`

  async function buildReceiptFile() {
    const qrTarget = explorer.url || verifyUrl
    const qr = qrTarget === verifyUrl ? qrDataUrl || await makeQrDataUrl(verifyUrl) : await makeQrDataUrl(qrTarget)
    const exportSvg = popupPosterSvg({
      kind: 'withdrawal',
      holder,
      amountValue: amount.replace(` ${asset}`, ''),
      asset,
      network,
      status: titleCase(status),
      verified,
      reference,
      date,
      proofId,
      addressMasked,
      txHash: explorer.txHash,
      explorerName: explorer.name,
      explorerUrl: explorer.url,
      siteHost: displayHost,
      qrDataUrl: qr,
      accentA: '#ffd38a',
      accentB: '#f5b84b',
    })
    const blob = await renderPng(exportSvg, 1080, 1920)
    return new File([blob], `madallion-withdrawal-receipt-${proofId}.png`, { type: 'image/png' })
  }

  async function shareReceipt() {
    setBusy(true)
    setMessage('')
    try {
      const result = await shareImage(await buildReceiptFile(), 'Madallion withdrawal receipt', caption)
      setMessage(result === 'shared' ? 'Withdrawal receipt shared.' : 'Receipt downloaded — share it anywhere.')
    } catch (cause) {
      if (cause instanceof Error && cause.name === 'AbortError') return
      setMessage(cause instanceof Error ? cause.message : 'Unable to share this receipt.')
    } finally {
      setBusy(false)
    }
  }

  async function downloadReceipt() {
    setBusy(true)
    setMessage('')
    try {
      saveFile(await buildReceiptFile())
      setMessage('Withdrawal receipt downloaded.')
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : 'Unable to download this receipt.')
    } finally {
      setBusy(false)
    }
  }

  async function downloadCertificate() {
    setBusy(true)
    setMessage('')
    try {
      const blob = await renderPng(svg, 1080, 1350)
      saveFile(new File([blob], `madallion-withdrawal-certificate-${proofId}.png`, { type: 'image/png' }))
      setMessage('Certificate image downloaded.')
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : 'Unable to download the certificate image.')
    } finally {
      setBusy(false)
    }
  }

  async function copyCaption() {
    try {
      await navigator.clipboard.writeText(caption)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2200)
    } catch {
      setMessage('Copy is unavailable in this browser — select the caption text manually.')
    }
  }

  async function copyHash() {
    if (!explorer.txHash) return
    try {
      await navigator.clipboard.writeText(explorer.txHash)
      setHashCopied(true)
      window.setTimeout(() => setHashCopied(false), 2000)
    } catch {
      setMessage('Copy is unavailable in this browser — select the hash manually.')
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
        setShareError('The certificate service did not return a share link.')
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

  if (typeof document === 'undefined') return null
  return createPortal(
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/80 backdrop-blur-md sm:items-center sm:p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="withdrawal-reward-title"
        onClick={(event) => event.stopPropagation()}
        className="relative max-h-[96svh] w-full max-w-md overflow-y-auto rounded-t-[2rem] border border-[#C7A566]/40 bg-[#06130F] text-white shadow-[0_40px_120px_rgba(0,0,0,.72)] sm:rounded-[2rem]"
      >
        <PosterBackdrop />
        <div className="relative p-5 sm:p-6">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-2 text-sm font-semibold tracking-tight">
              <span className="inline-flex size-8 items-center justify-center rounded-full bg-[#C7A566]/15 text-[#E7D3A1]">
                <Banknote size={16} aria-hidden="true" />
              </span>
              Madallion <span className="text-[#b9f47f]">fund</span>
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close withdrawal share popup"
              className="inline-flex size-9 items-center justify-center rounded-full border border-white/20 text-white/80 transition hover:bg-white/10"
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>

          <div className="mt-5 flex flex-col items-center text-center">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#C7A566]/45 bg-[#C7A566]/12 px-3 py-1 text-[9px] font-black uppercase tracking-[.24em] text-[#E7D3A1]">
              <Sparkles size={11} aria-hidden="true" /> Withdrawal certificate
            </span>

            <div className="relative mt-6 flex w-full flex-col items-center">
              <div className="flex items-center justify-center">
                <span className="-rotate-6 rounded-md bg-white px-4 py-1.5 text-lg font-black uppercase tracking-tight text-[#06130F] shadow-xl">
                  Withdrawal
                </span>
                <span className="-ml-2 rotate-3 rounded-md bg-[#b9f47f] px-4 py-1.5 text-lg font-black uppercase tracking-tight text-[#06130F] shadow-xl">
                  {titleCase(status)}
                </span>
              </div>

              <div className="relative mt-5 flex size-32 items-center justify-center rounded-full bg-[radial-gradient(circle_at_30%_25%,#ffe9bd,#f5b84b_46%,#b57a1e)] shadow-[0_28px_70px_rgba(245,184,75,.34)] ring-1 ring-white/50">
                <div className="flex size-24 items-center justify-center rounded-full border-4 border-[#0b4537]/25 bg-[#06130F]/92 text-4xl font-black text-[#E7D3A1]">
                  {asset === 'USDC' ? '$' : '₮'}
                </div>
                <span aria-hidden="true" className="absolute -right-1 top-2 rounded-full bg-[#b9f47f] px-2 py-0.5 text-[9px] font-black uppercase tracking-[.12em] text-[#06130F]">
                  {asset}
                </span>
              </div>
            </div>

            <p className="mt-7 text-2xl font-black uppercase tracking-[.22em] text-white/80">You withdrew</p>
            <p className="mt-1 text-6xl font-black leading-none text-[#E7D3A1] drop-shadow-[0_0_34px_rgba(245,184,75,.35)]">
              {amount.replace(` ${asset}`, '')}
            </p>
            <p className="mt-2 text-sm font-bold uppercase tracking-[.2em] text-white/70">{asset}{network ? ` · ${network}` : ''}</p>

            <h2 id="withdrawal-reward-title" className="mt-5 text-base font-semibold text-white">
              Share your withdrawal receipt
            </h2>
            <p className="mt-2 max-w-xs text-sm leading-6 text-[#A8C7B8]">
              {verified ? 'Your payout record is ready. Share the receipt to show your verified withdrawal — account details are never included.' : 'Your payout record is ready. The certificate is awaiting ledger verification — account details are never included.'}
            </p>

            <span className={`mt-3 inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[10px] font-bold uppercase tracking-[.14em] ${verified ? 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200' : 'border-amber-400/30 bg-amber-400/10 text-amber-200'}`}>
              <CheckCircle2 size={11} aria-hidden="true" /> {titleCase(status)}
            </span>
          </div>

          <div className="mt-5 grid grid-cols-2 gap-2 text-center">
            {[
              ['Amount', amount],
              ['Network', network ?? 'On-chain'],
              ['Reference', reference],
              ['Date', date],
            ].map(([label, value]) => (
              <div key={label} className="rounded-xl border border-white/10 bg-white/[.045] px-2 py-2">
                <p className="text-[9px] font-bold uppercase tracking-[.12em] text-[#94A69D]">{label}</p>
                <p className="mt-1 truncate text-[11px] font-semibold text-[#F3F6F2]">{value}</p>
              </div>
            ))}
          </div>
          {addressMasked && (
            <p className="mt-2 break-all text-center font-mono text-[10px] text-[#94A69D]">Payout wallet: {addressMasked}</p>
          )}

          <div className="relative mt-4 max-h-56 overflow-hidden rounded-2xl border border-[#C7A566]/30 bg-[#062b24] p-1.5">
            <img referrerPolicy="no-referrer" src={previewSrc} alt={`Madallion withdrawal certificate for ${holder}`} className="block w-full rounded-xl" />
            <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-[#06130F] to-transparent" />
            {signedUrl ? (
              <a
                href={verifyUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="absolute bottom-2 left-1/2 -translate-x-1/2 rounded-full border border-[#C7A566]/40 bg-[#06130F]/90 px-3 py-1 text-[10px] font-semibold text-[#E7D3A1]"
              >
                Open public certificate
              </a>
            ) : (
              <span className="absolute bottom-2 left-1/2 -translate-x-1/2 rounded-full border border-[#C7A566]/40 bg-[#06130F]/90 px-3 py-1 text-[10px] font-semibold text-[#E7D3A1]">
                Preview certificate
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={() => void shareReceipt()}
            disabled={busy}
            className="mt-5 flex w-full items-center justify-center gap-2 rounded-2xl bg-[#b9f47f] px-5 py-4 text-sm font-black uppercase tracking-[.14em] text-[#06130F] shadow-[0_18px_44px_rgba(185,244,127,.28)] transition active:translate-y-px disabled:cursor-wait disabled:opacity-60"
          >
            <Share2 size={17} aria-hidden="true" /> {busy ? 'Preparing…' : 'Share withdrawal receipt'}
          </button>
          <SocialShareButtons url={verifyUrl} text={caption} className="mt-2" />
          <div className="mt-3 rounded-2xl border border-[#C7A566]/35 bg-[#C7A566]/10 p-3 text-left">
            <div className="flex items-center justify-between gap-2">
              <p className="inline-flex items-center gap-1.5 text-[9px] font-black uppercase tracking-[.18em] text-[#E7D3A1]">
                <CheckCircle2 size={11} aria-hidden="true" /> On-chain verification
              </p>
              <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[8px] font-black uppercase tracking-[.14em] ${verified ? 'border-[#b9f47f]/40 bg-[#b9f47f]/10 text-[#b9f47f]' : 'border-amber-400/30 bg-amber-400/10 text-amber-200'}`}>
                {verified ? 'Verified' : 'Pending'}
              </span>
            </div>
            <div className="mt-2 flex items-end justify-between gap-2">
              <p className="text-xl font-black text-white">{explorer.name}</p>
              <p className="text-[9px] font-bold uppercase tracking-[.12em] text-[#94A69D]">{asset}{network ? ` · ${network}` : ''}</p>
            </div>
            <div className="mt-2 rounded-xl border border-white/10 bg-black/25 p-2.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[8px] font-bold uppercase tracking-[.14em] text-[#94A69D]">Transaction hash</p>
                {explorer.txHash && (
                  <button
                    type="button"
                    onClick={() => void copyHash()}
                    className="inline-flex items-center gap-1 rounded-md border border-white/10 px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-[.1em] text-[#A8C7B8] transition hover:bg-white/5 hover:text-white"
                  >
                    {hashCopied ? <CheckCircle2 size={9} aria-hidden="true" /> : <Copy size={9} aria-hidden="true" />}
                    {hashCopied ? 'Copied' : 'Copy'}
                  </button>
                )}
              </div>
              <p className="mt-1 break-all font-mono text-[10px] leading-4 text-[#E7D3A1]">
                {explorer.txHash ?? 'Awaiting transaction hash'}
              </p>
            </div>
            {explorer.url && (
              <a
                href={explorer.url}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#C7A566] px-3 py-2 text-[10px] font-black uppercase tracking-[.1em] text-[#06130F] transition hover:bg-[#E7D3A1]"
              >
                <ExternalLink size={12} aria-hidden="true" /> Open on {explorer.name}
              </a>
            )}
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[10px] font-semibold text-[#A8C7B8]">
              <a href={origin} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 hover:text-white">
                <Globe2 size={10} aria-hidden="true" /> {displayHost}
              </a>
              <a href={plansUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-[#C7A566] hover:text-[#E7D3A1]">
                Invest on Madallion ↗
              </a>
            </div>
          </div>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => void downloadReceipt()}
              disabled={busy}
              className="flex items-center justify-center gap-2 rounded-2xl border border-white/15 bg-white/[.04] px-4 py-3 text-xs font-semibold text-white transition hover:bg-white/[.08] disabled:cursor-wait disabled:opacity-60"
            >
              <Download size={15} aria-hidden="true" /> Download
            </button>
            <button
              type="button"
              onClick={() => void copyCaption()}
              className="flex items-center justify-center gap-2 rounded-2xl border border-white/15 bg-white/[.04] px-4 py-3 text-xs font-semibold text-white transition hover:bg-white/[.08]"
            >
              {copied ? <CheckCircle2 size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
              {copied ? 'Copied' : 'Copy caption'}
            </button>
          </div>
          <button
            type="button"
            onClick={() => void downloadCertificate()}
            disabled={busy}
            className="mt-2 flex w-full items-center justify-center gap-2 rounded-2xl border border-[#C7A566]/30 bg-[#C7A566]/10 px-4 py-2.5 text-[10px] font-bold uppercase tracking-[.1em] text-[#E7D3A1] transition hover:bg-[#C7A566]/15 disabled:cursor-wait disabled:opacity-60"
          >
            <Download size={13} aria-hidden="true" /> Download certificate image
          </button>

          {message && <p role="status" className="mt-3 text-center text-xs text-[#E7D3A1]">{message}</p>}

          <div className="mt-3 rounded-xl border border-white/10 bg-white/[.045] p-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[9px] font-bold uppercase tracking-[.12em] text-[#94A69D]">{verified ? 'Verified withdrawal certificate' : 'Withdrawal certificate'}</p>
              {signedUrl && (
                <a href={verifyUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#b9f47f]">
                  <Link2 size={10} aria-hidden="true" /> Public link
                </a>
              )}
            </div>
            {preview ? (
              <p className="mt-1 text-[11px] leading-4 text-[#A8C7B8]">Sample preview. Production certificates use a signed public link.</p>
            ) : certificateLoading ? (
              <p className="mt-1 text-[11px] text-[#A8C7B8]">Checking for a signed certificate…</p>
            ) : certificate ? (
              <p className="mt-1 text-[11px] leading-4 text-[#A8C7B8]">
                {verified ? 'Verified by Madallion Fund.' : 'Certificate generated · verification pending.'}
                {certificate.expires_at ? ` Link expires ${dateLabel(certificate.expires_at, 'per terms')}.` : ''}
              </p>
            ) : (
              <p className="mt-1 text-[11px] leading-4 text-[#A8C7B8]">Generate a signed public certificate for this payout.</p>
            )}
            {!preview && !signedUrl && withdrawalId != null && (
              <button
                type="button"
                disabled={shareBusy}
                onClick={() => void createShare()}
                className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-[#C7A566]/40 bg-[#C7A566]/10 px-2.5 py-1.5 text-[10px] font-semibold text-[#E7D3A1] disabled:opacity-50"
              >
                <Link2 size={11} aria-hidden="true" /> {shareBusy ? 'Creating…' : 'Create signed certificate'}
              </button>
            )}
            {shareMessage && <p role="status" className="mt-2 text-[10px] text-[#b9f47f]">{shareMessage}</p>}
            {shareError && <p role="alert" className="mt-2 text-[10px] text-rose-300">{shareError}</p>}
          </div>

          <p className="mt-4 text-center text-[10px] leading-4 text-[#8eaea0]">
            Terms and conditions apply. Your certificate shows only the masked payout record; no account access is shared.
          </p>

          <div className="mt-4 flex items-center justify-between gap-3 border-t border-white/10 pt-4">
            <Link href="/dashboard/activity" className="inline-flex items-center gap-1 text-xs font-semibold text-[#b9f47f]">
              View activity <ArrowRight size={13} aria-hidden="true" />
            </Link>
            <button type="button" onClick={onClose} className="text-xs font-semibold text-[#8eaea0] underline underline-offset-2">
              Share later
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  )
}

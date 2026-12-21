'use client'

import { useState } from 'react'
import { createPortal } from 'react-dom'
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Banknote,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Globe2,
  Link2,
  ShieldCheck,
  Share2,
  Sparkles,
  X,
} from 'lucide-react'
import { dateLabel, safeHttpsUrl } from '@/lib/shareable-image'
import { SocialShareButtons } from '@/components/social-share-buttons'

export type CertificateSharePosterProps = {
  open: boolean
  onClose: () => void
  withdrawal: boolean
  holder: string
  amount: string
  asset: string
  network?: string
  addressMasked?: string
  statusLabel: string
  verified: boolean
  reference: string
  date: string
  proofId: string
  explorer: { name: string; url?: string; txHash?: string }
  previewSrc: string
  verifyUrl: string
  plansUrl: string
  origin: string
  displayHost: string
  caption: string
  busy: boolean
  message: string
  copied: boolean
  onShare: () => void
  onDownload: () => void
  onDownloadCertificate?: () => void
  onCopyCaption: () => void
  certificate?: { expires_at?: string } | null
  certificateLoading: boolean
  signedUrl: string | null
  shareBusy: boolean
  shareMessage: string
  shareError: string
  onCreateShare: () => void
  withdrawalId: string | number | null
}

export function CertificateSharePoster({
  open,
  onClose,
  withdrawal,
  holder,
  amount,
  asset,
  network,
  addressMasked,
  statusLabel,
  verified,
  reference,
  date,
  proofId,
  explorer,
  previewSrc,
  verifyUrl,
  plansUrl,
  origin,
  displayHost,
  caption,
  busy,
  message,
  copied,
  onShare,
  onDownload,
  onDownloadCertificate,
  onCopyCaption,
  certificate,
  certificateLoading,
  signedUrl,
  shareBusy,
  shareMessage,
  shareError,
  onCreateShare,
  withdrawalId,
}: CertificateSharePosterProps) {
  const [hashCopied, setHashCopied] = useState(false)

  if (!open || typeof document === 'undefined') return null

  const publicUrl = safeHttpsUrl(verifyUrl)

  async function copyHash() {
    if (!explorer.txHash) return
    try {
      await navigator.clipboard.writeText(explorer.txHash)
      setHashCopied(true)
      window.setTimeout(() => setHashCopied(false), 2000)
    } catch {
      // Clipboard access can be blocked; the hash stays selectable.
    }
  }
  const label = withdrawal ? 'withdrawal' : 'deposit'
  const explorerName = explorer.name || 'Block explorer'

  return createPortal(
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/80 backdrop-blur-md sm:items-center sm:p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={`payment-proof-${proofId}`}
        onClick={(event) => event.stopPropagation()}
        className="relative max-h-[96svh] w-full max-w-md overflow-y-auto rounded-t-[2rem] border border-[#C7A566]/40 bg-[#06130F] text-white shadow-[0_40px_120px_rgba(0,0,0,.72)] sm:rounded-[2rem]"
      >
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
              aria-label="Close share receipt"
              className="inline-flex size-9 items-center justify-center rounded-full border border-white/20 text-white/80 transition hover:bg-white/10"
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>

          <div className="mt-5 flex flex-col items-center text-center">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#C7A566]/45 bg-[#C7A566]/12 px-3 py-1 text-[9px] font-black uppercase tracking-[.24em] text-[#E7D3A1]">
              <Sparkles size={11} aria-hidden="true" /> {withdrawal ? 'Withdrawal certificate' : 'Deposit certificate'}
            </span>

            <div className="relative mt-6 flex w-full flex-col items-center">
              <div className="flex items-center justify-center">
                <span className="-rotate-6 rounded-md bg-white px-4 py-1.5 text-lg font-black uppercase tracking-tight text-[#06130F] shadow-xl">
                  {withdrawal ? 'Withdrawal' : 'Deposit'}
                </span>
                <span className="-ml-2 rotate-3 rounded-md bg-[#b9f47f] px-4 py-1.5 text-lg font-black uppercase tracking-tight text-[#06130F] shadow-xl">
                  {withdrawal ? 'paid' : 'credited'}
                </span>
              </div>

              <div className="relative mt-5 flex size-32 items-center justify-center rounded-full bg-[radial-gradient(circle_at_30%_25%,#ffe9bd,#f5b84b_46%,#b57a1e)] shadow-[0_28px_70px_rgba(245,184,75,.34)] ring-1 ring-white/50">
                <div className="flex size-24 items-center justify-center rounded-full border-4 border-[#0b4537]/25 bg-[#06130F]/92 text-4xl font-black text-[#E7D3A1]">
                  {asset === 'USDC' ? '$' : '₮'}
                </div>
                <span aria-hidden="true" className="absolute -right-1 top-2 rounded-full bg-[#b9f47f] px-2 py-0.5 text-[9px] font-black uppercase tracking-[.12em] text-[#06130F]">
                  {asset}
                </span>
                <span aria-hidden="true" className="absolute -left-2 bottom-2 inline-flex items-center gap-1 rounded-full bg-[#06130F] px-2 py-0.5 text-[9px] font-black uppercase tracking-[.12em] text-[#E7D3A1] ring-1 ring-[#C7A566]/30">
                  {withdrawal ? <ArrowUpFromLine size={10} aria-hidden="true" /> : <ArrowDownToLine size={10} aria-hidden="true" />}
                  {network ?? 'On-chain'}
                </span>
              </div>
            </div>

            <p className="mt-7 text-2xl font-black uppercase tracking-[.22em] text-white/80">{withdrawal ? 'You withdrew' : 'You deposited'}</p>
            <p className="mt-1 text-6xl font-black leading-none text-[#E7D3A1] drop-shadow-[0_0_34px_rgba(245,184,75,.35)]">
              {amount.replace(` ${asset}`, '')}
            </p>
            <p className="mt-2 text-sm font-bold uppercase tracking-[.2em] text-white/70">{asset}{network ? ` · ${network}` : ''}</p>

            <h2 id={`payment-proof-${proofId}`} className="mt-5 text-base font-semibold text-white">
              Share your {label} receipt
            </h2>
            <p className="mt-2 max-w-xs text-sm leading-6 text-[#A8C7B8]">
              {verified
                ? `Your ${withdrawal ? 'payout' : 'deposit'} record is ready. Share the receipt to show a verified ${label} — account details are never included.`
                : `Your ${withdrawal ? 'payout' : 'deposit'} record is ready. The certificate is awaiting ledger verification — account details are never included.`}
            </p>

            <span className={`mt-3 inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[10px] font-bold uppercase tracking-[.14em] ${verified ? 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200' : 'border-amber-400/30 bg-amber-400/10 text-amber-200'}`}>
              <CheckCircle2 size={11} aria-hidden="true" /> {statusLabel}
            </span>
          </div>

          <div className="mt-5 grid grid-cols-2 gap-2 text-center">
            {[
              ['Amount', amount],
              ['Network', network ?? 'On-chain'],
              ['Reference', reference],
              ['Date', date],
            ].map(([itemLabel, value]) => (
              <div key={itemLabel} className="rounded-xl border border-white/10 bg-white/[.045] px-2 py-2">
                <p className="text-[9px] font-bold uppercase tracking-[.12em] text-[#94A69D]">{itemLabel}</p>
                <p className="mt-1 truncate text-[11px] font-semibold text-[#F3F6F2]">{value}</p>
              </div>
            ))}
          </div>
          {addressMasked && (
            <p className="mt-2 break-all text-center font-mono text-[10px] text-[#94A69D]">
              {withdrawal ? 'Payout wallet' : 'Deposit wallet'}: {addressMasked}
            </p>
          )}

          <div className="mt-4 rounded-2xl border border-[#C7A566]/35 bg-[#0B2B23] p-4 text-left">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[9px] font-black uppercase tracking-[.2em] text-[#C7A566]">On-chain verification</p>
                <p className="mt-1 text-lg font-black text-white">{explorerName}</p>
                <p className="mt-0.5 text-[10px] font-semibold uppercase tracking-[.14em] text-[#94A69D]">{asset}{network ? ` · ${network}` : ''}</p>
              </div>
              <span className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-1 text-[9px] font-black uppercase tracking-[.12em] ${verified ? 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200' : 'border-amber-400/30 bg-amber-400/10 text-amber-200'}`}>
                <ShieldCheck size={11} aria-hidden="true" /> {verified ? 'Verified' : 'Pending'}
              </span>
            </div>
            <div className="mt-3 rounded-xl border border-white/10 bg-black/25 p-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[9px] font-bold uppercase tracking-[.14em] text-[#94A69D]">Transaction hash</p>
                {explorer.txHash && (
                  <button
                    type="button"
                    onClick={() => void copyHash()}
                    className="inline-flex items-center gap-1 rounded-md border border-white/10 px-2 py-1 text-[9px] font-bold uppercase tracking-[.1em] text-[#A8C7B8] transition hover:bg-white/5 hover:text-white"
                  >
                    {hashCopied ? <CheckCircle2 size={10} aria-hidden="true" /> : <Copy size={10} aria-hidden="true" />}
                    {hashCopied ? 'Copied' : 'Copy'}
                  </button>
                )}
              </div>
              <p className="mt-1 break-all font-mono text-[11px] leading-5 text-[#E7D3A1]">
                {explorer.txHash ?? 'Awaiting transaction hash'}
              </p>
            </div>
            {explorer.url ? (
              <a
                href={explorer.url}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-[#C7A566] px-4 py-3 text-xs font-black uppercase tracking-[.12em] text-[#06130F] shadow-[0_14px_34px_rgba(199,165,102,.24)] transition hover:bg-[#E7D3A1]"
              >
                <ExternalLink size={14} aria-hidden="true" /> Open on {explorerName}
              </a>
            ) : (
              <p className="mt-3 rounded-xl border border-white/10 bg-white/[.03] px-3 py-2 text-center text-[10px] text-[#94A69D]">
                Explorer link appears after the transaction is broadcast.
              </p>
            )}
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[10px] font-semibold text-[#A8C7B8]">
              <a href={origin} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 hover:text-white">
                <Globe2 size={11} aria-hidden="true" /> {displayHost}
              </a>
              <a href={plansUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-[#C7A566] hover:text-[#E7D3A1]">
                Invest on Madallion ↗
              </a>
            </div>
          </div>

          <div className="relative mt-4 max-h-56 overflow-hidden rounded-2xl border border-[#C7A566]/30 bg-[#062b24] p-1.5">
            <img
              referrerPolicy="no-referrer"
              src={previewSrc}
              alt={`Madallion ${label} certificate for ${holder}`}
              className="block w-full rounded-xl"
            />
            <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-[#06130F] to-transparent" />
            {explorer.url || publicUrl ? (
              <a
                href={explorer.url || verifyUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="absolute bottom-2 left-1/2 inline-flex -translate-x-1/2 items-center gap-1 rounded-full border border-[#C7A566]/40 bg-[#06130F]/90 px-3 py-1 text-[10px] font-semibold text-[#E7D3A1]"
              >
                {explorer.url ? <><ExternalLink size={11} aria-hidden="true" /> Verify on {explorerName}</> : `Open public ${withdrawal ? 'certificate' : 'proof'}`}
              </a>
            ) : (
              <span className="absolute bottom-2 left-1/2 -translate-x-1/2 rounded-full border border-[#C7A566]/40 bg-[#06130F]/90 px-3 py-1 text-[10px] font-semibold text-[#E7D3A1]">
                Preview certificate
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={onShare}
            disabled={busy}
            className="mt-5 flex w-full items-center justify-center gap-2 rounded-2xl bg-[#b9f47f] px-5 py-4 text-sm font-black uppercase tracking-[.14em] text-[#06130F] shadow-[0_18px_44px_rgba(185,244,127,.28)] transition active:translate-y-px disabled:cursor-wait disabled:opacity-60"
          >
            <Share2 size={17} aria-hidden="true" /> {busy ? 'Preparing…' : `Share ${label} receipt`}
          </button>
          <SocialShareButtons url={publicUrl || plansUrl} text={caption} className="mt-2" />
          <div className="mt-2 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onDownload}
              disabled={busy}
              className="flex items-center justify-center gap-2 rounded-2xl border border-white/15 bg-white/[.04] px-4 py-3 text-xs font-semibold text-white transition hover:bg-white/[.08] disabled:cursor-wait disabled:opacity-60"
            >
              <Download size={15} aria-hidden="true" /> Download
            </button>
            <button
              type="button"
              onClick={onCopyCaption}
              className="flex items-center justify-center gap-2 rounded-2xl border border-white/15 bg-white/[.04] px-4 py-3 text-xs font-semibold text-white transition hover:bg-white/[.08]"
            >
              {copied ? <CheckCircle2 size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
              {copied ? 'Copied' : 'Copy caption'}
            </button>
          </div>
          {onDownloadCertificate && (
            <button
              type="button"
              onClick={onDownloadCertificate}
              disabled={busy}
              className="mt-2 flex w-full items-center justify-center gap-2 rounded-2xl border border-[#C7A566]/30 bg-[#C7A566]/10 px-4 py-2.5 text-[10px] font-bold uppercase tracking-[.1em] text-[#E7D3A1] transition hover:bg-[#C7A566]/15 disabled:cursor-wait disabled:opacity-60"
            >
              <Download size={13} aria-hidden="true" /> Download certificate image
            </button>
          )}

          {message && <p role="status" className="mt-3 text-center text-xs text-[#E7D3A1]">{message}</p>}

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
                  onClick={onCreateShare}
                  className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-[#C7A566]/40 bg-[#C7A566]/10 px-2.5 py-1.5 text-[10px] font-semibold text-[#E7D3A1] disabled:opacity-50"
                >
                  <Link2 size={11} aria-hidden="true" /> {shareBusy ? 'Creating…' : 'Create signed certificate'}
                </button>
              )}
              {shareMessage && <p role="status" className="mt-2 text-[10px] text-[#b9f47f]">{shareMessage}</p>}
              {shareError && <p role="alert" className="mt-2 text-[10px] text-rose-300">{shareError}</p>}
            </div>
          )}

          <p className="mt-4 text-center text-[10px] leading-4 text-[#8eaea0]">
            {withdrawal
              ? 'Terms and conditions apply. Your receipt shows only the masked payout record; no account access is shared.'
              : 'No account access is shared. The public proof page shows only the masked deposit record.'}
          </p>
        </div>
      </div>
    </div>,
    document.body,
  )
}

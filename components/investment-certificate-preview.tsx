'use client'

import { useEffect, useMemo, useState } from 'react'
import { BadgeCheck, Clock3, Download, ExternalLink, Loader2 } from 'lucide-react'
import { buildInvestmentCertificateView } from '@/components/investment-certificate'
import type { Investment } from '@/lib/investment-api'
import { makeQrDataUrl, renderPng, safeHttpsUrl, saveFile } from '@/lib/shareable-image'
import { SITE_URL } from '@/lib/site-url'

export function InvestmentCertificatePreview({
  investment,
  memberName = '',
  certificate,
  signedShareUrl,
}: {
  investment: Investment
  memberName?: string
  certificate?: Record<string, any> | null
  signedShareUrl?: string
}) {
  const [origin, setOrigin] = useState(SITE_URL)
  const [qrDataUrl, setQrDataUrl] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  useEffect(() => {
    if (typeof window !== 'undefined') setOrigin(window.location.origin)
  }, [])

  const view = useMemo(
    () => buildInvestmentCertificateView({ investment, certificate, memberName, origin, qrDataUrl }),
    [investment, certificate, memberName, origin, qrDataUrl],
  )

  useEffect(() => {
    let active = true
    makeQrDataUrl(view.verifyUrl)
      .then((value) => { if (active) setQrDataUrl(value) })
      .catch(() => undefined)
    return () => { active = false }
  }, [view.verifyUrl])

  const publicUrl = safeHttpsUrl(signedShareUrl || certificate?.signed_share_url || certificate?.share_url)
  const previewSrc = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(view.svg)}`

  async function download() {
    setBusy(true)
    setMessage('')
    try {
      const qr = qrDataUrl || await makeQrDataUrl(view.verifyUrl)
      const exportView = buildInvestmentCertificateView({ investment, certificate, memberName, origin, qrDataUrl: qr })
      const blob = await renderPng(exportView.svg, 1080, 1350)
      saveFile(new File([blob], `madallion-certificate-${exportView.certificateId}.png`, { type: 'image/png' }))
      setMessage('Certificate image downloaded.')
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : 'Unable to download this certificate.')
    } finally {
      setBusy(false)
    }
  }

  if (!view.canGenerate) {
    return (
      <p className="mt-4 rounded-lg border border-amber-400/20 bg-amber-400/5 p-3 text-sm text-amber-200">
        This investment has no principal amount, so a certificate cannot be generated.
      </p>
    )
  }

  return (
    <section className="mt-4 rounded-2xl border border-[#C7A566]/25 bg-[#081421]/90 p-4" aria-label="Investment certificate preview">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[.16em] text-[#C7A566]">Investment certificate</p>
          <p className="mt-1 text-sm font-semibold text-[#F3F6F2]">{view.plan}</p>
        </div>
        <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-semibold ${view.verified ? 'border-[#B9F47F]/25 bg-[#B9F47F]/10 text-[#D9FFB2]' : 'border-amber-400/25 bg-amber-400/10 text-amber-200'}`}>
          {view.verified ? <BadgeCheck size={12} aria-hidden="true" /> : <Clock3 size={12} aria-hidden="true" />}
          {view.verified ? 'Verified' : 'Pending'}
        </span>
      </div>

      <div className="mt-3 overflow-hidden rounded-2xl border border-[#C7A566]/25 bg-[#062b24] p-1.5">
        <img referrerPolicy="no-referrer" src={previewSrc} alt={`Investment certificate for ${view.holder}`} className="mx-auto block max-h-[34rem] w-auto rounded-xl" />
      </div>

      <div className="mt-3 grid grid-cols-3 gap-2">
        {[
          ['Invested', view.principal],
          ['Daily rate', view.rate],
          ['Term', view.term],
        ].map(([label, value]) => (
          <div key={label} className="rounded-xl border border-white/10 bg-white/[.045] px-2.5 py-2">
            <p className="text-[9px] font-bold uppercase tracking-[.12em] text-[#94A69D]">{label}</p>
            <p className="mt-1 truncate text-[11px] font-semibold text-[#F3F6F2]">{value}</p>
          </div>
        ))}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => void download()}
          disabled={busy}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#B9F47F] px-3.5 py-2.5 text-xs font-semibold text-[#06130F] disabled:cursor-wait disabled:opacity-60"
        >
          {busy ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : <Download size={14} aria-hidden="true" />}
          {busy ? 'Preparing…' : 'Download certificate image'}
        </button>
        {publicUrl && (
          <a href={publicUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#B9F47F] underline underline-offset-4">
            Open public certificate <ExternalLink size={12} aria-hidden="true" />
          </a>
        )}
      </div>

      {message && <p role="status" className="mt-2 text-xs text-[#E7D3A1]">{message}</p>}
    </section>
  )
}

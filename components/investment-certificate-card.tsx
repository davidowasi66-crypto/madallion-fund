'use client'

import Link from 'next/link'
import useSWR from 'swr'
import { useEffect, useMemo, useState } from 'react'
import { ArrowRight, BadgeCheck, Clock3, Layers, Share2 } from 'lucide-react'
import { buildInvestmentCertificateView } from '@/components/investment-certificate'
import { getInvestmentCertificate } from '@/lib/member-routes'
import { makeQrDataUrl, safeHttpsUrl } from '@/lib/shareable-image'
import type { Investment } from '@/lib/investment-api'
import { useMemberReferralCode } from '@/lib/member-referral-code'
import { withReferralCode } from '@/lib/referral-invite'
import { SITE_URL } from '@/lib/site-url'

export function InvestmentCertificateCard({
  investment,
  memberName = '',
  onPreview,
}: {
  investment: Investment | null
  memberName?: string
  onPreview?: () => void
}) {
  const [origin, setOrigin] = useState(SITE_URL)
  const [qrDataUrl, setQrDataUrl] = useState('')
  const referralCode = useMemberReferralCode()
  const investmentId = investment?.id
  const { data: certificate, isLoading } = useSWR(
    investmentId == null ? null : ['investment-certificate', investmentId],
    () => getInvestmentCertificate(investmentId!).catch(() => null),
    { revalidateOnFocus: false },
  )

  useEffect(() => {
    if (typeof window !== 'undefined') setOrigin(window.location.origin)
  }, [])

  const view = useMemo(
    () => (investment ? buildInvestmentCertificateView({ investment, certificate, memberName, origin, qrDataUrl, referralCode }) : null),
    [investment, certificate, memberName, origin, qrDataUrl, referralCode],
  )

  useEffect(() => {
    if (!view) return
    let active = true
    makeQrDataUrl(view.verifyUrl)
      .then((value) => {
        if (active) setQrDataUrl(value)
      })
      .catch(() => undefined)
    return () => {
      active = false
    }
  }, [view?.verifyUrl])

  if (!investment || !view) {
    return (
      <section className="rounded-3xl border border-dashed border-white/15 bg-white/[.035] p-4" aria-label="Investment certificate">
        <div className="flex items-start gap-3">
          <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/5 text-[#b9f47f]">
            <Layers size={18} aria-hidden="true" />
          </span>
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[.16em] text-[#C7A566]">Investment certificate</p>
            <h3 className="mt-1 text-sm font-semibold text-white">Your investment certificate will appear here</h3>
            <p className="mt-1 text-xs leading-5 text-[#94A69D]">Invest in a plan to generate a shareable certificate with your plan terms.</p>
            <Link href="/plans" className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-[#b9f47f] underline underline-offset-4">
              Explore plans <ArrowRight size={13} aria-hidden="true" />
            </Link>
          </div>
        </div>
      </section>
    )
  }

  const publicUrl = view.verified ? safeHttpsUrl(certificate?.signed_share_url ?? certificate?.share_url) : ''
  const shareUrl = withReferralCode(publicUrl || view.verifyUrl, referralCode)
  const previewSrc = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(view.svg)}`

  return (
    <section className="overflow-hidden rounded-3xl border border-[#C7A566]/25 bg-[#0b2420] p-4" aria-label="Investment certificate">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[.16em] text-[#C7A566]">Investment certificate</p>
          <h3 className="mt-1 text-sm font-semibold text-white">{view.plan}</h3>
          <p className="mt-1 text-xs leading-5 text-[#94A69D]">Auto-generated from your ledger position.</p>
        </div>
        <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-semibold ${view.verified ? 'border-emerald-400/25 bg-emerald-400/10 text-emerald-200' : 'border-amber-400/25 bg-amber-400/10 text-amber-200'}`}>
          {view.verified ? <BadgeCheck size={12} aria-hidden="true" /> : <Clock3 size={12} aria-hidden="true" />}
          {view.verified ? 'Verified' : 'Pending'}
        </span>
      </div>

      <div className="mt-3 overflow-hidden rounded-2xl border border-[#C7A566]/25 bg-[#062b24] p-1.5">
        <img referrerPolicy="no-referrer" src={previewSrc} alt={`Investment certificate for ${view.holder}`} className="mx-auto block max-h-80 w-auto rounded-xl" />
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
        {onPreview && (
          <button
            type="button"
            onClick={onPreview}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#b9f47f] px-3.5 py-2.5 text-xs font-semibold text-[#06130F]"
          >
            <Share2 size={14} aria-hidden="true" /> Preview &amp; share
          </button>
        )}
        {(publicUrl || view.verifyUrl) && (
          <a href={shareUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#b9f47f] underline underline-offset-4">
            {view.verified ? 'Public certificate' : 'Verification page'} <ArrowRight size={12} aria-hidden="true" />
          </a>
        )}
        {isLoading && <span className="text-[10px] text-[#94A69D]">Checking ledger certificate…</span>}
      </div>
    </section>
  )
}

'use client'

import useSWR from 'swr'
import { useEffect, useMemo, useState } from 'react'
import { CheckCircle2, Copy, Download, Link2, MessageCircle, Share2 } from 'lucide-react'
import type { Investment } from '@/lib/investment-api'
import { getInvestmentCertificate } from '@/lib/member-routes'
import { investmentCertificateIsVerified } from '@/lib/certificate-verification'
import { ShareLinkManager } from '@/components/share-link-manager'
import { dateLabel, makeQrDataUrl, money, renderPng, safeHttpsUrl, saveFile, shareImage, toDate, xml } from '@/lib/shareable-image'

function stableCertificateId(investmentId: unknown, createdAt: unknown, plan: string): string {
  const serial = String(investmentId ?? '').replace(/\D/g, '').slice(-6).padStart(6, '0')
  const year = (toDate(createdAt) ?? new Date()).getFullYear()
  const seed = `${investmentId ?? 'investment'}|${createdAt ?? ''}|${plan}`
  let hash = 2166136261
  for (let index = 0; index < seed.length; index++) {
    hash = Math.imul(hash ^ seed.charCodeAt(index), 16777619)
  }
  return `MDF-${year}-${serial}-${(hash >>> 0).toString(36).toUpperCase().padStart(5, '0').slice(-5)}`
}

function numericValue(value: unknown): number {
  const parsed = Number(String(value ?? '').replace(/,/g, ''))
  return Number.isFinite(parsed) ? parsed : 0
}

function certificateRate(investment: Investment, certificate: Record<string, any> | null | undefined) {
  const bps = Number(certificate?.daily_rate_bps ?? investment.daily_rate_bps ?? investment.plan?.daily_rate_bps ?? 0)
  const daily = bps > 0 ? bps / 100 : Number(investment.plan?.roi_percent ?? 0)
  const days = Number(certificate?.duration_days ?? investment.plan?.duration_days ?? 0)
  return {
    daily: Number.isFinite(daily) ? daily : 0,
    label: Number.isFinite(daily) && daily > 0 ? `${daily.toFixed(2)}% daily` : 'Plan rate',
    days: Number.isFinite(days) ? days : 0,
    term: Number.isFinite(days) && days > 0 ? `${days} days` : 'Plan term',
  }
}

function expectedReturn(investment: Investment, certificate: Record<string, any> | null | undefined): number {
  const direct = Number(certificate?.expected_return ?? certificate?.expected_return_amount)
  if (Number.isFinite(direct) && direct > 0) return direct
  const displayPrincipal = numericValue(certificate?.display_principal)
  const principal = displayPrincipal > 0 ? displayPrincipal : numericValue(certificate?.principal ?? investment.principal)
  const dailyRateBps = Number(certificate?.daily_rate_bps ?? investment.daily_rate_bps ?? investment.plan?.daily_rate_bps ?? 0)
  const durationDays = Number(certificate?.duration_days ?? investment.plan?.duration_days ?? 0)
  if (principal > 0 && dailyRateBps > 0 && durationDays > 0) {
    return principal * (dailyRateBps / 10_000) * durationDays
  }
  const roiPercent = Number(investment.plan?.roi_percent ?? 0)
  if (principal > 0 && roiPercent > 0) return principal * (roiPercent / 100)
  const accrued = Number(investment.net_accrued_total ?? investment.accrued_total)
  return Number.isFinite(accrued) ? accrued : 0
}

/** Verification must come from the ledger flag and a live contract status, never from the browser. */
export function investmentCertificateVerified(
  investment: Investment,
  certificate: Record<string, any> | null | undefined,
): boolean {
  return investmentCertificateIsVerified(certificate?.is_verified, certificate?.status ?? investment.status)
}

export function investmentCertificateVerifyUrl(
  investment: Investment,
  certificate: Record<string, any> | null | undefined,
  origin: string,
): string {
  const signed = investmentCertificateVerified(investment, certificate)
    ? safeHttpsUrl(certificate?.signed_share_url ?? certificate?.share_url)
    : null
  return signed || `${origin}/plans?utm_source=investment_certificate&utm_medium=share&utm_campaign=member_certificate`
}

export function certificateSvg({
  holder,
  plan,
  principal,
  expected,
  certificateId,
  issued,
  maturity,
  currency,
  rate,
  term,
  displayUrl,
  qrDataUrl,
  verified,
}: {
  holder: string
  plan: string
  principal: string
  expected: string
  certificateId: string
  issued: string
  maturity: string
  currency: string
  rate: string
  term: string
  displayUrl: string
  qrDataUrl: string
  verified: boolean
}) {
  const nameSize = holder.length > 28 ? 36 : holder.length > 20 ? 44 : 54
  const planSize = plan.length > 30 ? 24 : plan.length > 20 ? 28 : 32
  const urlSize = displayUrl.length > 50 ? 18 : displayUrl.length > 40 ? 21 : displayUrl.length > 30 ? 24 : 30
  const watermark = verified ? 'VERIFIED BY MADALLION FUND' : 'UNVERIFIED RECORD'
  const sealLabel = verified ? 'VERIFIED' : 'PENDING'
  const sealPath = verified
    ? '<path d="M-20 1l14 14 28-31" fill="none" stroke="#d9f7a8" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>'
    : '<path d="M0 -20v28M0 20v2" fill="none" stroke="#f5b84b" stroke-width="7" stroke-linecap="round"/>'
  const sealColor = verified ? '#d9f7a8' : '#f5b84b'
  const qr = qrDataUrl
    ? `<image href="${qrDataUrl}" x="890" y="1182" width="100" height="100" />`
    : `<rect x="890" y="1182" width="100" height="100" rx="12" fill="${sealColor}" opacity=".2" /><text x="940" y="1240" text-anchor="middle" fill="${sealColor}" font-family="Arial,Helvetica,sans-serif" font-size="14" font-weight="700">SCAN</text>`

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350" viewBox="0 0 1080 1350">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        <stop stop-color="#062b24"/><stop offset=".55" stop-color="#0b4537"/><stop offset="1" stop-color="#071a18"/>
      </linearGradient>
      <linearGradient id="lime" x1="0" y1="0" x2="1" y2="0">
        <stop stop-color="#d9f7a8"/><stop offset="1" stop-color="#8fe35c"/>
      </linearGradient>
      <radialGradient id="halo" cx=".5" cy=".5" r=".5">
        <stop stop-color="#b9f47f" stop-opacity=".22"/><stop offset="1" stop-color="#b9f47f" stop-opacity="0"/>
      </radialGradient>
      <pattern id="grid" width="44" height="44" patternUnits="userSpaceOnUse">
        <path d="M44 0H0V44" fill="none" stroke="#ffffff" stroke-opacity=".025"/>
      </pattern>
      <filter id="soft" x="-20%" y="-20%" width="140%" height="140%">
        <feGaussianBlur stdDeviation="18"/>
      </filter>
    </defs>

    <rect width="1080" height="1350" fill="url(#bg)"/>
    <rect width="1080" height="1350" fill="url(#grid)"/>
    <circle cx="960" cy="120" r="290" fill="url(#halo)"/>
    <circle cx="90" cy="1240" r="240" fill="#f5b84b" opacity=".07" filter="url(#soft)"/>
    <path d="M-40 1080C210 960 300 1180 560 1080s330-180 560-40" fill="none" stroke="#b9f47f" stroke-opacity=".08" stroke-width="60"/>

    <rect x="38" y="38" width="1004" height="1274" rx="38" fill="none" stroke="#C7A566" stroke-opacity=".62" stroke-width="2"/>
    <rect x="54" y="54" width="972" height="1242" rx="28" fill="none" stroke="#ffffff" stroke-opacity=".12"/>
    <rect x="70" y="72" width="188" height="42" rx="21" fill="#C7A566" fill-opacity=".14" stroke="#C7A566" stroke-opacity=".34"/>
    <text x="164" y="99" text-anchor="middle" fill="#E7D3A1" font-family="Arial,Helvetica,sans-serif" font-size="14" font-weight="700" letter-spacing="2.4">SHARE CARD</text>

    <g transform="rotate(-24 540 675)" fill="#d9f7a8" fill-opacity=".055" font-family="Arial,Helvetica,sans-serif" font-size="34" font-weight="700" letter-spacing="9" text-anchor="middle">
      <text x="540" y="430">${watermark}</text>
      <text x="540" y="690">${watermark}</text>
      <text x="540" y="950">${watermark}</text>
    </g>

    <path d="M88 136h84" stroke="#C7A566" stroke-width="7" stroke-linecap="round"/>
    <text x="88" y="190" fill="#E7D3A1" font-family="Arial,Helvetica,sans-serif" font-size="23" font-weight="700" letter-spacing="5">MADALLION FUND</text>
    <text x="88" y="248" fill="#ffffff" font-family="Arial,Helvetica,sans-serif" font-size="52" font-weight="700">Certificate of Investment</text>
    <text x="88" y="288" fill="#A8C7B8" font-family="Arial,Helvetica,sans-serif" font-size="19" letter-spacing="1">${verified ? 'Issued to a verified member' : 'Recorded certificate · verification pending'} · ${xml(currency)} portfolio · ${xml(rate)}</text>

    <g transform="translate(914 132)">
      <circle r="82" fill="${sealColor}" opacity=".1"/>
      <circle r="66" fill="none" stroke="${sealColor}" stroke-opacity=".55" stroke-width="2"/>
      <circle r="54" fill="none" stroke="${sealColor}" stroke-opacity=".22" stroke-width="1"/>
      ${sealPath}
      <text x="0" y="42" text-anchor="middle" fill="${sealColor}" font-family="Arial,Helvetica,sans-serif" font-size="13" font-weight="700" letter-spacing="2">${sealLabel}</text>
    </g>

    <text x="88" y="356" fill="#9fc4b4" font-family="Arial,Helvetica,sans-serif" font-size="17" letter-spacing="4">THIS CERTIFIES THAT</text>
    <text x="88" y="430" fill="#ffffff" font-family="Arial,Helvetica,sans-serif" font-size="${nameSize}" font-weight="700">${xml(holder)}</text>
    <line x1="88" y1="474" x2="992" y2="474" stroke="#ffffff" stroke-opacity=".16"/>

    <rect x="88" y="520" width="432" height="176" rx="22" fill="#ffffff" fill-opacity=".055" stroke="#ffffff" stroke-opacity=".11"/>
    <text x="116" y="570" fill="#9fc4b4" font-family="Arial,Helvetica,sans-serif" font-size="15" letter-spacing="3">INVESTMENT AMOUNT</text>
    <text x="116" y="642" fill="#ffffff" font-family="Arial,Helvetica,sans-serif" font-size="38" font-weight="700">${xml(principal)}</text>

    <rect x="560" y="520" width="432" height="176" rx="22" fill="#ffffff" fill-opacity=".055" stroke="#ffffff" stroke-opacity=".11"/>
    <text x="588" y="570" fill="#9fc4b4" font-family="Arial,Helvetica,sans-serif" font-size="15" letter-spacing="3">PLAN TYPE</text>
    <text x="588" y="640" fill="#ffffff" font-family="Arial,Helvetica,sans-serif" font-size="${planSize}" font-weight="700">${xml(plan)}</text>

    <rect x="88" y="724" width="432" height="176" rx="22" fill="#b9f47f" fill-opacity=".1" stroke="#b9f47f" stroke-opacity=".34"/>
    <text x="116" y="774" fill="#b9f47f" font-family="Arial,Helvetica,sans-serif" font-size="15" letter-spacing="3">EXPECTED RETURN</text>
    <text x="116" y="846" fill="#d9f7a8" font-family="Arial,Helvetica,sans-serif" font-size="38" font-weight="700">${xml(expected)}</text>

    <rect x="560" y="724" width="432" height="176" rx="22" fill="#ffffff" fill-opacity=".055" stroke="#ffffff" stroke-opacity=".11"/>
    <text x="588" y="774" fill="#9fc4b4" font-family="Arial,Helvetica,sans-serif" font-size="15" letter-spacing="3">CERTIFICATE ID</text>
    <text x="588" y="834" fill="#ffffff" font-family="'Courier New',monospace" font-size="24" font-weight="700">${xml(certificateId)}</text>
    <text x="588" y="866" fill="#9fc4b4" font-family="Arial,Helvetica,sans-serif" font-size="13">Unique to this investment</text>

    <rect x="88" y="928" width="432" height="104" rx="20" fill="#C7A566" fill-opacity=".14" stroke="#C7A566" stroke-opacity=".48"/>
    <text x="116" y="966" fill="#E7D3A1" font-family="Arial,Helvetica,sans-serif" font-size="14" letter-spacing="3">DAILY RATE</text>
    <text x="116" y="1011" fill="#ffffff" font-family="Arial,Helvetica,sans-serif" font-size="32" font-weight="700">${xml(rate)}</text>

    <rect x="560" y="928" width="432" height="104" rx="20" fill="#ffffff" fill-opacity=".055" stroke="#ffffff" stroke-opacity=".11"/>
    <text x="588" y="966" fill="#9fc4b4" font-family="Arial,Helvetica,sans-serif" font-size="14" letter-spacing="3">TERM</text>
    <text x="588" y="1011" fill="#ffffff" font-family="Arial,Helvetica,sans-serif" font-size="32" font-weight="700">${xml(term)}</text>

    <text x="88" y="1076" fill="#9fc4b4" font-family="Arial,Helvetica,sans-serif" font-size="18">Issued ${xml(issued)} · Matures ${xml(maturity)}</text>
    <text x="88" y="1110" fill="#789589" font-family="Arial,Helvetica,sans-serif" font-size="15">Projected return based on the plan's stated daily rate and term. Investments carry risk.</text>

    <line x1="88" y1="1136" x2="992" y2="1136" stroke="#C7A566" stroke-opacity=".32"/>
    <text x="88" y="1182" fill="#E7D3A1" font-family="Arial,Helvetica,sans-serif" font-size="16" font-weight="700" letter-spacing="3">${verified ? 'VERIFY THIS CERTIFICATE' : 'START YOUR OWN PLAN'}</text>
    <text x="88" y="1232" fill="#ffffff" font-family="Arial,Helvetica,sans-serif" font-size="${urlSize}" font-weight="700">${xml(displayUrl)}</text>
    <text x="88" y="1270" fill="#A8C7B8" font-family="Arial,Helvetica,sans-serif" font-size="16">${verified ? 'Scan the code or visit the link to verify this certificate.' : 'Scan the code or visit the link to explore Madallion plans.'}</text>
    <rect x="878" y="1170" width="124" height="124" rx="18" fill="#ffffff"/>
    ${qr}
    <text x="940" y="1306" text-anchor="middle" fill="#789589" font-family="Arial,Helvetica,sans-serif" font-size="12">${verified ? 'Verified by Madallion Fund' : 'Verification pending'}</text>
  </svg>`
}

export type InvestmentCertificateView = {
  canGenerate: boolean
  plan: string
  holder: string
  principal: string
  expected: string
  certificateId: string
  issued: string
  maturity: string
  currency: string
  rate: string
  term: string
  displayUrl: string
  plansUrl: string
  verifyUrl: string
  verified: boolean
  caption: string
  svg: string
}

export function buildInvestmentCertificateView({
  investment,
  certificate,
  memberName = '',
  origin,
  qrDataUrl = '',
}: {
  investment: Investment
  certificate?: Record<string, any> | null
  memberName?: string
  origin: string
  qrDataUrl?: string
}): InvestmentCertificateView {
  const plansUrl = `${origin}/plans?utm_source=investment_certificate&utm_medium=share&utm_campaign=member_certificate`
  const verified = investmentCertificateVerified(investment, certificate)
  const verifyUrl = investmentCertificateVerifyUrl(investment, certificate, origin)
  const displayUrl = (() => {
    try {
      const parsed = new URL(verifyUrl)
      return `${parsed.host}${parsed.pathname}`.replace(/\/$/, '')
    } catch {
      return `${origin.replace(/^https?:\/\//, '').replace(/\/$/, '')}/plans`
    }
  })()
  const displayPrincipal = numericValue(certificate?.display_principal)
  const principalValue = displayPrincipal > 0 ? displayPrincipal : numericValue(certificate?.principal ?? investment.principal)
  const canGenerate = principalValue > 0
  const currency = String(certificate?.currency ?? investment.currency ?? 'USDT').toUpperCase() === 'USDC' ? 'USDC' : 'USDT'
  const plan = String(certificate?.plan_name ?? investment.plan?.name ?? investment.plan_name ?? 'Madallion plan')
  const holder = String(certificate?.user_name ?? certificate?.member_name ?? certificate?.investor_name ?? memberName ?? '').trim() || 'Madallion investor'
  const certificateId = certificate?.certificate_id != null
    ? String(certificate.certificate_id)
    : stableCertificateId(investment.id, certificate?.issued_at ?? investment.created_at ?? investment.started_at, plan)
  const principal = money(principalValue, currency)
  const expectedValue = expectedReturn(investment, certificate)
  const expectedFromLedger = numericValue(certificate?.expected_return_display ?? certificate?.expected_return)
  const expected = expectedFromLedger > 0
    ? money(expectedFromLedger, currency)
    : expectedValue > 0
      ? money(expectedValue, currency)
      : 'Pending'
  const { label: rate, term } = certificateRate(investment, certificate)
  const caption = verified
    ? `My Madallion investment certificate · ${plan} · ${rate} · ${term}. Verify: ${verifyUrl}`
    : `My Madallion investment record · ${plan} · ${rate} · ${term}. Explore plans: ${plansUrl}`
  const issued = dateLabel(certificate?.issued_at ?? investment.created_at ?? investment.started_at, dateLabel(Date.now(), 'Today'))
  const maturity = dateLabel(
    certificate?.maturity_at ?? investment.maturity_at ?? investment.ends_at ?? investment.end_date ?? investment.maturity_date ?? investment.matures_at,
    'Per plan terms',
  )
  const svg = certificateSvg({ holder, plan, principal, expected, certificateId, issued, maturity, currency, rate, term, displayUrl, qrDataUrl, verified })
  return { canGenerate, plan, holder, principal, expected, certificateId, issued, maturity, currency, rate, term, displayUrl, plansUrl, verifyUrl, verified, caption, svg }
}

/** Builds and shares the investment certificate image outside the dashboard card. */
export async function shareInvestmentCertificate(investment: Investment, memberName = ''): Promise<'shared' | 'downloaded'> {
  const certificate = investment.id != null ? await getInvestmentCertificate(investment.id).catch(() => null) : null
  const origin = typeof window === 'undefined' ? 'https://madallion-fund.vercel.app' : window.location.origin
  const qrDataUrl = await makeQrDataUrl(investmentCertificateVerifyUrl(investment, certificate, origin))
  const view = buildInvestmentCertificateView({ investment, certificate, memberName, origin, qrDataUrl })
  if (!view.canGenerate) throw new Error('A certificate becomes available when the investment has a principal amount.')
  const blob = await renderPng(view.svg, 1080, 1350)
  const file = new File([blob], `madallion-certificate-${view.certificateId}.png`, { type: 'image/png' })
  return shareImage(file, 'My Madallion investment certificate', view.caption)
}

export function InvestmentCertificate({ investment, memberName = '' }: { investment: Investment; memberName?: string }) {
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  const [message, setMessage] = useState('')
  const [origin, setOrigin] = useState('https://madallion-fund.vercel.app')
  const [qrDataUrl, setQrDataUrl] = useState('')
  const investmentId = investment.id
  const { data: certificate, isLoading: certificateLoading } = useSWR(
    investmentId == null ? null : ['investment-certificate', investmentId],
    () => getInvestmentCertificate(investmentId!),
  )

  useEffect(() => {
    if (typeof window !== 'undefined') setOrigin(window.location.origin)
  }, [])

  const verifyUrl = investmentCertificateVerifyUrl(investment, certificate, origin)

  useEffect(() => {
    let active = true
    makeQrDataUrl(verifyUrl)
      .then((value) => { if (active) setQrDataUrl(value) })
      .catch(() => undefined)
    return () => { active = false }
  }, [verifyUrl])

  const view = useMemo(
    () => buildInvestmentCertificateView({ investment, certificate, memberName, origin, qrDataUrl }),
    [investment, certificate, memberName, origin, qrDataUrl],
  )
  const publicShareUrl = view.verified ? safeHttpsUrl(certificate?.signed_share_url ?? certificate?.share_url) ?? undefined : undefined
  const previewSrc = useMemo(() => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(view.svg)}`, [view.svg])

  async function createFile() {
    if (!view.canGenerate) throw new Error('A certificate becomes available when the investment has a principal amount.')
    const qr = qrDataUrl || await makeQrDataUrl(verifyUrl)
    const exportView = buildInvestmentCertificateView({ investment, certificate, memberName, origin, qrDataUrl: qr })
    const blob = await renderPng(exportView.svg, 1080, 1350)
    return new File([blob], `madallion-certificate-${exportView.certificateId}.png`, { type: 'image/png' })
  }

  async function download() {
    setBusy(true)
    setMessage('')
    try {
      saveFile(await createFile())
      setMessage('Certificate image downloaded.')
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : 'Unable to export this certificate.')
    } finally {
      setBusy(false)
    }
  }

  async function share() {
    setBusy(true)
    setMessage('')
    try {
      const file = await createFile()
      const text = view.caption
      if (navigator.canShare?.({ files: [file] }) && navigator.share) {
        await navigator.share({ files: [file], title: 'My Madallion investment certificate', text })
        setMessage('Certificate shared.')
      } else {
        saveFile(file)
        setMessage('Image sharing is unavailable here, so the certificate was downloaded instead.')
      }
    } catch (cause) {
      if (cause instanceof Error && cause.name === 'AbortError') return
      setMessage(cause instanceof Error ? cause.message : 'Unable to share this certificate.')
    } finally {
      setBusy(false)
    }
  }

  async function copyCaption() {
    try {
      await navigator.clipboard.writeText(view.caption)
      setCopied(true)
      setMessage('Caption copied. Paste it with your certificate image.')
      window.setTimeout(() => setCopied(false), 2200)
    } catch {
      setMessage('Copy is unavailable in this browser — select the caption text manually.')
    }
  }

  return (
    <section className="rounded-3xl border border-[#dfe8e2] bg-white p-4 lg:border-[#C7A566]/25 lg:bg-[#0b2420]" aria-label="Shareable investment certificate">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[.16em] text-[#65a85c] lg:text-[#C7A566]">Featured share card</p>
          <h2 className="mt-1 text-sm font-semibold text-[#0b4537] lg:text-white">Your investment milestone, ready to post</h2>
          <p className="mt-1 max-w-xl text-xs leading-5 text-[#708079] lg:text-[#8eaea0]">
            Auto-generated from your ledger position. {view.verified ? 'The QR code and link open the signed verification record.' : 'Verification is pending, so the QR code opens the live plan catalogue.'}
          </p>
        </div>
        <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold ${view.verified ? 'border-emerald-200 bg-emerald-50 text-emerald-800 lg:border-emerald-400/20 lg:bg-emerald-400/10 lg:text-emerald-200' : 'border-amber-200 bg-amber-50 text-amber-800 lg:border-amber-400/20 lg:bg-amber-400/10 lg:text-amber-200'}`}>
          <CheckCircle2 size={13} aria-hidden="true" /> {view.verified ? 'Verified by Madallion Fund' : 'Verification pending'}
        </span>
      </div>

      <div className="mt-4 overflow-hidden rounded-2xl border border-[#dfe8e2] bg-[#062b24] p-2 lg:border-[#C7A566]/30">
        <a
          href={view.verifyUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={view.verified ? 'Open the signed certificate verification in a new tab' : 'Open Madallion plans in a new tab'}
          className="group relative block rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C7A566]"
        >
          <img src={previewSrc} alt={`Shareable Madallion investment certificate for ${view.holder}`} className="block w-full rounded-xl" />
          <span className="absolute bottom-2 right-2 rounded-full border border-[#C7A566]/40 bg-[#06130F]/85 px-2.5 py-1 text-[10px] font-semibold text-[#E7D3A1] opacity-0 shadow-lg transition group-hover:opacity-100 group-focus-visible:opacity-100">
            {view.verified ? 'Open verification ↗' : 'Open plans page ↗'}
          </span>
        </a>
      </div>

      <div className="mt-3 grid grid-cols-3 gap-2">
        {[
          ['Invested', view.principal],
          ['Daily rate', view.rate],
          ['Term', view.term],
        ].map(([label, value]) => (
          <div key={label} className="rounded-xl border border-[#dfe8e2] bg-[#f4f8f3] px-3 py-2 lg:border-white/10 lg:bg-white/[.045]">
            <p className="text-[9px] font-bold uppercase tracking-[.12em] text-[#829088] lg:text-[#94A69D]">{label}</p>
            <p className="mt-1 truncate text-xs font-semibold text-[#0b4537] lg:text-[#F3F6F2]">{value}</p>
          </div>
        ))}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button type="button" disabled={!view.canGenerate || busy} onClick={() => void share()} className="soft-3d-button inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-40">
          <Share2 size={14} aria-hidden="true" /> {busy ? 'Preparing…' : 'Share image'}
        </button>
        <button type="button" disabled={!view.canGenerate || busy} onClick={() => void download()} className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#dfe8e2] px-4 py-2.5 text-xs font-semibold text-[#0b4537] disabled:cursor-not-allowed disabled:opacity-40 lg:border-white/15 lg:text-white">
          <Download size={14} aria-hidden="true" /> Download
        </button>
        <a href={`https://wa.me/?text=${encodeURIComponent(view.caption)}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#dfe8e2] px-4 py-2.5 text-xs font-semibold text-[#0b4537] hover:bg-[#f4f8f3] lg:border-white/15 lg:text-white lg:hover:bg-white/5">
          <MessageCircle size={14} aria-hidden="true" /> WhatsApp
        </a>
        <button type="button" onClick={() => void copyCaption()} className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#dfe8e2] px-4 py-2.5 text-xs font-semibold text-[#0b4537] hover:bg-[#f4f8f3] lg:border-white/15 lg:text-white lg:hover:bg-white/5">
          {copied ? <CheckCircle2 size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />} {copied ? 'Caption copied' : 'Copy caption'}
        </button>
        {publicShareUrl ? (
          <a href={publicShareUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#dfe8e2] px-4 py-2.5 text-xs font-semibold text-[#0b4537] hover:bg-[#f4f8f3] lg:border-white/15 lg:text-white lg:hover:bg-white/5">
            <Link2 size={14} aria-hidden="true" /> Public link
          </a>
        ) : (
          <button type="button" disabled aria-label="Public certificate link is unavailable" title={certificateLoading ? 'Checking for a signed certificate link' : 'No signed public link was returned'} className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#dfe8e2] px-4 py-2.5 text-xs font-semibold text-[#829088] disabled:cursor-not-allowed disabled:opacity-50 lg:border-white/15">
            <Link2 size={14} aria-hidden="true" /> Public link
          </button>
        )}
        <a href={view.plansUrl} target="_blank" rel="noopener noreferrer" className="text-[11px] font-semibold text-[#2f7a4a] underline underline-offset-4 lg:text-[#C7A566]">
          Open Madallion site ↗
        </a>
        <span className="text-[11px] text-[#708079] lg:text-[#8eaea0]">{view.verified ? 'Signed public link verified.' : publicShareUrl ? 'Signed public link available.' : 'Image sharing works without a public link.'}</span>
      </div>

      {!view.canGenerate && <p className="mt-3 text-xs text-amber-700 lg:text-amber-200">The certificate appears once the investment has a principal amount.</p>}
      {investmentId != null && <ShareLinkManager investmentId={investmentId} existingUrl={publicShareUrl} />}
      {message && <p role="status" className="mt-3 text-xs text-[#60716b] lg:text-[#a8c7b8]">{message}</p>}
    </section>
  )
}

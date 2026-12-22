'use client'

import useSWR from 'swr'
import { useEffect, useMemo, useState } from 'react'
import { CheckCircle2, Copy, Download, Link2, Share2 } from 'lucide-react'
import type { Investment } from '@/lib/investment-api'
import { getInvestmentCertificate } from '@/lib/member-routes'
import { createPublicShare } from '@/lib/share-api'
import { investmentCertificateIsVerified } from '@/lib/certificate-verification'
import { ShareLinkManager } from '@/components/share-link-manager'
import { SocialShareButtons } from '@/components/social-share-buttons'
import { useMemberReferralCode } from '@/lib/member-referral-code'
import { withReferralCode } from '@/lib/referral-invite'
import { SITE_URL } from '@/lib/site-url'
import { dateLabel, makeQrDataUrl, maskMemberName, money, renderPng, safeHttpsUrl, saveFile, shareImage, toDate, xml } from '@/lib/shareable-image'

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
  referralCode = '',
): string {
  const signed = investmentCertificateVerified(investment, certificate)
    ? safeHttpsUrl(certificate?.signed_share_url ?? certificate?.share_url)
    : null
  return withReferralCode(signed || `${origin}/plans?utm_source=investment_certificate&utm_medium=share&utm_campaign=member_certificate`, referralCode)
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
  const nameSize = holder.length > 28 ? 34 : holder.length > 20 ? 42 : 50
  const planSize = plan.length > 30 ? 22 : plan.length > 20 ? 26 : 30
  const urlSize = displayUrl.length > 50 ? 17 : displayUrl.length > 40 ? 20 : displayUrl.length > 30 ? 23 : 27
  const assetLabel = xml(currency)
  const watermark = verified ? 'VERIFIED BY MADALLION FUND' : 'UNVERIFIED RECORD'
  const sealLabel = verified ? 'VERIFIED' : 'PENDING'
  const sealPath = verified
    ? '<path d="M-20 1l14 14 28-31" fill="none" stroke="#d9f7a8" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>'
    : '<path d="M0 -20v28M0 20v2" fill="none" stroke="#f5b84b" stroke-width="7" stroke-linecap="round"/>'
  const sealColor = verified ? '#d9f7a8' : '#f5b84b'
  const qr = qrDataUrl
    ? `<image href="${qrDataUrl}" x="890" y="1146" width="100" height="100" />`
    : `<rect x="890" y="1146" width="100" height="100" rx="12" fill="${sealColor}" opacity=".2" /><text x="940" y="1204" text-anchor="middle" fill="${sealColor}" font-family="Arial,Helvetica,sans-serif" font-size="14" font-weight="700">SCAN</text>`

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350" viewBox="0 0 1080 1350">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        <stop stop-color="#041f1a"/><stop offset=".46" stop-color="#0b4537"/><stop offset=".78" stop-color="#082c25"/><stop offset="1" stop-color="#03100d"/>
      </linearGradient>
      <linearGradient id="lime" x1="0" y1="0" x2="1" y2="0">
        <stop stop-color="#eaffd2"/><stop offset=".52" stop-color="#b9f47f"/><stop offset="1" stop-color="#6fc83d"/>
      </linearGradient>
      <linearGradient id="gold" x1="0" y1="0" x2="1" y2="1">
        <stop stop-color="#fff2cf"/><stop offset=".48" stop-color="#e7d3a1"/><stop offset="1" stop-color="#b88932"/>
      </linearGradient>
      <linearGradient id="sheen" x1="0" y1="0" x2="1" y2="1">
        <stop stop-color="#ffffff" stop-opacity=".16"/><stop offset=".5" stop-color="#ffffff" stop-opacity=".02"/><stop offset="1" stop-color="#ffffff" stop-opacity="0"/>
      </linearGradient>
      <radialGradient id="halo" cx=".5" cy=".5" r=".5">
        <stop stop-color="#b9f47f" stop-opacity=".28"/><stop offset="1" stop-color="#b9f47f" stop-opacity="0"/>
      </radialGradient>
      <radialGradient id="goldHalo" cx=".5" cy=".5" r=".5">
        <stop stop-color="#f5b84b" stop-opacity=".2"/><stop offset="1" stop-color="#f5b84b" stop-opacity="0"/>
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
    <circle cx="74" cy="1248" r="300" fill="url(#goldHalo)" filter="url(#soft)"/>
    <path d="M-40 1080C210 960 300 1180 560 1080s330-180 560-40" fill="none" stroke="#b9f47f" stroke-opacity=".08" stroke-width="64"/>

    <rect x="34" y="34" width="1012" height="1282" rx="42" fill="none" stroke="url(#gold)" stroke-opacity=".78" stroke-width="2"/>
    <rect x="50" y="50" width="980" height="1250" rx="32" fill="none" stroke="#ffffff" stroke-opacity=".13"/>
    <rect x="66" y="66" width="948" height="1218" rx="26" fill="none" stroke="#C7A566" stroke-opacity=".2" stroke-dasharray="2 7"/>

    <path d="M72 206V72h134" fill="none" stroke="url(#gold)" stroke-opacity=".55" stroke-width="2"/>
    <path d="M1008 1144v134H874" fill="none" stroke="url(#gold)" stroke-opacity=".45" stroke-width="2"/>
    <circle cx="72" cy="72" r="5" fill="#E7D3A1" opacity=".75"/>
    <circle cx="1008" cy="1278" r="5" fill="#E7D3A1" opacity=".55"/>

    <g transform="translate(126 122)">
      <circle r="38" fill="url(#lime)" opacity=".14"/>
      <circle r="38" fill="none" stroke="url(#lime)" stroke-opacity=".62" stroke-width="2"/>
      <circle r="30" fill="none" stroke="#ffffff" stroke-opacity=".16"/>
      <text x="0" y="12" text-anchor="middle" fill="#eaffd2" font-family="Georgia,serif" font-size="35" font-weight="700">M</text>
    </g>
    <text x="180" y="112" fill="#E7D3A1" font-family="Arial,Helvetica,sans-serif" font-size="22" font-weight="700" letter-spacing="5">MADALLION FUND</text>
    <text x="180" y="142" fill="#8fb6a6" font-family="Arial,Helvetica,sans-serif" font-size="12" font-weight="700" letter-spacing="3.4">STABLECOIN CERTIFICATE · LEDGER BACKED</text>

    <text x="88" y="218" fill="#ffffff" font-family="Arial,Helvetica,sans-serif" font-size="50" font-weight="700">Certificate of Investment</text>
    <text x="88" y="258" fill="#A8C7B8" font-family="Arial,Helvetica,sans-serif" font-size="18" letter-spacing=".8">${verified ? 'Issued to a verified member' : 'Recorded certificate · verification pending'} · ${assetLabel} portfolio · ${xml(rate)}</text>

    <g transform="translate(914 132)">
      <circle r="84" fill="${sealColor}" opacity=".1"/>
      <circle r="68" fill="none" stroke="${sealColor}" stroke-opacity=".58" stroke-width="2"/>
      <circle r="55" fill="none" stroke="${sealColor}" stroke-opacity=".24"/>
      <circle r="48" fill="none" stroke="${sealColor}" stroke-opacity=".14" stroke-dasharray="2 5"/>
      ${sealPath}
      <text x="0" y="44" text-anchor="middle" fill="${sealColor}" font-family="Arial,Helvetica,sans-serif" font-size="12" font-weight="700" letter-spacing="2.4">${sealLabel}</text>
    </g>

    <g transform="translate(776 218)">
      <rect width="184" height="36" rx="18" fill="${assetLabel === 'USDC' ? '#8fd8ff' : '#b9f47f'}" fill-opacity=".12" stroke="${assetLabel === 'USDC' ? '#8fd8ff' : '#b9f47f'}" stroke-opacity=".42"/>
      <text x="92" y="24" text-anchor="middle" fill="${assetLabel === 'USDC' ? '#bfeaff' : '#d9f7a8'}" font-family="Arial,Helvetica,sans-serif" font-size="13" font-weight="700" letter-spacing="2.2">${assetLabel} · STABLECOIN</text>
    </g>

    <g transform="rotate(-24 540 675)" fill="#d9f7a8" fill-opacity=".045" font-family="Arial,Helvetica,sans-serif" font-size="32" font-weight="700" letter-spacing="10" text-anchor="middle">
      <text x="540" y="430">${watermark}</text>
      <text x="540" y="690">${watermark}</text>
      <text x="540" y="950">${watermark}</text>
    </g>

    <text x="88" y="326" fill="#9fc4b4" font-family="Arial,Helvetica,sans-serif" font-size="16" letter-spacing="4.2">THIS CERTIFIES THAT</text>
    <text x="88" y="396" fill="#ffffff" font-family="Arial,Helvetica,sans-serif" font-size="${nameSize}" font-weight="700">${xml(holder)}</text>
    <text x="88" y="430" fill="#8fb6a6" font-family="Arial,Helvetica,sans-serif" font-size="15">holds a ledger-recorded stablecoin position with Madallion Fund.</text>
    <line x1="88" y1="466" x2="992" y2="466" stroke="#ffffff" stroke-opacity=".16"/>
    <line x1="88" y1="470" x2="360" y2="470" stroke="url(#lime)" stroke-opacity=".55" stroke-width="2"/>

    <rect x="88" y="506" width="432" height="176" rx="24" fill="#ffffff" fill-opacity=".06" stroke="#ffffff" stroke-opacity=".13"/>
    <rect x="88" y="506" width="6" height="176" rx="3" fill="url(#gold)" opacity=".8"/>
    <text x="118" y="556" fill="#9fc4b4" font-family="Arial,Helvetica,sans-serif" font-size="14" letter-spacing="3">INVESTMENT AMOUNT</text>
    <text x="118" y="630" fill="#ffffff" font-family="Arial,Helvetica,sans-serif" font-size="40" font-weight="700">${xml(principal)}</text>
    <text x="118" y="658" fill="#789589" font-family="Arial,Helvetica,sans-serif" font-size="12">Principal recorded on the ledger</text>

    <rect x="560" y="506" width="432" height="176" rx="24" fill="#ffffff" fill-opacity=".06" stroke="#ffffff" stroke-opacity=".13"/>
    <text x="590" y="556" fill="#9fc4b4" font-family="Arial,Helvetica,sans-serif" font-size="14" letter-spacing="3">PLAN TYPE</text>
    <text x="590" y="622" fill="#ffffff" font-family="Arial,Helvetica,sans-serif" font-size="${planSize}" font-weight="700">${xml(plan)}</text>
    <text x="590" y="658" fill="#789589" font-family="Arial,Helvetica,sans-serif" font-size="12">Live plan terms</text>

    <rect x="88" y="710" width="432" height="176" rx="24" fill="#b9f47f" fill-opacity=".1" stroke="#b9f47f" stroke-opacity=".34"/>
    <text x="118" y="760" fill="#b9f47f" font-family="Arial,Helvetica,sans-serif" font-size="14" letter-spacing="3">EXPECTED RETURN</text>
    <text x="118" y="834" fill="#eaffd2" font-family="Arial,Helvetica,sans-serif" font-size="40" font-weight="700">${xml(expected)}</text>
    <text x="118" y="862" fill="#9fc4b4" font-family="Arial,Helvetica,sans-serif" font-size="12">Projected at maturity</text>

    <rect x="560" y="710" width="432" height="176" rx="24" fill="#ffffff" fill-opacity=".06" stroke="#ffffff" stroke-opacity=".13"/>
    <text x="590" y="760" fill="#9fc4b4" font-family="Arial,Helvetica,sans-serif" font-size="14" letter-spacing="3">CERTIFICATE ID</text>
    <text x="590" y="820" fill="#ffffff" font-family="'Courier New',monospace" font-size="22" font-weight="700">${xml(certificateId)}</text>
    <text x="590" y="856" fill="#789589" font-family="Arial,Helvetica,sans-serif" font-size="12">Unique to this investment</text>

    <rect x="88" y="914" width="432" height="104" rx="22" fill="#C7A566" fill-opacity=".14" stroke="#C7A566" stroke-opacity=".5"/>
    <text x="118" y="952" fill="#E7D3A1" font-family="Arial,Helvetica,sans-serif" font-size="13" letter-spacing="3">DAILY RATE</text>
    <text x="118" y="997" fill="#ffffff" font-family="Arial,Helvetica,sans-serif" font-size="31" font-weight="700">${xml(rate)}</text>

    <rect x="560" y="914" width="432" height="104" rx="22" fill="#ffffff" fill-opacity=".06" stroke="#ffffff" stroke-opacity=".13"/>
    <text x="590" y="952" fill="#9fc4b4" font-family="Arial,Helvetica,sans-serif" font-size="13" letter-spacing="3">TERM</text>
    <text x="590" y="997" fill="#ffffff" font-family="Arial,Helvetica,sans-serif" font-size="31" font-weight="700">${xml(term)}</text>

    <text x="88" y="1062" fill="#9fc4b4" font-family="Arial,Helvetica,sans-serif" font-size="17">Issued ${xml(issued)} · Matures ${xml(maturity)}</text>
    <text x="88" y="1096" fill="#789589" font-family="Arial,Helvetica,sans-serif" font-size="14">Projected return is based on the plan's stated daily rate and term. Investments carry risk.</text>

    <line x1="88" y1="1122" x2="992" y2="1122" stroke="#C7A566" stroke-opacity=".34"/>
    <text x="88" y="1166" fill="#E7D3A1" font-family="Arial,Helvetica,sans-serif" font-size="15" font-weight="700" letter-spacing="3">${verified ? 'VERIFY THIS CERTIFICATE' : 'START YOUR OWN PLAN'}</text>
    <text x="88" y="1212" fill="#ffffff" font-family="Arial,Helvetica,sans-serif" font-size="${urlSize}" font-weight="700">${xml(displayUrl)}</text>
    <text x="88" y="1246" fill="#A8C7B8" font-family="Arial,Helvetica,sans-serif" font-size="14">${verified ? 'Scan the code or visit the link to verify this certificate.' : 'Scan the code or visit the link to explore Madallion plans.'}</text>
    <rect x="878" y="1134" width="124" height="124" rx="18" fill="#ffffff"/>
    ${qr}
    <text x="940" y="1282" text-anchor="middle" fill="#789589" font-family="Arial,Helvetica,sans-serif" font-size="11">${verified ? 'Verified by Madallion Fund' : 'Verification pending'}</text>

    <rect x="0" y="1318" width="1080" height="32" fill="url(#lime)" opacity=".1"/>
    <text x="540" y="1338" text-anchor="middle" fill="#789589" font-family="Arial,Helvetica,sans-serif" font-size="10" font-weight="700" letter-spacing="3.4">MADALLION FUND · USDT / USDC · TRANSPARENT STABLECOIN YIELD</text>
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
  referralCode = '',
}: {
  investment: Investment
  certificate?: Record<string, any> | null
  memberName?: string
  origin: string
  qrDataUrl?: string
  referralCode?: string
}): InvestmentCertificateView {
  const plansUrl = withReferralCode(`${origin}/plans?utm_source=investment_certificate&utm_medium=share&utm_campaign=member_certificate`, referralCode)
  const verified = investmentCertificateVerified(investment, certificate)
  const verifyUrl = investmentCertificateVerifyUrl(investment, certificate, origin, referralCode)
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
  const holder = maskMemberName(
    certificate?.masked_member_name ??
    certificate?.member_alias ??
    certificate?.masked_name ??
    certificate?.user_name ??
    certificate?.member_name ??
    certificate?.investor_name ??
    memberName,
  )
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
    ? `My Madallion investment certificate · ${plan} · ${rate} · ${term}. Verify: ${verifyUrl} · Explore plans: ${plansUrl}`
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
export async function shareInvestmentCertificate(investment: Investment, memberName = '', referralCode = ''): Promise<'shared' | 'downloaded'> {
  let certificate = investment.id != null ? await getInvestmentCertificate(investment.id).catch(() => null) : null
  if (investment.id != null && !safeHttpsUrl(certificate?.signed_share_url ?? certificate?.share_url)) {
    const share = await createPublicShare(investment.id, 30).catch(() => null)
    if (share?.url) certificate = { ...(certificate ?? {}), signed_share_url: share.url }
  }
  const origin = typeof window === 'undefined' ? SITE_URL : window.location.origin
  const qrDataUrl = await makeQrDataUrl(investmentCertificateVerifyUrl(investment, certificate, origin, referralCode))
  const view = buildInvestmentCertificateView({ investment, certificate, memberName, origin, qrDataUrl, referralCode })
  if (!view.canGenerate) throw new Error('A certificate becomes available when the investment has a principal amount.')
  const blob = await renderPng(view.svg, 1080, 1350)
  const file = new File([blob], `madallion-certificate-${view.certificateId}.png`, { type: 'image/png' })
  return shareImage(file, 'My Madallion investment certificate', view.caption)
}

export function InvestmentCertificate({ investment, memberName = '' }: { investment: Investment; memberName?: string }) {
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  const [message, setMessage] = useState('')
  const [origin, setOrigin] = useState(SITE_URL)
  const [qrDataUrl, setQrDataUrl] = useState('')
  const investmentId = investment.id
  const referralCode = useMemberReferralCode()
  const { data: certificate, isLoading: certificateLoading } = useSWR(
    investmentId == null ? null : ['investment-certificate', investmentId],
    () => getInvestmentCertificate(investmentId!),
  )

  useEffect(() => {
    if (typeof window !== 'undefined') setOrigin(window.location.origin)
  }, [])

  const verifyUrl = investmentCertificateVerifyUrl(investment, certificate, origin, referralCode)

  useEffect(() => {
    let active = true
    makeQrDataUrl(verifyUrl)
      .then((value) => { if (active) setQrDataUrl(value) })
      .catch(() => undefined)
    return () => { active = false }
  }, [verifyUrl])

  const view = useMemo(
    () => buildInvestmentCertificateView({ investment, certificate, memberName, origin, qrDataUrl, referralCode }),
    [investment, certificate, memberName, origin, qrDataUrl, referralCode],
  )
  const publicShareUrl = view.verified ? safeHttpsUrl(certificate?.signed_share_url ?? certificate?.share_url) ?? undefined : undefined
  const publicShareWithRef = publicShareUrl ? withReferralCode(publicShareUrl, referralCode) : view.plansUrl
  const previewSrc = useMemo(() => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(view.svg)}`, [view.svg])

  async function createFile() {
    if (!view.canGenerate) throw new Error('A certificate becomes available when the investment has a principal amount.')
    const qr = qrDataUrl || await makeQrDataUrl(verifyUrl)
    const exportView = buildInvestmentCertificateView({ investment, certificate, memberName, origin, qrDataUrl: qr, referralCode })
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
          <img referrerPolicy="no-referrer" src={previewSrc} alt={`Shareable Madallion investment certificate for ${view.holder}`} className="block w-full rounded-xl" />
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
        <SocialShareButtons url={publicShareWithRef} text={view.caption} className="w-full sm:w-auto sm:grid-cols-3" />
        <button type="button" onClick={() => void copyCaption()} className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#dfe8e2] px-4 py-2.5 text-xs font-semibold text-[#0b4537] hover:bg-[#f4f8f3] lg:border-white/15 lg:text-white lg:hover:bg-white/5">
          {copied ? <CheckCircle2 size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />} {copied ? 'Caption copied' : 'Copy caption'}
        </button>
        {publicShareUrl ? (
          <a href={publicShareWithRef} target="_blank" rel="noopener noreferrer" className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#dfe8e2] px-4 py-2.5 text-xs font-semibold text-[#0b4537] hover:bg-[#f4f8f3] lg:border-white/15 lg:text-white lg:hover:bg-white/5">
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

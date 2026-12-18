'use client'

import Link from 'next/link'
import useSWR from 'swr'
import { useEffect, useMemo, useState } from 'react'
import { ArrowRight, Coins, Download, Link2, Share2, Sparkles, X } from 'lucide-react'
import { getPlans, PLANS_KEY, type Investment } from '@/lib/investment-api'
import { getInvestmentCertificate } from '@/lib/member-routes'
import { referralRewardForPlan } from '@/lib/referral-rewards'
import { buildInvestmentCertificateView, shareInvestmentCertificate } from '@/components/investment-certificate'
import { makeQrDataUrl, renderPng, safeHttpsUrl, saveFile } from '@/lib/shareable-image'
import { createPublicShare } from '@/lib/share-api'
import { useMemberReferralCode } from '@/lib/member-referral-code'
import { withReferralCode } from '@/lib/referral-invite'
import { SITE_URL } from '@/lib/site-url'
import { SocialShareButtons } from '@/components/social-share-buttons'
import { antiThrottleSwrConfig } from '@/lib/swr'

const money = (value: number) => `${Math.round(value).toLocaleString('en-US')} USDT`

function PosterBackdrop() {
  return (
    <>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage:
            'radial-gradient(circle at 50% 0%, rgba(185,244,127,.20), transparent 52%), radial-gradient(circle at 88% 72%, rgba(199,165,102,.14), transparent 46%)',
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

export function InvestmentShareDialog({
  investment,
  memberName = '',
  onClose,
}: {
  investment: Investment | null
  memberName?: string
  onClose: () => void
}) {
  if (!investment) return null
  return <InvestmentRewardPoster investment={investment} memberName={memberName} onClose={onClose} />
}

function InvestmentRewardPoster({
  investment,
  memberName,
  onClose,
}: {
  investment: Investment
  memberName: string
  onClose: () => void
}) {
  const [origin, setOrigin] = useState(SITE_URL)
  const [qrDataUrl, setQrDataUrl] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [linkBusy, setLinkBusy] = useState(false)
  const [linkMessage, setLinkMessage] = useState('')
  const referralCode = useMemberReferralCode()
  const { data: certificate, mutate: mutateCertificate } = useSWR(
    investment.id == null ? null : ['investment-certificate', investment.id],
    () => getInvestmentCertificate(investment.id!),
  )
  const { data: catalogue } = useSWR(PLANS_KEY, getPlans, antiThrottleSwrConfig)

  useEffect(() => {
    if (typeof window !== 'undefined') setOrigin(window.location.origin)
  }, [])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', onKey)
    }
  }, [onClose])

  const view = useMemo(
    () => buildInvestmentCertificateView({ investment, certificate, memberName, origin, qrDataUrl, referralCode }),
    [investment, certificate, memberName, origin, qrDataUrl, referralCode],
  )

  useEffect(() => {
    let active = true
    makeQrDataUrl(view.verifyUrl)
      .then((value) => { if (active) setQrDataUrl(value) })
      .catch(() => undefined)
    return () => { active = false }
  }, [view.verifyUrl])

  const signedUrl = safeHttpsUrl(certificate?.signed_share_url ?? certificate?.share_url)
  const livePlan = catalogue?.plans.find((plan) =>
    (investment.plan?.id != null && plan.id === investment.plan.id) || plan.name === investment.plan?.name,
  )
  const reward = referralRewardForPlan(livePlan ?? investment.plan)
  const previewSrc = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(view.svg)}`

  async function shareCard() {
    setBusy(true)
    setMessage('')
    try {
      const result = await shareInvestmentCertificate(investment, memberName, referralCode)
      setMessage(result === 'shared' ? 'Investment card shared.' : 'Card downloaded — share it anywhere.')
    } catch (cause) {
      if (cause instanceof Error && cause.name === 'AbortError') return
      setMessage(cause instanceof Error ? cause.message : 'Unable to share this card.')
    } finally {
      setBusy(false)
    }
  }

  async function copyPublicLink() {
    setLinkBusy(true)
    setLinkMessage('')
    try {
      let url = signedUrl ? withReferralCode(signedUrl, referralCode) : ''
      if (!url && investment.id != null) {
        const share = await createPublicShare(investment.id, 30)
        url = share?.url ? withReferralCode(share.url, referralCode) : ''
        if (share?.url) {
          await mutateCertificate(
            certificate ? { ...certificate, signed_share_url: share.url } : { signed_share_url: share.url },
            { revalidate: false },
          )
        }
      }
      if (!url) throw new Error('A public certificate link is not available yet.')
      await navigator.clipboard.writeText(url)
      setLinkMessage('Public certificate link copied.')
    } catch (cause) {
      setLinkMessage(cause instanceof Error ? cause.message : 'Unable to create the certificate link.')
    } finally {
      setLinkBusy(false)
    }
  }

  async function downloadCard() {
    setBusy(true)
    setMessage('')
    try {
      const qr = qrDataUrl || await makeQrDataUrl(view.verifyUrl)
      const exportView = buildInvestmentCertificateView({ investment, certificate, memberName, origin, qrDataUrl: qr, referralCode })
      const blob = await renderPng(exportView.svg, 1080, 1350)
      saveFile(new File([blob], `madallion-certificate-${exportView.certificateId}.png`, { type: 'image/png' }))
      setMessage('Investment card downloaded.')
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : 'Unable to download this card.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/80 backdrop-blur-md sm:items-center sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="investment-reward-title"
        className="relative max-h-[96svh] w-full max-w-md overflow-y-auto rounded-t-[2rem] border border-[#C7A566]/40 bg-[#06130F] text-white shadow-[0_40px_120px_rgba(0,0,0,.72)] sm:rounded-[2rem]"
      >
        <PosterBackdrop />
        <div className="relative p-5 sm:p-6">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-2 text-sm font-semibold tracking-tight">
              <span className="inline-flex size-8 items-center justify-center rounded-full bg-[#b9f47f]/15 text-[#b9f47f]">
                <Coins size={16} aria-hidden="true" />
              </span>
              Madallion <span className="text-[#b9f47f]">fund</span>
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close share popup"
              className="inline-flex size-9 items-center justify-center rounded-full border border-white/20 text-white/80 transition hover:bg-white/10"
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>

          <div className="mt-5 flex flex-col items-center text-center">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#b9f47f]/40 bg-[#b9f47f]/10 px-3 py-1 text-[9px] font-black uppercase tracking-[.24em] text-[#b9f47f]">
              <Sparkles size={11} aria-hidden="true" /> Referral bonus
            </span>

            <div className="relative mt-6 flex w-full flex-col items-center">
              <div className="flex items-center justify-center">
                <span className="-rotate-6 rounded-md bg-white px-4 py-1.5 text-lg font-black uppercase tracking-tight text-[#06130F] shadow-xl">
                  Invite
                </span>
                <span className="-ml-2 rotate-3 rounded-md bg-[#b9f47f] px-4 py-1.5 text-lg font-black uppercase tracking-tight text-[#06130F] shadow-xl">
                  &amp; earn
                </span>
              </div>

              <div className="relative mt-5 flex size-32 items-center justify-center rounded-full bg-[radial-gradient(circle_at_30%_25%,#e4ffc8,#b9f47f_46%,#5fae3c)] shadow-[0_28px_70px_rgba(185,244,127,.38)] ring-1 ring-white/50">
                <div className="flex size-24 items-center justify-center rounded-full border-4 border-[#0b4537]/25 bg-[#06130F]/92 text-4xl font-black text-[#b9f47f]">
                  ₮
                </div>
                <span aria-hidden="true" className="absolute -right-1 top-2 rounded-full bg-[#C7A566] px-2 py-0.5 text-[9px] font-black uppercase tracking-[.12em] text-[#171208]">
                  USDT
                </span>
              </div>
            </div>

            <p className="mt-7 text-2xl font-black uppercase tracking-[.22em] text-white/80">Get</p>
            {reward > 0 ? (
              <>
                <p className="mt-1 text-6xl font-black leading-none text-[#b9f47f] drop-shadow-[0_0_34px_rgba(185,244,127,.35)]">
                  {reward.toLocaleString('en-US')}
                </p>
                <p className="mt-2 text-sm font-bold uppercase tracking-[.2em] text-white/70">USDT per qualified referral</p>
              </>
            ) : (
              <>
                <p className="mt-1 text-4xl font-black leading-none text-[#b9f47f] drop-shadow-[0_0_34px_rgba(185,244,127,.35)]">
                  Set by plan
                </p>
                <p className="mt-2 text-sm font-bold uppercase tracking-[.2em] text-white/70">referral reward</p>
              </>
            )}

            <h2 id="investment-reward-title" className="mt-5 text-base font-semibold text-white">
              Share your investment card and invite your network
            </h2>
            <p className="mt-2 max-w-xs text-sm leading-6 text-[#A8C7B8]">
              Your {view.plan} investment is live. Share the card —
              {reward > 0
                ? ` when a friend joins with your link and funds a plan, the ${money(reward)} reward is credited to your wallet.`
                : ' when a friend joins with your link and funds an eligible plan, your referral reward is credited to your wallet.'}
            </p>
          </div>

          <div className="mt-5 grid grid-cols-3 gap-2 text-center">
            {[
              ['Plan', view.plan],
              ['Invested', view.principal],
              ['Rate', view.rate],
            ].map(([label, value]) => (
              <div key={label} className="rounded-xl border border-white/10 bg-white/[.045] px-2 py-2">
                <p className="text-[9px] font-bold uppercase tracking-[.12em] text-[#94A69D]">{label}</p>
                <p className="mt-1 truncate text-[11px] font-semibold text-[#F3F6F2]">{value}</p>
              </div>
            ))}
          </div>

          <div className="relative mt-4 max-h-56 overflow-hidden rounded-2xl border border-[#C7A566]/30 bg-[#062b24] p-1.5">
            <img referrerPolicy="no-referrer" src={previewSrc} alt={`Shareable Madallion investment card for ${view.holder}`} className="block w-full rounded-xl" />
            <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-[#06130F] to-transparent" />
            <a
              href={signedUrl ? withReferralCode(signedUrl, referralCode) : '/dashboard/investments'}
              target={signedUrl ? '_blank' : undefined}
              rel={signedUrl ? 'noopener noreferrer' : undefined}
              className="absolute bottom-2 left-1/2 -translate-x-1/2 rounded-full border border-[#C7A566]/40 bg-[#06130F]/90 px-3 py-1 text-[10px] font-semibold text-[#E7D3A1]"
            >
              {signedUrl ? 'Open public certificate' : 'View full certificate'}
            </a>
          </div>

          <button
            type="button"
            onClick={() => void shareCard()}
            disabled={busy}
            className="mt-5 flex w-full items-center justify-center gap-2 rounded-2xl bg-[#b9f47f] px-5 py-4 text-sm font-black uppercase tracking-[.14em] text-[#06130F] shadow-[0_18px_44px_rgba(185,244,127,.28)] transition active:translate-y-px disabled:cursor-wait disabled:opacity-60"
          >
            <Share2 size={17} aria-hidden="true" /> {busy ? 'Preparing…' : 'Share investment card'}
          </button>
          <SocialShareButtons url={withReferralCode(signedUrl || view.plansUrl, referralCode)} text={view.caption} className="mt-2" />
          <div className="mt-2 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => void downloadCard()}
              disabled={busy}
              className="flex items-center justify-center gap-2 rounded-2xl border border-white/15 bg-white/[.04] px-4 py-3 text-xs font-semibold text-white transition hover:bg-white/[.08] disabled:cursor-wait disabled:opacity-60"
            >
              <Download size={15} aria-hidden="true" /> Download
            </button>
            <button
              type="button"
              onClick={() => void copyPublicLink()}
              disabled={linkBusy}
              className="flex items-center justify-center gap-2 rounded-2xl border border-white/15 bg-white/[.04] px-4 py-3 text-xs font-semibold text-white transition hover:bg-white/[.08] disabled:cursor-wait disabled:opacity-60"
            >
              <Link2 size={15} aria-hidden="true" /> {linkBusy ? 'Creating…' : signedUrl ? 'Copy link' : 'Create link'}
            </button>
          </div>

          {message && <p role="status" className="mt-3 text-center text-xs text-[#E7D3A1]">{message}</p>}
          {linkMessage && <p role="status" className="mt-2 text-center text-xs text-[#b9f47f]">{linkMessage}</p>}

          <p className="mt-4 text-center text-[10px] leading-4 text-[#8eaea0]">
            Terms and conditions apply. Rewards are credited after your invitee funds a plan and are subject to the referral programme terms.
            <Link href="/affiliate" className="ml-1 font-semibold text-[#C7A566] underline underline-offset-2">
              View referral terms
            </Link>
          </p>

          <div className="mt-4 flex items-center justify-between gap-3 border-t border-white/10 pt-4">
            <Link href="/dashboard/investments" className="inline-flex items-center gap-1 text-xs font-semibold text-[#b9f47f]">
              My portfolio <ArrowRight size={13} aria-hidden="true" />
            </Link>
            <button type="button" onClick={onClose} className="text-xs font-semibold text-[#8eaea0] underline underline-offset-2">
              Share later
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

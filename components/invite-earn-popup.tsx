'use client'

import Link from 'next/link'
import useSWR from 'swr'
import { useEffect, useMemo, useState } from 'react'
import { ArrowRight, Check, Copy, Gift, Share2, Sparkles, Users, X } from 'lucide-react'
import { getXanoSession } from '@/lib/xano-auth'
import { getReferralMe } from '@/lib/member-routes'
import { getPlans, PLANS_KEY } from '@/lib/investment-api'
import { referralRewardRange, referralRewardRangeLabel, referralRewardTiers } from '@/lib/referral-rewards'
import { planMinimum } from '@/lib/plan-tiers'
import { pickReferralCode, referralSiteOrigin } from '@/lib/referral-invite'
import { antiThrottleSwrConfig } from '@/lib/swr'
import { SocialShareButtons } from '@/components/social-share-buttons'

const DISMISS_KEY = 'madallion_invite_prompt_dismissed_until'
const DISMISS_DAYS = 14
const OPEN_DELAY_MS = 8_000
const PLANS_DELAY_MS = 1_500
const money = (value: number) => `${Math.round(value).toLocaleString('en-US')} USDT`

export function InviteEarnPopup() {
  const [session, setSession] = useState<{ userId: string } | null>(null)
  const [open, setOpen] = useState(false)
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState('')
  const [plansReady, setPlansReady] = useState(false)

  useEffect(() => {
    const current = getXanoSession()
    if (!current?.authenticated) return
    setSession({ userId: String(current.user_id ?? '') })
    const onOpen = () => setOpen(true)
    window.addEventListener('madallion:open-invite-popup', onOpen)
    const until = Number(window.localStorage.getItem(DISMISS_KEY) ?? 0)
    if (until > Date.now()) return () => window.removeEventListener('madallion:open-invite-popup', onOpen)
    const timer = window.setTimeout(() => setOpen(true), OPEN_DELAY_MS)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('madallion:open-invite-popup', onOpen)
    }
  }, [])

  useEffect(() => {
    if (!open) return
    const timer = window.setTimeout(() => setPlansReady(true), PLANS_DELAY_MS)
    return () => window.clearTimeout(timer)
  }, [open])

  const { data: referral } = useSWR(
    open && session ? ['invite-earn-referral', session.userId] : null,
    getReferralMe,
    antiThrottleSwrConfig,
  )
  const { data: catalogue } = useSWR(open && plansReady ? PLANS_KEY : null, getPlans, antiThrottleSwrConfig)
  const tiers = useMemo(() => referralRewardTiers(catalogue?.plans), [catalogue])
  const range = useMemo(() => referralRewardRange(tiers), [tiers])
  const rewardLabel = range.max > 0 ? referralRewardRangeLabel(range) : ''
  const inviteCode = useMemo(
    () => session ? pickReferralCode(referral as Record<string, unknown> | null, session.userId) : '',
    [referral, session],
  )
  const inviteUrl = useMemo(
    () => inviteCode ? `${referralSiteOrigin()}/?ref=${encodeURIComponent(inviteCode)}` : '',
    [inviteCode],
  )
  const referralCount = Number(referral?.referrals ?? 0)
  const earned = Number(referral?.lifetime ?? referral?.credits ?? referral?.available ?? 0)
  const entryPlan = (catalogue?.plans ?? []).find((plan) => /trial|trail/i.test(String(plan.name ?? '')))
  const starterPlan = (catalogue?.plans ?? []).find((plan) => /starter/i.test(String(plan.name ?? '')))
  const entryName = entryPlan?.name ?? 'Trial'
  const starterName = starterPlan?.name ?? 'Starter'
  const starterMinimum = starterPlan ? planMinimum(starterPlan) : 50
  const commissionLabel = range.max > 0 ? rewardLabel : '2–150 USDT'
  const shareText = `I invest with Madallion Fund. ${rewardLabel ? `Earn ${rewardLabel} when you fund and invest.` : 'Referral rewards follow the plan you choose.'}`

  useEffect(() => {
    if (!open) return
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') dismiss() }
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', onKey)
    }
  }, [open])

  function dismiss() {
    window.localStorage.setItem(DISMISS_KEY, String(Date.now() + DISMISS_DAYS * 86_400_000))
    setOpen(false)
  }

  async function copyInvite() {
    if (!inviteUrl) {
      setError('Your invite link is still loading. Try again in a moment.')
      return
    }
    try {
      await navigator.clipboard.writeText(inviteUrl)
      setCopied(true)
      setError('')
      window.setTimeout(() => setCopied(false), 2200)
    } catch {
      setError('Copy is unavailable in this browser. Long-press the link to copy it.')
    }
  }

  async function shareInvite() {
    if (!inviteUrl) {
      setError('Your invite link is still loading. Try again in a moment.')
      return
    }
    const text = `${shareText} ${inviteUrl}`
    if (typeof navigator.share !== 'function') {
      await copyInvite()
      return
    }
    try {
      await navigator.share({ title: 'Madallion Fund invite', text, url: inviteUrl })
    } catch {}
  }

  if (!open) return null

  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center bg-black/80 p-3 backdrop-blur-xl sm:items-center sm:p-5" onClick={dismiss}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="invite-earn-title"
        onClick={(event) => event.stopPropagation()}
        className="relative max-h-[94svh] w-full max-w-lg overflow-y-auto rounded-t-[2rem] border border-[#C7A566]/45 bg-[#06130F] text-white shadow-[0_40px_120px_rgba(0,0,0,.75)] sm:rounded-[2rem]"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{ backgroundImage: 'radial-gradient(circle at 50% 0%, rgba(185,244,127,.22), transparent 52%), radial-gradient(circle at 92% 82%, rgba(199,165,102,.16), transparent 48%)' }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-[.05]"
          style={{ backgroundImage: 'linear-gradient(rgba(255,255,255,.8) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.8) 1px, transparent 1px)', backgroundSize: '34px 34px' }}
        />
        <div className="relative p-5 sm:p-7">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-2 text-sm font-semibold tracking-tight">
              <span className="inline-flex size-8 items-center justify-center rounded-full bg-[#b9f47f]/15 text-[#b9f47f]">
                <Gift size={16} aria-hidden="true" />
              </span>
              Madallion <span className="text-[#b9f47f]">fund</span>
            </span>
            <button
              type="button"
              onClick={dismiss}
              aria-label="Close invite popup"
              className="inline-flex size-9 items-center justify-center rounded-full border border-white/20 text-white/80 transition hover:bg-white/10"
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>

          <div className="mt-6 text-center">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#b9f47f]/40 bg-[#b9f47f]/10 px-3 py-1 text-[9px] font-black uppercase tracking-[.24em] text-[#b9f47f]">
              <Sparkles size={11} aria-hidden="true" /> Invite &amp; earn
            </span>
            <h2 id="invite-earn-title" className="mt-4 text-3xl font-semibold leading-tight tracking-tight text-white">
              Invite friends.<br /><span className="text-[#b9f47f]">Earn USDT together.</span>
            </h2>
            <p className="mx-auto mt-3 max-w-sm text-sm leading-6 text-[#A8C7B8]">
              {rewardLabel
                ? `Earn ${rewardLabel} when a friend joins with your link, funds their wallet, and activates an eligible plan.`
                : 'When a friend joins with your link and funds an eligible plan, the live plan catalogue sets your referral reward.'}
            </p>
          </div>

          <div className="mt-5 grid grid-cols-3 gap-2 text-center">
            {[
              ['1', 'Share', 'Send your link'],
              ['2', 'They invest', 'Fund a live plan'],
              ['3', 'You earn', rewardLabel || 'Plan reward'],
            ].map(([step, title, detail]) => (
              <div key={step} className="rounded-2xl border border-white/10 bg-white/[.045] px-2 py-3">
                <span className="mx-auto flex size-6 items-center justify-center rounded-full bg-[#b9f47f]/15 text-[11px] font-black text-[#b9f47f]">{step}</span>
                <p className="mt-2 text-[11px] font-semibold text-[#F3F6F2]">{title}</p>
                <p className="mt-1 text-[10px] leading-4 text-[#8eaea0]">{detail}</p>
              </div>
            ))}
          </div>

          <div className="mt-3 rounded-2xl border border-[#C7A566]/30 bg-[#C7A566]/[.07] px-3 py-2 text-left text-[10px] leading-4 text-[#E5D2A3]">
            <strong>Tier 1 ({entryName})</strong> has a 0 USDT bounty. It qualifies your invitee for the platform, but
            referral commissions ({commissionLabel}) start on <strong>{starterName} ({money(starterMinimum)}+)</strong>.
          </div>

          {(referralCount > 0 || earned > 0) && (
            <div className="mt-4 flex items-center justify-between gap-3 rounded-2xl border border-[#b9f47f]/25 bg-[#b9f47f]/[.07] px-4 py-3 text-left">
              <div className="flex items-center gap-2 text-[#b9f47f]">
                <Users size={15} aria-hidden="true" />
                <span className="text-[11px] font-semibold">{referralCount > 0 ? `${referralCount} referral${referralCount === 1 ? '' : 's'}` : 'Referral programme'}</span>
              </div>
              <span className="text-xs font-semibold text-[#F3F6F2]">{earned > 0 ? `${money(earned)} earned` : 'Invite more to earn'}</span>
            </div>
          )}

          <div className="mt-4 rounded-2xl border border-[#C7A566]/30 bg-white/[.04] p-3">
            <p className="text-[9px] font-bold uppercase tracking-[.18em] text-[#C7A566]">Your invite link</p>
            <p className="mt-2 break-all font-mono text-[11px] leading-5 text-[#F3F6F2]">
              {inviteUrl || (session ? 'Preparing your link…' : 'Sign in to get your link')}
            </p>
            {inviteCode && (
              <p className="mt-1 text-[10px] text-[#94A69D]">
                Code <span className="font-mono font-semibold text-[#F3F6F2]">{inviteCode}</span>
              </p>
            )}
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => void copyInvite()}
              disabled={!inviteUrl}
              className="flex items-center justify-center gap-2 rounded-2xl bg-[#b9f47f] px-4 py-3.5 text-xs font-black uppercase tracking-[.12em] text-[#06130F] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {copied ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
              {copied ? 'Copied' : 'Copy link'}
            </button>
            <button
              type="button"
              onClick={() => void shareInvite()}
              disabled={!inviteUrl}
              className="flex items-center justify-center gap-2 rounded-2xl border border-white/15 bg-white/[.05] px-4 py-3.5 text-xs font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Share2 size={15} aria-hidden="true" /> Share invite
            </button>
          </div>

          <SocialShareButtons url={inviteUrl} text={shareText} className="mt-2" />
          {error && <p role="alert" className="mt-3 text-center text-[11px] text-rose-300">{error}</p>}

          <div className="mt-4 flex items-center justify-between gap-3 border-t border-white/10 pt-4">
            <Link href="/affiliate" onClick={dismiss} className="inline-flex items-center gap-1 text-xs font-semibold text-[#b9f47f]">
              Open referral hub <ArrowRight size={13} aria-hidden="true" />
            </Link>
            <button type="button" onClick={dismiss} className="text-xs font-semibold text-[#8eaea0] underline underline-offset-2">
              Maybe later
            </button>
          </div>
          <p className="mt-3 text-center text-[9px] leading-4 text-[#6f8c7f]">
            Rewards follow the live plan catalogue. A signup alone does not qualify; your friend must fund a plan.
          </p>
        </div>
      </div>
    </div>
  )
}

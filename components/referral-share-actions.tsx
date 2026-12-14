'use client'

import useSWR from 'swr'
import { antiThrottleSwrConfig } from '@/lib/swr'
import { getPlans, PLANS_KEY } from '@/lib/investment-api'
import { referralRewardRange, referralRewardRangeLabel, referralRewardTiers } from '@/lib/referral-rewards'

import { useState } from 'react'
import { Check, Copy, Mail, MessageCircle, Send, Share2 } from 'lucide-react'
import { XLogo } from '@/components/social-share-buttons'

function shareText(inviteUrl: string, code: string | undefined, rewardLabel: string | null): string {
  const codeLine = code ? ` Use invite code ${code}.` : ''
  const rewardLine = rewardLabel
    ? `Earn ${rewardLabel} when you fund and invest.`
    : 'Referral rewards are set by the plan your invitee funds.'
  return `I invest with Madallion Fund. Compare transparent USDT plans with live minimums. ${rewardLine}${codeLine} ${inviteUrl}`
}

export function ReferralShareActions({ inviteUrl, code }: { inviteUrl: string; code?: string }) {
  const [copied, setCopied] = useState(false)
  const { data: catalogue } = useSWR(PLANS_KEY, getPlans, antiThrottleSwrConfig)
  const range = referralRewardRange(referralRewardTiers(catalogue?.plans))
  const rewardLabel = range.max > 0 ? referralRewardRangeLabel(range) : null
  const text = shareText(inviteUrl, code, rewardLabel)
  const encodedText = encodeURIComponent(text)
  const encodedUrl = encodeURIComponent(inviteUrl)

  async function copy() {
    if (!inviteUrl) return
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {}
  }

  async function nativeShare() {
    if (!inviteUrl) return
    if (typeof navigator.share !== 'function') {
      await copy()
      return
    }
    try {
      await navigator.share({ title: 'Madallion Fund', text, url: inviteUrl })
    } catch {}
  }

  if (!inviteUrl) return null

  return (
    <section className="mt-3 rounded-2xl border border-white/10 bg-white/[.045] p-4" aria-label="Share your invite">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[.16em] text-[#C7A566]">Share the opportunity</p>
          <p className="mt-1 text-xs text-[#A8C7B8]">Send your link or code. {rewardLabel ? `Earn ${rewardLabel} when they fund their wallet and make an investment.` : 'Rewards follow the plan your invitee funds.'}</p>
        </div>
        <Share2 size={16} className="shrink-0 text-[#C7A566]" aria-hidden="true" />
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-5">
        <button
          type="button"
          onClick={() => void nativeShare()}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#C7A566] px-2.5 py-2 text-[11px] font-semibold text-[#171208]"
        >
          <Share2 size={12} aria-hidden="true" /> Share
        </button>
        <a
          href={`https://wa.me/?text=${encodedText}`}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/[.06] px-2.5 py-2 text-[11px] font-semibold text-[#F3F6F2]"
        >
          <MessageCircle size={12} aria-hidden="true" /> WhatsApp
        </a>
        <a
          href={`https://t.me/share/url?url=${encodedUrl}&text=${encodeURIComponent(text)}`}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/[.06] px-2.5 py-2 text-[11px] font-semibold text-[#F3F6F2]"
        >
          <Send size={12} aria-hidden="true" /> Telegram
        </a>
        <a
          href={`https://twitter.com/intent/tweet?text=${encodedText}`}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/[.06] px-2.5 py-2 text-[11px] font-semibold text-[#F3F6F2]"
        >
          <XLogo size={12} /> X
        </a>
        <a
          href={`mailto:?subject=${encodeURIComponent('Madallion Fund invite')}&body=${encodedText}`}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/[.06] px-2.5 py-2 text-[11px] font-semibold text-[#F3F6F2]"
        >
          <Mail size={12} aria-hidden="true" /> Email
        </a>
      </div>

      <button
        type="button"
        onClick={() => void copy()}
        className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/[.06] px-3 py-2 text-[11px] font-semibold text-[#F3F6F2]"
      >
        {copied ? <Check size={12} aria-hidden="true" /> : <Copy size={12} aria-hidden="true" />}
        {copied ? 'Invite message copied' : 'Copy invite message'}
      </button>
    </section>
  )
}

'use client'

import Link from 'next/link'
import useSWR from 'swr'
import { useEffect, useMemo, useState } from 'react'
import { ArrowLeft, Check, Copy, TrendingUp, Users } from 'lucide-react'
import { getXanoSession, xanoMe } from '@/lib/xano-auth'
import { getReferralCredits, getReferralMe } from '@/lib/member-routes'
import { getReferralLeaderboard, getPlans, PLANS_KEY } from '@/lib/investment-api'
import {
  REFERRAL_CLAWBACK_DAYS,
  REFERRAL_POLICY_RULES,
  referralRewardRange,
  referralRewardRangeLabel,
  referralRewardTiers,
} from '@/lib/referral-rewards'
import { useFeeSchedule } from '@/lib/use-fee-schedule'
import { MemberTabBar } from '@/components/member-tab-bar'
import { ActivityTicker } from '@/components/activity-ticker'
import { ReferralCreditsHistory, ReferralPaymentCard } from '@/components/referral-program-panels'
import { ReferralDownlinePanel } from '@/components/referral-downline-panel'
import { ReferralShareActions } from '@/components/referral-share-actions'

const money = (value: unknown) => `${(Number.isFinite(Number(value)) ? Number(value) : 0).toLocaleString('en-US')} USDT`

function pickReferralCode(profile: Record<string, unknown> | null, userId: string): string {
  if (profile) {
    const candidates = [
      profile.referral_code,
      profile.referralCode,
      profile.invite_code,
      profile.inviteCode,
      profile.ref_code,
      profile.refCode,
      profile.code,
      (profile.user as any)?.referral_code,
      (profile.user as any)?.referralCode,
      (profile.data as any)?.referral_code,
      (profile.data as any)?.referralCode,
    ]
    for (const c of candidates) {
      if (c == null) continue
      const value = String(c).trim()
      if (value && /^[A-Za-z0-9_-]{1,64}$/.test(value)) return value
    }
  }
  // Stable fallback: authenticated member id (accepted by signup as referral_code)
  if (userId && /^[A-Za-z0-9_-]{1,64}$/.test(userId)) return userId
  return ''
}

function referralSiteOrigin(): string {
  if (typeof window === 'undefined') return 'https://madallion-fund.vercel.app'
  const hostname = window.location.hostname.toLowerCase()
  const isLocalhost = hostname === 'localhost' || hostname === '127.0.0.1' || hostname.endsWith('.localhost')
  const isPreview = hostname.endsWith('.v0.build') ||
    (hostname.endsWith('.vercel.app') && hostname !== 'madallion-fund.vercel.app')
  return isLocalhost || isPreview ? 'https://madallion-fund.vercel.app' : window.location.origin
}

export default function AffiliatePage() {
  const { schedule } = useFeeSchedule()
  const [hasSession, setHasSession] = useState<boolean | null>(null)
  const [userId, setUserId] = useState('')
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    const session = getXanoSession()
    setHasSession(Boolean(session?.authenticated))
    setUserId(session?.user_id ? String(session.user_id) : '')
  }, [])

  const { data: referralInfo, isLoading: referralInfoLoading } = useSWR(
    hasSession ? ['referral-info', userId] : null,
    async () => {
      const [memberResult, profileResult] = await Promise.allSettled([getReferralMe(), xanoMe()])
      return {
        member: memberResult.status === 'fulfilled' ? memberResult.value : null,
        profile: profileResult.status === 'fulfilled' ? (profileResult.value as Record<string, unknown>) : null,
      }
    },
  )
  const { data: credits, isLoading: creditsLoading } = useSWR(
    hasSession ? 'referral-credits' : null,
    getReferralCredits,
  )
  const { data, isLoading } = useSWR(hasSession ? 'referral-leaderboard' : null, getReferralLeaderboard)
  const { data: catalogue } = useSWR(PLANS_KEY, getPlans)
  const rewardTiers = useMemo(() => referralRewardTiers(catalogue?.plans), [catalogue])
  const rewardRange = useMemo(() => referralRewardRange(rewardTiers), [rewardTiers])

  const inviteCode = useMemo(() => {
    if (!hasSession) return ''
    const memberCode = referralInfo?.member?.referral_code?.trim()
    const validMemberCode = memberCode && /^[A-Za-z0-9_-]{1,64}$/.test(memberCode) ? memberCode : ''
    return validMemberCode || pickReferralCode(referralInfo?.profile ?? null, userId)
  }, [hasSession, referralInfo, userId])

  const inviteUrl = useMemo(
    () => (inviteCode ? `${referralSiteOrigin()}/?ref=${encodeURIComponent(inviteCode)}` : ''),
    [inviteCode],
  )

  const myStats = useMemo(() => {
    const rows = data?.rows ?? []
    if (!userId || !rows.length) {
      return { available: false, earned: null as number | null, referrals: null as number | null, rank: null as number | null }
    }
    const mine = rows.find((row) => {
      const id = String(row.user_id ?? row.member_id ?? row.id ?? '')
      return id && id === userId
    })
    if (!mine) return { available: false, earned: null, referrals: null, rank: null }
    return {
      available: true,
      earned: Number(mine.referral_earned ?? mine.commission_earned ?? mine.total_earned ?? 0),
      referrals: Number(mine.referrals ?? mine.referral_count ?? mine.total_referrals ?? 0),
      rank: Number(mine.rank ?? 0) || null,
    }
  }, [data, userId])

  async function copyInvite() {
    if (!inviteUrl) return
    try {
      await navigator.clipboard.writeText(inviteUrl)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      /* ignore */
    }
  }

  const inviteDisplay =
    !hasSession
      ? 'Sign in to check referral access'
      : referralInfoLoading
        ? 'Preparing your invite link…'
        : inviteUrl || 'Unable to issue invite link — check that your account is signed in'

  return (
    <main className={`cinematic-page film-grain min-h-screen bg-[#06130F] text-[#eaf2ed] ${hasSession ? 'member-tab-page' : ''}`}>
      {hasSession && <ActivityTicker variant="memberHeader" />}

      <div className="bg-gradient-to-b from-[#0b4537] via-[#0d3d32] to-[#123f34] px-5 pb-8 pt-6 text-white sm:px-8">
        <div className="mx-auto max-w-lg">
          <div className="flex items-center justify-between gap-3">
            <Link
              href={hasSession ? '/dashboard' : '/'}
              className="inline-flex size-10 items-center justify-center rounded-full bg-white/10 text-white"
              aria-label="Back"
            >
              <ArrowLeft size={18} />
            </Link>
            <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-[#C7A566]">Referrals</p>
            <span className="rounded-full bg-white/10 px-3 py-1.5 text-xs font-medium text-[#dcebe4]">
              {myStats.available ? money(myStats.earned) : credits ? money(credits.lifetime) : '—'}
            </span>
          </div>
          <h1 className="mt-6 text-3xl font-semibold tracking-tight">Invite & earn</h1>
          <p className="mt-2 max-w-sm text-sm leading-6 text-[#a8c7b8]">
            {rewardRange.max > 0
              ? `Earn ${referralRewardRangeLabel(rewardRange)} when someone you invite activates an investment. The plan they choose sets your reward, and it lands in your wallet ready to withdraw.`
              : 'Referral rewards follow the plan your invitee activates. The live plan catalogue shows the exact amount for each tier.'}
          </p>
        </div>
      </div>

      <div className="mx-auto max-w-lg px-5 sm:px-8">
        <section className="-mt-5 rounded-3xl border border-white/10 soft-3d p-5">
          <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#C7A566]">Your invite link</p>
          <p className="mt-3 break-all rounded-2xl bg-white/[.045] px-4 py-3 font-mono text-xs leading-5 text-[#F3F6F2]">
            {inviteDisplay}
          </p>
          {hasSession && inviteCode && (
            <p className="mt-2 text-[11px] text-[#94A69D]">
              Invite code <span className="font-mono font-semibold text-[#F3F6F2]">{inviteCode}</span>
            </p>
          )}
          {hasSession ? (
            <button
              type="button"
              disabled={!inviteUrl}
              onClick={() => void copyInvite()}
              className="soft-3d-button mt-4 flex w-full items-center justify-center gap-2 rounded-2xl py-3.5 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50"
            >
              {copied ? <Check size={16} /> : <Copy size={16} />}
              {copied ? 'Copied' : 'Copy invite link'}
            </button>
          ) : (
            <Link
              href="/login?next=%2Faffiliate"
              className="soft-3d-gold mt-4 flex w-full items-center justify-center rounded-2xl py-3.5 text-sm font-semibold text-[#171208]"
            >
              Sign in to get your link
            </Link>
          )}
        </section>

        <section className="mt-4 rounded-3xl border border-white/10 soft-3d p-5" aria-labelledby="referral-terms-title">
          <p className="text-[10px] font-bold uppercase tracking-[.18em] text-[#C7A566]">Referral payments</p>
          <h2 id="referral-terms-title" className="mt-1 text-lg font-semibold text-[#F3F6F2]">How referral payments work</h2>
          <ol className="mt-4 space-y-3">
            {[
              'Someone opens an account using your invite link or code.',
              'They activate an investment after funding their wallet.',
              rewardRange.max > 0
                ? `Their plan sets your reward, ${referralRewardRangeLabel(rewardRange)} per qualified referral. The live plan catalogue shows the exact amount for each tier.`
                : 'Their plan sets your reward. The live plan catalogue shows the exact amount for each tier.',
              `The ledger credits the referral payment to your wallet. Rewards pay once per referred user per tier, with a ${REFERRAL_CLAWBACK_DAYS}-day clawback if the position exits early.`,
              schedule
                ? `Withdraw it with your balance. First withdrawal opens at ${money(schedule.first_withdrawal.minimumAmount)}; later on-demand withdrawals at ${money(schedule.on_demand_withdrawal.minimumAmount)}.`
                : 'Withdraw it with your balance once the ledger returns the live fee policy.',
            ].map((step, index) => (
              <li key={step} className="flex gap-3">
                <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-white/10 text-[11px] font-bold text-[#F3F6F2]">
                  {index + 1}
                </span>
                <p className="pt-0.5 text-xs leading-5 text-[#A8C7B8]">{step}</p>
              </li>
            ))}
          </ol>

          <div className="mt-4 rounded-2xl border border-white/10 bg-white/[.025] px-4 py-2">
            <dl className="divide-y divide-white/10">
              {rewardTiers.map(({ plan, amount }) => (
                <div key={plan} className="flex items-center justify-between gap-3 py-2.5 text-xs">
                  <dt className="text-[#A8C7B8]">{plan}</dt>
                  <dd className="font-semibold text-[#F3F6F2]">
                    {amount > 0 ? money(amount) : 'No referral reward'}
                  </dd>
                </div>
              ))}
            </dl>
          </div>

          <p className="mt-4 rounded-xl bg-white/[.045] px-3 py-2 text-[11px] leading-5 text-[#A8C7B8]">
            A signup alone does not earn a referral payment. The invitee must fund their wallet and make an investment,
            and each qualified referral pays the amount set for the plan they funded.
          </p>
        </section>

        {hasSession && <ReferralShareActions inviteUrl={inviteUrl} code={inviteCode} />}

        <div className="mt-4 grid grid-cols-2 gap-3">
          <div className="rounded-2xl border border-white/10 soft-3d-dark p-4 text-white">
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#8fbfa8]">Referral earnings</p>
            <p className="mt-2 text-xl font-semibold">{myStats.available ? money(myStats.earned) : credits ? money(credits.lifetime) : '—'}</p>
          </div>
          <div className="rounded-2xl border border-white/10 soft-3d p-4">
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#C7A566]">Referrals</p>
            <p className="mt-2 text-xl font-semibold text-[#F3F6F2]">{myStats.available ? myStats.referrals : credits?.referrals != null ? credits.referrals : '—'}</p>
          </div>
          <div className="rounded-2xl border border-white/10 soft-3d p-4">
            <div className="flex items-center gap-2 text-[#C7A566]">
              <Users size={14} />
              <p className="text-[10px] font-semibold uppercase tracking-[0.16em]">Active</p>
            </div>
            <p className="mt-2 text-xl font-semibold text-[#F3F6F2]">{myStats.available ? myStats.referrals : credits?.referrals != null ? credits.referrals : '—'}</p>
          </div>
          <div className="rounded-2xl border border-white/10 soft-3d p-4">
            <div className="flex items-center gap-2 text-[#C7A566]">
              <TrendingUp size={14} />
              <p className="text-[10px] font-semibold uppercase tracking-[0.16em]">Rank</p>
            </div>
            <p className="mt-2 text-xl font-semibold text-[#F3F6F2]">{myStats.rank ?? '—'}</p>
          </div>
        </div>

        <section className="mt-4 rounded-3xl border border-white/10 soft-3d p-5" aria-labelledby="referral-credit-title">
          <p className="text-[10px] font-bold uppercase tracking-[.18em] text-[#C7A566]">Referral ledger</p>
          <h2 id="referral-credit-title" className="mt-1 text-lg font-semibold text-[#F3F6F2]">Referral wallet</h2>
          <div className="mt-4 grid grid-cols-2 gap-3">
            {[
              ['Available to withdraw', credits?.available],
              ['Pending hold', credits?.pending_hold],
              ['Lifetime credited', credits?.lifetime],
              ['Per-member cap', credits?.cap],
            ].map(([label, amount]) => (
              <div key={label} className="rounded-2xl border border-white/10 soft-3d-soft p-3">
                <p className="text-[10px] font-semibold uppercase tracking-[.12em] text-[#94A69D]">{label}</p>
                <p className="mt-2 text-sm font-semibold text-[#A8C7B8]">
                  {!hasSession ? 'Sign in' : creditsLoading ? 'Loading…' : credits ? money(amount) : 'Unavailable'}
                </p>
              </div>
            ))}
          </div>
          <p role="status" className="mt-4 text-xs leading-5 text-[#94A69D]">
            {!hasSession
              ? 'Sign in to view your referral credit balance.'
              : creditsLoading
                ? 'Loading your latest ledger credits.'
                : credits
                  ? credits.lifetime > 0 || credits.available > 0 || credits.pending_hold > 0
                    ? 'Referral payments are credited to your wallet and update as qualified invites are recorded.'
                    : 'No referral payment yet. Your first payment appears after an invited member funds their wallet and makes an investment.'
                  : 'Referral payment details are temporarily unavailable. Your invite link remains ready to share.'}
          </p>
        </section>

        {hasSession && (
          <>
            <ReferralDownlinePanel />
            <ReferralPaymentCard
              available={Number(credits?.available ?? 0)}
              rewardRange={rewardRange}
              qualified={
                credits && credits.qualified != null && Number.isFinite(Number(credits.qualified))
                  ? Number(credits.qualified)
                  : (credits?.referrals ?? myStats.referrals ?? null)
              }
            />
            <ReferralCreditsHistory />
          </>
        )}

        <section className="mt-6 rounded-3xl border border-white/10 soft-3d p-5">
          <h2 className="text-lg font-semibold text-[#F3F6F2]">Referral payment terms</h2>
          <ul className="mt-4 space-y-3 text-xs leading-5 text-[#A8C7B8]">
            {[
              ...(rewardRange.max > 0
                ? [`Up to ${money(rewardRange.max)} per qualified referral, set by the plan your invitee activates.`]
                : ['Reward amount is set by the plan your invitee activates and is shown in the live plan catalogue.']),
              ...REFERRAL_POLICY_RULES,
              schedule
                ? `First withdrawal opens at ${money(schedule.first_withdrawal.minimumAmount)}; later on-demand withdrawals open at ${money(schedule.on_demand_withdrawal.minimumAmount)}.`
                : 'Withdrawal minimums follow the live fee policy and appear before you confirm.',
            ].map((item) => (
              <li key={item} className="flex gap-2.5">
                <Check size={14} className="mt-0.5 shrink-0 text-[#C7A566]" aria-hidden="true" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </section>

        <section id="leaderboard" className="mt-6 mb-10 scroll-mt-24 rounded-3xl border border-white/10 soft-3d p-5 sm:p-6">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#C7A566]">Community</p>
              <h2 className="mt-1 text-lg font-semibold text-[#F3F6F2]">Referral leaderboard</h2>
            </div>
            {data?.available && (
              <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800">Live</span>
            )}
          </div>
          <div className="mt-4" aria-live="polite">
            {hasSession === null || isLoading ? (
              <p className="py-8 text-center text-sm text-[#A8C7B8]">Loading leaderboard…</p>
            ) : !hasSession ? (
              <div className="rounded-2xl bg-white/[.045] px-5 py-8 text-center">
                <p className="text-sm text-[#A8C7B8]">Sign in to view rankings.</p>
                <Link
                  href="/login?next=%2Faffiliate%23leaderboard"
                  className="soft-3d-gold mt-4 inline-flex rounded-xl px-4 py-2.5 text-sm font-semibold text-[#171208]"
                >
                  Log in
                </Link>
              </div>
            ) : data?.available && data.rows.length > 0 ? (
              <ol className="divide-y divide-white/10">
                {data.rows.map((row, index) => {
                  const rank = Number(row.rank ?? index + 1)
                  const alias = row.display_name ?? row.displayName ?? row.alias ?? row.public_name
                  const displayName =
                    typeof alias === 'string' && alias.trim() ? alias.trim() : `Member ${rank}`
                  const referrals = Number(row.referrals ?? row.referral_count ?? row.total_referrals ?? 0)
                  const earned = row.referral_earned ?? row.commission_earned ?? row.total_earned ?? 0
                  return (
                    <li key={`${rank}-${index}`} className="flex items-center gap-4 py-4">
                      <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-white/10 text-sm font-bold text-[#F3F6F2]">
                        {rank}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold text-[#F3F6F2]">{displayName}</p>
                        <p className="mt-1 text-xs text-[#94A69D]">
                          {Number.isFinite(referrals) ? referrals : 0} qualified referrals
                        </p>
                      </div>
                      <p className="whitespace-nowrap text-sm font-semibold text-[#F3F6F2]">{money(earned)}</p>
                    </li>
                  )
                })}
              </ol>
            ) : data?.available ? (
              <p className="rounded-2xl bg-white/[.045] px-5 py-8 text-center text-sm text-[#A8C7B8]">
                No qualified referrals ranked yet.
              </p>
            ) : (
              <p role="status" className="rounded-2xl bg-white/[.045] px-5 py-8 text-center text-sm text-[#A8C7B8]">
                Leaderboard temporarily unavailable.
              </p>
            )}
          </div>
        </section>
      </div>
      {hasSession && <MemberTabBar />}
    </main>
  )
}

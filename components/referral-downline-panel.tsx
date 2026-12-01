'use client'

import Link from 'next/link'
import useSWR from 'swr'
import { CheckCircle2, Clock3, Users, Wallet } from 'lucide-react'
import { getReferralDownline, type ReferralDownlineRow } from '@/lib/referral-downline'
import { referralRewardTiers, REFERRAL_QUALIFICATION_RULES } from '@/lib/referral-rewards'
import { getPlans, PLANS_KEY } from '@/lib/investment-api'
import { antiThrottleSwrConfig } from '@/lib/swr'

const money = (value: number) => new Intl.NumberFormat('en-NG', { style: 'currency', currency: 'NGN', maximumFractionDigits: 0 }).format(Number.isFinite(value) ? value : 0)

const statusCopy: Record<ReferralDownlineRow['status'], string> = {
  qualified: 'Qualified',
  pending: 'Pending',
  joined: 'Joined',
  unknown: 'Referral',
}

function joinedDate(value: number | string | undefined) {
  if (value == null || value === '') return null
  const numeric = Number(value)
  const date = Number.isFinite(numeric) ? new Date(numeric < 1e12 ? numeric * 1000 : numeric) : new Date(String(value))
  return Number.isNaN(date.getTime()) ? null : date.toLocaleDateString('en-NG', { dateStyle: 'medium' })
}

export function ReferralDownlinePanel() {
  const { data, error, isLoading } = useSWR('referral-downline', getReferralDownline, antiThrottleSwrConfig)
  const { data: catalogue } = useSWR(PLANS_KEY, getPlans)
  const tiers = referralRewardTiers(catalogue?.plans)
  const rows = data?.rows ?? []
  const count = data?.count ?? rows.length

  return (
    <section id="downline" className="mt-4 scroll-mt-24 rounded-3xl border border-white/10 soft-3d p-5" aria-labelledby="referral-downline-title">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[.18em] text-[#C7A566]">Your network</p>
          <h2 id="referral-downline-title" className="mt-1 text-lg font-semibold text-[#F3F6F2]">Referral downline</h2>
        </div>
        <span className="shrink-0 rounded-full border border-[#C7A566]/30 bg-[#C7A566]/10 px-3 py-1 text-xs font-semibold text-[#E7D3A1]">
          {isLoading ? '…' : count} {count === 1 ? 'referral' : 'referrals'}
        </span>
      </div>

      <p className="mt-2 text-xs leading-5 text-[#A8C7B8]">
        Rewards depend on the plan the referred member funds. Registration alone does not qualify; the member must complete an investment.
      </p>

      <div className="mt-5">
        <h3 className="text-sm font-semibold text-[#F3F6F2]">Referral reward by plan (naira)</h3>
        {tiers.length === 0 ? (
          <p className="mt-2 rounded-2xl border border-white/10 bg-white/[.025] px-4 py-3 text-xs leading-5 text-[#A8C7B8]">
            No plan currently publishes a referral reward. The ledger still credits each qualified referral at the amount set on the plan.
          </p>
        ) : (
        <dl className="mt-2 divide-y divide-white/10 rounded-2xl border border-white/10 bg-white/[.025] px-4">
          {tiers.map(({ plan, amount }) => (
            <div key={plan} className="flex items-center justify-between gap-3 py-2.5 text-xs">
              <dt className="text-[#A8C7B8]">{plan}</dt>
              <dd className="font-semibold text-[#F3F6F2]">
                {amount > 0 ? `${amount.toLocaleString('en-NG')} naira` : 'No reward'}
              </dd>
            </div>
          ))}
        </dl>
        )}
        <ul className="mt-3 space-y-2 text-[11px] leading-5 text-[#A8C7B8]">
          {REFERRAL_QUALIFICATION_RULES.map((rule) => (
            <li key={rule} className="flex gap-2"><span className="text-[#C7A566]">•</span><span>{rule}</span></li>
          ))}
        </ul>
      </div>

      {rows.some((row) => row.key.startsWith('local-')) && (
        <p className="mt-3 text-[11px] leading-5 text-[#94A69D]">Local invite records are for display only and do not create wallet credits.</p>
      )}

      <div className="mt-4" aria-live="polite">
        {isLoading ? (
          <p className="rounded-2xl bg-white/[.045] px-4 py-6 text-center text-xs text-[#94A69D]">Loading your downline…</p>
        ) : error ? (
          <p role="alert" className="rounded-2xl bg-white/[.045] px-4 py-6 text-center text-xs text-rose-300">Your downline is temporarily unavailable. Try again shortly.</p>
        ) : rows.length ? (
          <ul className="divide-y divide-white/10 rounded-2xl border border-white/10 bg-white/[.025] px-4">
            {rows.map((row) => {
              const joined = joinedDate(row.joined_at)
              const qualified = row.status === 'qualified'
              return (
                <li key={row.key} className="flex items-center justify-between gap-3 py-3.5">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-white/10 text-xs font-bold text-[#E7D3A1]">{row.name.slice(0, 1).toUpperCase()}</span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-[#F3F6F2]">{row.name}</p>
                      <p className="mt-0.5 text-[11px] text-[#94A69D]">{joined ? `Joined ${joined}` : 'Join date unavailable'}{row.earned != null ? ` · Earned ${money(row.earned)}` : ''}</p>
                    </div>
                  </div>
                  <span className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-semibold ${qualified ? 'bg-[#C7A566]/15 text-[#E7D3A1]' : 'bg-white/[.06] text-[#A8C7B8]'}`}>
                    {statusCopy[row.status]}
                  </span>
                </li>
              )
            })}
          </ul>
        ) : data?.available ? (
          <div className="rounded-2xl border border-dashed border-white/10 px-4 py-6 text-center">
            <Users className="mx-auto text-[#63897b]" size={22} aria-hidden="true" />
            <p className="mt-2 text-sm font-medium text-[#F3F6F2]">{count > 0 ? `${count} ${count === 1 ? 'person has' : 'people have'} joined` : 'No referrals yet'}</p>
            <p className="mt-1 text-xs leading-5 text-[#94A69D]">{count > 0 ? 'Member-level details are not returned by the referral connection.' : 'Share your invite link above.'}</p>
          </div>
        ) : (
          <div className="rounded-2xl bg-white/[.045] px-4 py-6 text-center">
            <Clock3 className="mx-auto text-[#63897b]" size={22} aria-hidden="true" />
            <p className="mt-2 text-sm font-medium text-[#F3F6F2]">Downline details are not available right now</p>
            <p className="mt-1 text-xs leading-5 text-[#94A69D]">Wallet referral credits are controlled by the backend ledger.</p>
          </div>
        )}
      </div>

      <div className="mt-4 flex flex-col gap-2 rounded-2xl bg-white/[.045] px-3 py-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="flex items-center gap-2 text-[11px] leading-5 text-[#A8C7B8]"><CheckCircle2 size={14} className="shrink-0 text-[#C7A566]" aria-hidden="true" />Referral payments are posted to your platform wallet by the ledger.</p>
        <Link href="/dashboard/wallet" className="inline-flex shrink-0 items-center gap-1.5 text-[11px] font-semibold text-[#E7D3A1]"><Wallet size={13} aria-hidden="true" />Open wallet</Link>
      </div>
    </section>
  )
}

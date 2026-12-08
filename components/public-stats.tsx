'use client'

import useSWR from 'swr'
import { Coins, LineChart, Lock, Users } from 'lucide-react'
import { getPublicStats, PUBLIC_STATS_KEY, type PublicStats } from '@/lib/public-stats'
import { antiThrottleSwrConfig } from '@/lib/swr'

type Variant = 'landing' | 'proof'

const usdt = (value: number | null): string =>
  value == null ? '—' : `${Math.round(value).toLocaleString('en-US')} USDT`

const count = (value: number | null): string =>
  value == null ? '—' : Math.round(value).toLocaleString('en-US')

function useItems(stats: PublicStats | undefined) {
  return [
    { icon: Lock, label: 'Total value locked', value: usdt(stats?.tvl ?? null), hint: 'Principal + accrued yield' },
    { icon: Coins, label: 'Active principal', value: usdt(stats?.activePrincipal ?? null), hint: 'Invested in live plans' },
    { icon: LineChart, label: 'Accrued yield', value: usdt(stats?.accruedYield ?? null), hint: 'Earned, not yet paid' },
    { icon: Users, label: 'Active investors', value: count(stats?.activeInvestors ?? null), hint: 'Funding accounts' },
  ]
}

function UpdatedAt({ stats, light }: { stats: PublicStats | undefined; light: boolean }) {
  const live = stats?.source === 'live' || stats?.source === 'partial'
  const seeded = stats?.source === 'seeded'
  const tone = light ? 'text-[#60716b]' : 'text-[#72857C]'
  const badge = live
    ? light
      ? 'border-emerald-300/40 bg-emerald-50 text-emerald-700'
      : 'border-[#B9F47F]/25 bg-[#B9F47F]/10 text-[#D9FFB2]'
    : seeded
      ? light
        ? 'border-amber-300/50 bg-amber-50 text-amber-700'
        : 'border-[#C7A566]/30 bg-[#C7A566]/10 text-[#E7D3A1]'
      : light
        ? 'border-slate-200 bg-slate-50 text-slate-500'
        : 'border-white/10 bg-white/5 text-[#91A39B]'
  const dot = live
    ? 'animate-pulse bg-[#B9F47F]'
    : seeded
      ? 'bg-[#C7A566]'
      : light
        ? 'bg-slate-400'
        : 'bg-[#91A39B]'
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[9px] font-bold uppercase tracking-[.14em] ${badge}`}>
        <span className={`size-1.5 rounded-full ${dot}`} aria-hidden="true" />
        {live ? 'Live platform totals' : seeded ? 'Launch baseline' : 'Totals syncing'}
      </span>
      <p className={`text-[10px] ${tone}`}>
        {live
          ? 'Ledger-reported figures'
          : seeded
            ? 'Seed totals until live ledger reporting is enabled'
            : 'Figures appear once platform reporting is enabled'}
      </p>
    </div>
  )
}

export function PublicStats({ variant = 'landing' }: { variant?: Variant }) {
  const { data } = useSWR<PublicStats>(PUBLIC_STATS_KEY, getPublicStats, {
    ...antiThrottleSwrConfig,
    refreshInterval: 120_000,
  })
  const items = useItems(data)
  const loading = !data

  if (variant === 'proof') {
    return (
      <section className="mt-10 rounded-[2rem] border border-[#dfe8e2] bg-white p-5 shadow-sm sm:p-6" aria-label="Platform totals">
        <p className="text-xs font-bold uppercase tracking-[.18em] text-[#65a85c]">Assets under management</p>
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {items.map(({ icon: Icon, label, value, hint }) => (
            <div key={label} className="rounded-2xl border border-[#dfe8e2] bg-[#f7faf8] p-4">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl border border-[#0b4537]/15 bg-[#0b4537]/5 text-[#0b4537]">
                <Icon size={15} aria-hidden="true" />
              </span>
              <p className="mt-3 text-[10px] font-bold uppercase tracking-[.14em] text-[#60716b]">{label}</p>
              <p className={`mt-1 text-xl font-semibold text-[#0b4537] ${loading ? 'animate-pulse' : ''}`}>{loading ? '…' : value}</p>
              <p className="mt-1 text-[10px] text-[#60716b]">{hint}</p>
            </div>
          ))}
        </div>
        <div className="mt-4">
          <UpdatedAt stats={data} light />
        </div>
      </section>
    )
  }

  return (
    <div className="soft-3d-dark relative overflow-hidden rounded-[2rem] border border-[#C7A566]/20 bg-[#081421]/90 p-5 sm:p-6">
      <div className="absolute -right-20 -top-24 size-56 rounded-full bg-[#C7A566]/10 blur-3xl" aria-hidden="true" />
      <div className="relative">
        <div className="grid gap-5 lg:grid-cols-[1.15fr_2fr] lg:items-center">
          <div>
            <p className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[.2em] text-[#C7A566]">
              <Lock size={13} aria-hidden="true" />
              Total value locked
            </p>
            <p className="cinematic-display mt-3 text-4xl font-semibold leading-none tracking-[-.05em] text-[#F3F6F2] sm:text-5xl">
              {loading ? '—' : usdt(data?.tvl ?? null)}
            </p>
            <p className="mt-3 max-w-sm text-xs leading-5 text-[#91A39B]">
              {data?.source === 'seeded'
                ? 'Launch baseline for assets under management. Live ledger totals replace this baseline automatically.'
                : 'Assets under management across live plans. TVL = active principal + accrued yield, as reported by the ledger.'}
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            {items.slice(1).map(({ icon: Icon, label, value, hint }) => (
              <div key={label} className="rounded-2xl border border-white/10 bg-white/[.03] p-4">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl border border-[#C7A566]/25 bg-[#C7A566]/10 text-[#E7D3A1]">
                  <Icon size={15} aria-hidden="true" />
                </span>
                <p className="mt-3 text-[9px] font-bold uppercase tracking-[.14em] text-[#72857C]">{label}</p>
                <p className={`mt-1 text-lg font-semibold text-[#EDF5F0] ${loading ? 'animate-pulse' : ''}`}>{loading ? '…' : value}</p>
                <p className="mt-1 text-[10px] text-[#72857C]">{hint}</p>
              </div>
            ))}
          </div>
        </div>
        <div className="relative mt-5 border-t border-white/10 pt-4">
          <UpdatedAt stats={data} light={false} />
        </div>
      </div>
    </div>
  )
}

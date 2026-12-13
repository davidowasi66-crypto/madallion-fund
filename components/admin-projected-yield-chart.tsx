'use client'

import { useEffect, useMemo, useState } from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipContentProps,
} from 'recharts'

export type YieldSummary = {
  planName: string
  durationDays: number
  count: number
  principal: number
  accrued: number
  projectedYield: number
}

type DurationBucket = {
  durationDays: number
  label: string
  projectedYield: number
  principal: number
  accrued: number
  contracts: number
  plans: string[]
  share: number
}

const money = (value: number) => `${Math.round(value || 0).toLocaleString('en-US')} USDT`

const compact = (value: number) => {
  const amount = Number(value) || 0
  if (Math.abs(amount) >= 1_000_000) return `${(amount / 1_000_000).toFixed(1)}M`
  if (Math.abs(amount) >= 1_000) return `${(amount / 1_000).toFixed(1)}k`
  return Math.round(amount).toString()
}

function TooltipRow({ label, value, tone = 'text-slate-200' }: { label: string; value: string; tone?: string }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <dt className="text-slate-400">{label}</dt>
      <dd className={`text-right font-medium ${tone}`}>{value}</dd>
    </div>
  )
}

function DurationTooltip({ active, payload }: TooltipContentProps) {
  if (!active || !payload?.length) return null
  const bucket = payload[0]?.payload as DurationBucket | undefined
  if (!bucket) return null

  return (
    <div className="min-w-[230px] rounded-xl border border-slate-700 bg-[#0b1220] p-3 text-xs shadow-2xl">
      <p className="font-semibold text-white">{bucket.label}</p>
      <dl className="mt-2 space-y-1.5">
        <TooltipRow label="Projected yield" value={money(bucket.projectedYield)} tone="text-emerald-300" />
        <TooltipRow label="Share" value={`${bucket.share.toFixed(1)}%`} />
        <TooltipRow label="Principal" value={money(bucket.principal)} />
        <TooltipRow label="Accrued" value={money(bucket.accrued)} />
        <TooltipRow label="Plans" value={bucket.plans.join(', ') || '—'} />
        <TooltipRow label="Contracts" value={String(bucket.contracts)} />
      </dl>
    </div>
  )
}

export function AdminProjectedYieldChart({ summaries, loading = false }: { summaries: YieldSummary[]; loading?: boolean }) {
  const [mode, setMode] = useState<'yield' | 'share'>('yield')
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    setMounted(true)
  }, [])

  const buckets = useMemo<DurationBucket[]>(() => {
    const map = new Map<number, Omit<DurationBucket, 'label' | 'plans' | 'share'> & { plans: Set<string> }>()

    for (const summary of summaries) {
      const durationDays = Number(summary.durationDays) || 0
      const current = map.get(durationDays) ?? {
        durationDays,
        projectedYield: 0,
        principal: 0,
        accrued: 0,
        contracts: 0,
        plans: new Set<string>(),
      }
      current.projectedYield += Number(summary.projectedYield) || 0
      current.principal += Number(summary.principal) || 0
      current.accrued += Number(summary.accrued) || 0
      current.contracts += Number(summary.count) || 0
      if (summary.planName) current.plans.add(summary.planName)
      map.set(durationDays, current)
    }

    const total = [...map.values()].reduce((sum, bucket) => sum + bucket.projectedYield, 0)

    return [...map.values()]
      .sort((a, b) => (a.durationDays || Number.MAX_SAFE_INTEGER) - (b.durationDays || Number.MAX_SAFE_INTEGER))
      .map((bucket) => ({
        ...bucket,
        plans: [...bucket.plans].sort((a, b) => a.localeCompare(b)),
        share: total > 0 ? (bucket.projectedYield / total) * 100 : 0,
        label: bucket.durationDays > 0 ? `${bucket.durationDays} days` : 'No term',
      }))
  }, [summaries])

  const hasYield = buckets.some((bucket) => bucket.projectedYield > 0)
  const dataKey = mode === 'yield' ? 'projectedYield' : 'share'
  const axisFormatter = (value: number) => (mode === 'yield' ? compact(value) : `${Math.round(value)}%`)

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-xl text-xs leading-5 text-slate-400">
          Projected yield at maturity grouped by plan duration. Hover a bar for yield, share, principal, accrued, plans, and contracts.
        </p>
        <div className="inline-flex rounded-lg border border-slate-700 bg-slate-900 p-1" role="group" aria-label="Yield chart mode">
          <button
            type="button"
            onClick={() => setMode('yield')}
            aria-pressed={mode === 'yield'}
            className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${mode === 'yield' ? 'bg-emerald-400 text-slate-950' : 'text-slate-400 hover:text-slate-200'}`}
          >
            Yield (USDT)
          </button>
          <button
            type="button"
            onClick={() => setMode('share')}
            aria-pressed={mode === 'share'}
            className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${mode === 'share' ? 'bg-amber-300 text-slate-950' : 'text-slate-400 hover:text-slate-200'}`}
          >
            Share (%)
          </button>
        </div>
      </div>

      {loading || !mounted ? (
        <div className="h-[300px] animate-pulse rounded-lg border border-slate-800 bg-slate-900/60" />
      ) : !buckets.length || !hasYield ? (
        <div className="flex h-[300px] items-center justify-center rounded-lg border border-dashed border-slate-800 text-sm text-slate-500">
          No projected yield to chart yet.
        </div>
      ) : (
        <div className="h-[300px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={buckets} margin={{ top: 8, right: 12, bottom: 4, left: 4 }}>
              <CartesianGrid stroke="#1e293b" strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="label" tick={{ fill: '#94a3b8', fontSize: 11 }} tickLine={false} axisLine={{ stroke: '#334155' }} />
              <YAxis
                domain={mode === 'share' ? [0, 100] : [0, 'auto']}
                tickFormatter={axisFormatter}
                tick={{ fill: '#94a3b8', fontSize: 11 }}
                tickLine={false}
                axisLine={false}
                width={56}
              />
              <Tooltip content={DurationTooltip} cursor={{ fill: 'rgba(148, 163, 184, 0.08)' }} />
              <Bar
                dataKey={dataKey}
                name={mode === 'yield' ? 'Projected yield' : 'Share'}
                fill={mode === 'yield' ? '#34d399' : '#fbbf24'}
                radius={[6, 6, 0, 0]}
                maxBarSize={72}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  )
}

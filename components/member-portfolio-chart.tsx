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
import type { Investment } from '@/lib/investment-api'
import { planDailyRate } from '@/lib/investment-api'
import { toTimestamp } from '@/lib/pending-route'
import { formatUsdt } from '@/lib/fee-schedule'

type PortfolioPoint = {
  label: string
  principal: number
  accrued: number
  projected: number
  rate: number
  maturity: string
}

const compact = (value: number) => {
  const amount = Number(value) || 0
  if (Math.abs(amount) >= 1_000_000) return `${(amount / 1_000_000).toFixed(1)}M`
  if (Math.abs(amount) >= 1_000) return `${(amount / 1_000).toFixed(1)}k`
  return Math.round(amount).toString()
}

function PortfolioTooltip({ active, payload }: TooltipContentProps) {
  if (!active || !payload?.length) return null
  const point = payload[0]?.payload as PortfolioPoint | undefined
  if (!point) return null

  return (
    <div className="min-w-[220px] rounded-xl border border-[#dfe8e2] bg-white p-3 text-xs shadow-xl">
      <p className="font-semibold text-[#0b4537]">{point.label}</p>
      <dl className="mt-2 space-y-1.5">
        <div className="flex justify-between gap-4">
          <dt className="text-[#708079]">Principal</dt>
          <dd className="font-semibold text-[#0b4537]">{formatUsdt(point.principal)}</dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt className="text-[#708079]">Accrued yield</dt>
          <dd className="font-semibold text-[#2f7a4a]">{formatUsdt(point.accrued)}</dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt className="text-[#708079]">Projected yield</dt>
          <dd className="font-semibold text-[#a06a1f]">{formatUsdt(point.projected)}</dd>
        </div>
        <div className="flex justify-between gap-4 border-t border-[#e7eee8] pt-1.5">
          <dt className="text-[#708079]">Daily rate</dt>
          <dd className="font-semibold text-[#0b4537]">{point.rate.toFixed(2)}%/day</dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt className="text-[#708079]">Maturity</dt>
          <dd className="text-right font-medium text-[#0b4537]">{point.maturity}</dd>
        </div>
      </dl>
    </div>
  )
}

export function MemberPortfolioChart({ investments }: { investments: Investment[] }) {
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    setMounted(true)
  }, [])

  const points = useMemo<PortfolioPoint[]>(() => {
    const active = investments.filter((investment) => {
      const status = String(investment.status ?? 'active').toLowerCase()
      if (/settled|completed|closed|paid|matured|refunded|cancelled/.test(status)) return false
      const maturity = toTimestamp(
        investment.ends_at ?? investment.maturity_at ?? investment.matures_at ?? investment.maturity_date ?? investment.end_date,
      )
      return maturity == null || maturity > Date.now()
    })

    return active.map((investment, index) => {
      const plan = investment.plan
      const principal = Math.max(0, Number(investment.principal ?? 0))
      const accrued = Math.max(0, Number(investment.net_accrued_total ?? investment.accrued_total ?? 0))
      const rate = investment.daily_rate_bps != null
        ? Number(investment.daily_rate_bps) / 100
        : planDailyRate(plan)
      const term = Math.max(0, Number(plan?.duration_days ?? 0))
      const maturityMs = toTimestamp(
        investment.ends_at ?? investment.maturity_at ?? investment.matures_at ?? investment.maturity_date ?? investment.end_date,
      )
      const remainingDays = maturityMs ? Math.max(0, Math.ceil((maturityMs - Date.now()) / 86_400_000)) : term
      const projected = rate > 0 && remainingDays > 0 ? principal * (rate / 100) * remainingDays : 0
      const planName = String(investment.plan_name ?? plan?.name ?? 'Active plan')
      const id = investment.id == null ? '' : ` #${investment.id}`
      return {
        label: `${planName}${id || ` ${index + 1}`}`,
        principal,
        accrued,
        projected,
        rate,
        maturity: maturityMs ? new Date(maturityMs).toLocaleDateString('en-US', { dateStyle: 'medium' }) : '—',
      }
    })
  }, [investments])

  const totalProjected = points.reduce((sum, point) => sum + point.projected, 0)
  const totalAccrued = points.reduce((sum, point) => sum + point.accrued, 0)

  return (
    <section className="rounded-3xl border border-[#dfe8e2] soft-3d p-5" aria-labelledby="portfolio-chart-title">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#65a85c]">Portfolio growth</p>
          <h2 id="portfolio-chart-title" className="mt-1 text-lg font-semibold text-[#0b4537]">Principal vs yield by position</h2>
          <p className="mt-1 text-xs leading-5 text-[#60716b]">
            Principal, accrued yield to date, and projected yield at maturity for each active position.
          </p>
        </div>
        <div className="flex flex-wrap gap-3 text-[10px] text-[#60716b]">
          <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-[#94a3b8]" />Principal</span>
          <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-[#34d399]" />Accrued</span>
          <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-[#fbbf24]" />Projected</span>
        </div>
      </div>

      {!mounted ? (
        <div className="mt-4 h-[240px] animate-pulse rounded-xl bg-[#f4f8f3]" />
      ) : !points.length ? (
        <p className="mt-4 rounded-2xl border border-dashed border-[#dfe8e2] px-4 py-8 text-center text-sm text-[#708079]">
          No active positions to chart yet.
        </p>
      ) : (
        <>
          <div className="mt-4 w-full" style={{ height: Math.max(220, points.length * 72) }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={points} layout="vertical" margin={{ top: 4, right: 16, bottom: 4, left: 4 }} barGap={2}>
                <CartesianGrid stroke="#e7eee8" strokeDasharray="3 3" horizontal={false} />
                <XAxis type="number" tickFormatter={compact} tick={{ fill: '#708079', fontSize: 10 }} tickLine={false} axisLine={{ stroke: '#dfe8e2' }} />
                <YAxis type="category" dataKey="label" width={118} tick={{ fill: '#315b3d', fontSize: 10 }} tickLine={false} axisLine={false} />
                <Tooltip content={PortfolioTooltip} cursor={{ fill: 'rgba(47, 122, 74, 0.06)' }} />
                <Bar dataKey="principal" name="Principal" fill="#94a3b8" radius={[0, 4, 4, 0]} barSize={8} />
                <Bar dataKey="accrued" name="Accrued yield" fill="#34d399" radius={[0, 4, 4, 0]} barSize={8} />
                <Bar dataKey="projected" name="Projected yield" fill="#fbbf24" radius={[0, 4, 4, 0]} barSize={8} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <p className="mt-2 text-[10px] leading-4 text-[#708079]">
            {points.length} active {points.length === 1 ? 'position' : 'positions'} · {formatUsdt(totalAccrued)} accrued · {formatUsdt(totalProjected)} projected at maturity. Illustrative, before fees and tax.
          </p>
        </>
      )}
    </section>
  )
}

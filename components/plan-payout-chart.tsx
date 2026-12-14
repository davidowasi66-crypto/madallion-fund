'use client'

import { useEffect, useMemo, useState } from 'react'
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipContentProps,
} from 'recharts'
import type { PlanTheme } from '@/lib/plan-theme'

type PayoutPoint = {
  day: number
  standardTotal: number
  growthTotal: number
  standardInterest: number
  growthInterest: number
}

const money = (value: number) => `${Math.round(value || 0).toLocaleString('en-US')} USDT`

const compact = (value: number) => {
  const amount = Number(value) || 0
  if (Math.abs(amount) >= 1_000_000) return `${(amount / 1_000_000).toFixed(1)}M`
  if (Math.abs(amount) >= 1_000) return `${(amount / 1_000).toFixed(1)}k`
  return Math.round(amount).toString()
}

function PayoutTooltip({
  active,
  payload,
  principal,
  theme,
}: TooltipContentProps & { principal: number; theme: PlanTheme }) {
  if (!active || !payload?.length) return null
  const point = payload[0]?.payload as PayoutPoint | undefined
  if (!point) return null
  const difference = point.growthTotal - point.standardTotal

  return (
    <div className="min-w-[230px] rounded-xl border p-3 text-xs shadow-2xl" style={{ borderColor: theme.insetBorder, backgroundColor: theme.key === 'gold' ? '#f6e8c3' : '#071a18', color: theme.text }}>
      <p className="font-semibold">Day {point.day}</p>
      <dl className="mt-2 space-y-1.5">
        <div className="flex justify-between gap-4">
          <dt style={{ color: theme.muted }}>Standard total</dt>
          <dd className="font-semibold tabular-nums">{money(point.standardTotal)}</dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt style={{ color: theme.muted }}>Growth total</dt>
          <dd className="font-semibold tabular-nums">{money(point.growthTotal)}</dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt style={{ color: theme.muted }}>Standard interest</dt>
          <dd className="tabular-nums">{money(point.standardInterest)}</dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt style={{ color: theme.muted }}>Growth interest</dt>
          <dd className="tabular-nums">{money(point.growthInterest)}</dd>
        </div>
        <div className="flex justify-between gap-4 border-t pt-1.5" style={{ borderColor: theme.insetBorder }}>
          <dt style={{ color: theme.muted }}>Growth advantage</dt>
          <dd className="font-semibold tabular-nums" style={{ color: theme.accent }}>{money(difference)}</dd>
        </div>
      </dl>
      <p className="mt-2 text-[10px] leading-4" style={{ color: theme.muted }}>
        Principal {money(principal)}. Illustrative, before fees and tax.
      </p>
    </div>
  )
}

export function PlanPayoutChart({
  principal,
  days,
  dailyPercent,
  growthBonusBps,
  theme,
  payoutLabel,
  valid,
  note,
}: {
  principal: number
  days: number
  dailyPercent: number
  growthBonusBps: number
  theme: PlanTheme
  payoutLabel: string
  valid: boolean
  note?: string
}) {
  const [view, setView] = useState<'total' | 'interest'>('total')
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    setMounted(true)
  }, [])

  const points = useMemo<PayoutPoint[]>(() => {
    const term = Math.max(0, Math.min(365, Math.round(days)))
    if (!valid || principal <= 0 || term <= 0) return []
    const simpleDaily = dailyPercent / 100
    const growthDaily = (dailyPercent + growthBonusBps / 100) / 100
    return Array.from({ length: term + 1 }, (_, day) => {
      const standardTotal = principal * (1 + simpleDaily * day)
      const growthTotal = principal * Math.pow(1 + growthDaily, day)
      return {
        day,
        standardTotal,
        growthTotal,
        standardInterest: standardTotal - principal,
        growthInterest: growthTotal - principal,
      }
    })
  }, [principal, days, dailyPercent, growthBonusBps, valid])

  const last = points[points.length - 1]
  const standardColor = theme.key === 'gold' ? '#3f2f14' : theme.accent
  const growthColor = theme.key === 'gold' ? '#0b4537' : '#f5c97a'
  const standardKey = view === 'total' ? 'standardTotal' : 'standardInterest'
  const growthKey = view === 'total' ? 'growthTotal' : 'growthInterest'
  const axisFormatter = (value: number) => compact(value)

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="plan-accent text-[10px] font-bold uppercase tracking-[.18em]">Payout curve</p>
          <h3 className="cinematic-display mt-1 text-lg font-semibold tracking-[-.03em]">Standard cadence vs growth mode</h3>
          <p className="plan-muted mt-1 max-w-xl text-[11px] leading-5">
            Standard cadence earns simple interest on the principal and settles on the plan schedule. Growth mode compounds 100% daily and makes no settlements until maturity.
          </p>
        </div>
        <div className="inline-flex rounded-lg border p-1" style={{ borderColor: theme.insetBorder, backgroundColor: theme.inset }} role="group" aria-label="Payout curve view">
          <button
            type="button"
            onClick={() => setView('total')}
            aria-pressed={view === 'total'}
            className="rounded-md px-3 py-1.5 text-[10px] font-bold uppercase tracking-[.1em] transition"
            style={view === 'total' ? { backgroundColor: theme.accent, color: theme.accentContrast } : { color: theme.muted }}
          >
            Total value
          </button>
          <button
            type="button"
            onClick={() => setView('interest')}
            aria-pressed={view === 'interest'}
            className="rounded-md px-3 py-1.5 text-[10px] font-bold uppercase tracking-[.1em] transition"
            style={view === 'interest' ? { backgroundColor: theme.accent, color: theme.accentContrast } : { color: theme.muted }}
          >
            Interest earned
          </button>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-4 text-[10px]" style={{ color: theme.muted }}>
        <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full" style={{ backgroundColor: standardColor }} />Standard · {payoutLabel}</span>
        <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full" style={{ backgroundColor: growthColor }} />Growth · compounded</span>
        {growthBonusBps > 0 && <span>Growth bonus +{(growthBonusBps / 100).toFixed(2)}%/day</span>}
      </div>
      {note && <p className="plan-muted mt-2 text-[10px] leading-4">{note}</p>}

      {!mounted ? (
        <div className="mt-4 h-[260px] animate-pulse rounded-xl" style={{ backgroundColor: theme.inset }} />
      ) : !points.length ? (
        <div className="mt-4 flex h-[260px] items-center justify-center rounded-xl border border-dashed px-4 text-center text-sm" style={{ borderColor: theme.insetBorder, color: theme.muted }}>
          Set a valid deposit amount to see the payout curve.
        </div>
      ) : (
        <>
          <div className="mt-4 h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={points} margin={{ top: 8, right: 12, bottom: 4, left: 4 }}>
                <CartesianGrid stroke={theme.rule} strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="day"
                  tickFormatter={(value: number) => `Day ${value}`}
                  tick={{ fill: theme.muted, fontSize: 10 }}
                  tickLine={false}
                  axisLine={{ stroke: theme.rule }}
                />
                <YAxis
                  tickFormatter={axisFormatter}
                  tick={{ fill: theme.muted, fontSize: 10 }}
                  tickLine={false}
                  axisLine={false}
                  width={56}
                />
                <Tooltip content={(props) => <PayoutTooltip {...props} principal={principal} theme={theme} />} cursor={{ stroke: theme.muted, strokeDasharray: '3 3' }} />
                <Line type="monotone" dataKey={standardKey} name={`Standard · ${payoutLabel}`} stroke={standardColor} strokeWidth={2.5} dot={false} activeDot={{ r: 4 }} />
                <Line type="monotone" dataKey={growthKey} name="Growth · compounded" stroke={growthColor} strokeWidth={2.5} dot={false} activeDot={{ r: 4 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
          {last && (
            <p className="plan-muted mt-2 text-[10px] leading-4">
              At maturity (day {last.day}): standard {money(last.standardTotal)} · growth {money(last.growthTotal)}. Illustrative, before fees and tax.
            </p>
          )}
        </>
      )}
    </div>
  )
}

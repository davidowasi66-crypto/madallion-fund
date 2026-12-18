'use client'

import useSWR from 'swr'
import { CalendarClock, Coins, Lock, PiggyBank, Scale, TrendingUp, Users } from 'lucide-react'
import { AdminShell, Metric, SectionCard } from '@/components/admin-shell'
import { getAdminPlanAccruals, reportNumber, type ReportPayload } from '@/lib/admin-reports-api'
import { getAdminPlans, type AdminPlan } from '@/lib/admin-plans-api'
import { getAdminDashboard, getLedgerAdminDashboard, type AdminDashboardResponse } from '@/lib/xano-admin'

const money = (value: number | null | undefined) =>
  value == null ? '—' : `${Math.round(value).toLocaleString('en-US')} USDT`

const count = (value: number | null | undefined) =>
  value == null ? '—' : Math.round(value).toLocaleString('en-US')

const percent = (value: number | null | undefined) =>
  value == null ? '—' : `${value.toFixed(1)}%`

const formatReportTime = (value: number | null | undefined) => {
  if (value == null || !Number.isFinite(value)) return null
  const date = new Date(value > 1e12 ? value : value * 1000)
  return Number.isFinite(date.getTime()) ? date.toLocaleString('en-US') : null
}

const surplusTone = (status: string | undefined) => {
  if (status === 'underwater') return 'text-red-300'
  if (status === 'tight') return 'text-amber-300'
  return 'text-emerald-300'
}

export default function AumTvlPage() {
  const dashboard = useSWR<AdminDashboardResponse>('admin-dashboard', getAdminDashboard, { revalidateOnFocus: false })
  const ledger = useSWR('ledger-admin-dashboard', () => getLedgerAdminDashboard(), { revalidateOnFocus: false })
  const plans = useSWR<AdminPlan[]>('admin-plans-function', getAdminPlans, { revalidateOnFocus: false })
  const accruals = useSWR<ReportPayload | null>('admin-plan-accruals', getAdminPlanAccruals, { revalidateOnFocus: false })

  const activePrincipal = dashboard.data?.aum.active_principal ?? null
  const accruedYieldCents = ledger.data?.kpis.accrued_yield_cents
  const accruedYield =
    accruedYieldCents != null
      ? accruedYieldCents / 100
      : reportNumber(accruals.data, ['totals.accrued_unpaid', 'totals.unpaid_accrued', 'totals.accrued_outstanding']) ?? null
  const tvl = activePrincipal == null ? null : activePrincipal + (accruedYield ?? 0)

  const liabilities = dashboard.data?.position.liabilities.total
  const equity = dashboard.data?.position.equity.net
  const surplusRatio = dashboard.data?.position.equity.surplus_ratio
  const surplusStatus = dashboard.data?.position.equity.surplus_status
  const activeInvestors = dashboard.data?.counts.active_investors

  const forecast = dashboard.data?.interest_forecast
  const forecastLoading = dashboard.isLoading

  const planMix = dashboard.data?.charts.plan_mix ?? []
  const mix = planMix.length
    ? planMix.map((plan) => ({ name: plan.name, principal: Number(plan.principal ?? 0), investors: Number(plan.investors_count ?? 0) }))
    : (plans.data ?? []).map((plan) => ({ name: plan.name, principal: (plan.total_aum_cents ?? 0) / 100, investors: plan.active_investments ?? 0 }))
  const mixTotal = mix.reduce((sum, row) => sum + row.principal, 0)
  const mixRows = [...mix].sort((a, b) => b.principal - a.principal)
  const mixLoading = dashboard.isLoading && plans.isLoading
  const error = dashboard.error || ledger.error

  return (
    <AdminShell eyebrow="Analytics" title="AUM & TVL">
      <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
        <p className="max-w-3xl text-sm leading-6 text-slate-400">
          Total value locked and assets under management across live plans. TVL / AUM = active investment principal plus unpaid
          accrued yield, sourced from the ledger reporting functions.
        </p>
        <span className="text-xs text-slate-500">
          {formatReportTime(dashboard.data?.generated_at) ? `Report generated ${formatReportTime(dashboard.data?.generated_at)}` : 'Awaiting report'}
        </span>
      </div>

      {error && (
        <p role="alert" className="mt-5 rounded-lg border border-red-400/20 bg-red-400/5 p-3 text-sm text-red-200">
          {error instanceof Error ? error.message : 'Unable to load one of the reporting endpoints.'}
        </p>
      )}

      <div className="mt-6 grid gap-4 md:grid-cols-4">
        <Metric label="Total value locked" value={forecastLoading ? '…' : money(tvl)} detail="Principal + accrued yield" tone="good" icon={Lock} />
        <Metric label="Active principal" value={forecastLoading ? '…' : money(activePrincipal)} detail="Invested in live plans" icon={Coins} />
        <Metric label="Accrued yield" value={ledger.isLoading ? '…' : money(accruedYield)} detail="Earned, not yet paid" icon={TrendingUp} />
        <Metric label="Active investors" value={forecastLoading ? '…' : count(activeInvestors)} detail={`${count(mix.length)} plan tiers`} icon={Users} />
      </div>

      <div className="mt-6 grid gap-4 md:grid-cols-4">
        <Metric label="Liabilities" value={forecastLoading ? '…' : money(liabilities)} detail="Owed to members" icon={Scale} />
        <Metric label="Equity" value={forecastLoading ? '…' : money(equity)} detail="Net position" icon={PiggyBank} />
        <Metric
          label="Surplus ratio"
          value={forecastLoading ? '…' : percent(surplusRatio)}
          detail={surplusStatus ? `Coverage ${surplusStatus}` : 'Coverage status'}
          tone={surplusStatus === 'underwater' ? 'warn' : 'good'}
          icon={Scale}
        />
        <Metric
          label="Maturities (30d)"
          value={forecastLoading ? '…' : money(forecast?.maturities_30d)}
          detail="Principal maturing this month"
          icon={CalendarClock}
        />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <SectionCard title="Value by plan" action={mixLoading ? 'Loading' : mixRows.length ? `${mixRows.length} tiers` : 'No data'} icon={Coins}>
          {mixRows.length ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[520px] text-left text-sm">
                <thead className="border-b border-slate-800 text-[10px] uppercase tracking-[.16em] text-slate-500">
                  <tr>
                    <th className="pb-3">Plan</th>
                    <th className="pb-3">Investors</th>
                    <th className="pb-3">Locked value</th>
                    <th className="pb-3 w-[38%]">Share of TVL</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {mixRows.map((row) => {
                    const share = mixTotal > 0 ? (row.principal / mixTotal) * 100 : 0
                    return (
                      <tr key={row.name}>
                        <td className="py-3 font-medium text-white">{row.name}</td>
                        <td className="py-3 text-slate-300">{count(row.investors)}</td>
                        <td className="py-3 text-slate-300">{money(row.principal)}</td>
                        <td className="py-3">
                          <div className="flex items-center gap-3">
                            <span className="h-2 flex-1 overflow-hidden rounded-full bg-slate-800">
                              <span className="block h-full rounded-full bg-emerald-400" style={{ width: `${Math.min(100, share).toFixed(1)}%` }} />
                            </span>
                            <span className="w-12 text-right text-xs text-slate-400">{share.toFixed(1)}%</span>
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="py-8 text-center text-sm text-slate-500">{mixLoading ? 'Loading plan mix…' : 'No plan-level AUM returned yet.'}</p>
          )}
        </SectionCard>

        <SectionCard title="Interest forecast" action={forecastLoading ? 'Loading' : 'Live ledger data'} icon={CalendarClock}>
          <dl className="space-y-3 text-sm">
            {[
              ['Daily interest due', money(forecast?.daily_interest_due)],
              ['Coverage days', forecast?.coverage_days == null ? '—' : `${Math.round(forecast.coverage_days)} days`],
              ['Projected total', money(forecast?.projected_total)],
              ['Maturities (30 days)', money(forecast?.maturities_30d)],
            ].map(([label, value]) => (
              <div key={label} className="flex items-center justify-between border-b border-slate-800 pb-3">
                <dt className="text-slate-400">{label}</dt>
                <dd className="font-medium text-white">{value}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-4 text-xs leading-5 text-slate-500">
            Coverage reflects how the accrual liability is funded. Review alongside Treasury and Liability &amp; Settlement for the
            full position.
          </p>
        </SectionCard>
      </div>
    </AdminShell>
  )
}

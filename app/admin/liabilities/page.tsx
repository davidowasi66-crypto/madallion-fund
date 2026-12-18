'use client'

import Link from 'next/link'
import { useMemo } from 'react'
import useSWR from 'swr'
import { AdminShell, Metric, SectionCard } from '@/components/admin-shell'
import { ReportTable } from '@/components/admin-report-table'
import {
  getAdminDashboard,
  getAdminInvestments,
  getAdminPending,
  type AdminDashboardResponse,
  type AdminInvestmentsResponse,
  type AdminPendingResponse,
} from '@/lib/xano-admin'
import { getAdminLiabilityReport, reportRows, type ReportPayload } from '@/lib/admin-reports-api'
import { listWalletSweeps, type WalletSweepRecord } from '@/lib/payment-controls-api'
import { getTreasuryRailHealth, type TreasuryHealthResponse } from '@/lib/treasury-health-api'
import { toTimestamp } from '@/lib/pending-route'
import { recordsToCsv } from '@/lib/csv'
import { CsvDownloadButton } from '@/components/csv-download-button'
import {
  AlertTriangle,
  ArrowDownToLine,
  ArrowLeftRight,
  ArrowUpFromLine,
  Banknote,
  CalendarClock,
  Coins,
  FileText,
  Flame,
  Hourglass,
  Inbox,
  Landmark,
  Network,
  Package,
  Receipt,
  RefreshCw,
  Scale,
  ShieldCheck,
  Snowflake,
  TrendingUp,
  Wallet,
} from 'lucide-react'

const money = (value: unknown) => `${Math.round(Number(value || 0)).toLocaleString('en-US')} USDT`
const moneyExact = (value: unknown) => `${Number(value || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USDT`
const moneyAsset = (value: unknown, asset: string) => `${Number(value || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${asset}`
const count = (value: unknown) => Number(value || 0).toLocaleString('en-US')
const coveragePercent = (ratio: number | null) => (ratio == null ? '—' : `${Math.round(ratio * 100)}%`)

type ChannelRow = {
  channel: string
  deposits: number
  depositAmount: number
  withdrawals: number
  withdrawalAmount: number
}

const barWidth = (value: number, max: number) => `${max > 0 ? Math.max(4, Math.round((value / max) * 100)) : 0}%`

type MaturityBuckets = {
  due7d: number
  due30d: number
  count7d: number
  count30d: number
  overdue: number
  overdueCount: number
}

const isOpenSweep = (sweep: WalletSweepRecord) =>
  sweep.status === 'pending' ||
  sweep.status === 'broadcast' ||
  (sweep.status === 'completed' && !sweep.tx_hash)

const maskAddress = (address: string | null | undefined) => {
  const value = String(address ?? '')
  return value.length > 12 ? `${value.slice(0, 6)}…${value.slice(-4)}` : value || '—'
}

const coverageBadge = (ratio: number | null) => {
  if (ratio == null) return { label: 'No maturities', className: 'bg-slate-700/60 text-slate-300' }
  if (ratio >= 1) return { label: 'Covered', className: 'bg-emerald-400/10 text-emerald-300' }
  if (ratio >= 0.8) return { label: 'Tight', className: 'bg-amber-400/10 text-amber-300' }
  return { label: 'Shortfall', className: 'bg-red-400/10 text-red-300' }
}

export default function LiabilitiesPage() {
  const { data, error, isLoading } = useSWR<AdminDashboardResponse>('admin-dashboard', getAdminDashboard, {
    revalidateOnFocus: false,
  })
  const deposits = useSWR<AdminPendingResponse>(
    'liability-deposits',
    () => getAdminPending({ p_kind: 'deposits', per_page: 100 }),
    { revalidateOnFocus: false },
  )
  const withdrawals = useSWR<AdminPendingResponse>(
    'liability-withdrawals',
    () => getAdminPending({ p_kind: 'withdrawals', per_page: 100 }),
    { revalidateOnFocus: false },
  )
  const liabilityReport = useSWR<ReportPayload | null>('admin-liability-report', () => getAdminLiabilityReport(100), {
    revalidateOnFocus: false,
  })
  const investments = useSWR<AdminInvestmentsResponse>('liability-upcoming-investments', () => getAdminInvestments({ per_page: 100 }), {
    revalidateOnFocus: false,
  })
  const sweeps = useSWR<WalletSweepRecord[]>('liability-wallet-sweeps', () => listWalletSweeps(), {
    revalidateOnFocus: false,
  })
  const railHealth = useSWR<TreasuryHealthResponse>('liability-rail-health', getTreasuryRailHealth, {
    revalidateOnFocus: false,
    shouldRetryOnError: false,
  })

  const maturityBuckets = useMemo<MaturityBuckets>(() => {
    const now = Date.now()
    const buckets: MaturityBuckets = { due7d: 0, due30d: 0, count7d: 0, count30d: 0, overdue: 0, overdueCount: 0 }
    for (const investment of investments.data?.items ?? []) {
      if (/paid|closed|cancelled|completed|matured/i.test(String(investment.status ?? ''))) continue
      const maturity = toTimestamp(investment.ends_at)
      if (maturity == null) continue
      const amount =
        Number(investment.principal ?? 0) +
        Number((investment as Record<string, unknown>).net_accrued_total ?? investment.accrued_total ?? 0)
      const days = Math.ceil((maturity - now) / 86_400_000)
      if (days < 0) {
        buckets.overdue += amount
        buckets.overdueCount += 1
      } else if (days <= 30) {
        buckets.due30d += amount
        buckets.count30d += 1
        if (days <= 7) {
          buckets.due7d += amount
          buckets.count7d += 1
        }
      }
    }
    return buckets
  }, [investments.data])

  const openSweeps = (sweeps.data ?? []).filter(isOpenSweep)
  const openSweepAmount = openSweeps.reduce((sum, sweep) => sum + Number(sweep.amount ?? 0) / 100, 0)
  const railHealthData = railHealth.data
  const hotReserve = railHealthData?.totals.hot ?? null
  const coldReserve = railHealthData?.totals.cold ?? null
  const totalReserve = railHealthData?.totals.total ?? null
  const hotCoverage = hotReserve != null && maturityBuckets.due7d > 0 ? hotReserve / maturityBuckets.due7d : null
  const totalCoverage = totalReserve != null && maturityBuckets.due30d > 0 ? totalReserve / maturityBuckets.due30d : null
  const hotCoverageBadge = coverageBadge(hotCoverage)
  const totalCoverageBadge = coverageBadge(totalCoverage)
  const reserveUnavailable = railHealthData?.configured === false || railHealth.error != null

  const refreshReservePanel = () => {
    void Promise.all([railHealth.mutate(), investments.mutate(), sweeps.mutate()])
  }

  const channels = useMemo<ChannelRow[]>(() => {
    const map = new Map<string, ChannelRow>()
    const add = (kind: 'deposit' | 'withdrawal', items: AdminPendingResponse['items'] | undefined) => {
      for (const item of items ?? []) {
        const key = String(item.channel ?? item.method ?? 'unknown')
        const row = map.get(key) ?? {
          channel: key,
          deposits: 0,
          depositAmount: 0,
          withdrawals: 0,
          withdrawalAmount: 0,
        }
        if (kind === 'deposit') {
          row.deposits += 1
          row.depositAmount += Number(item.amount ?? 0)
        } else {
          row.withdrawals += 1
          row.withdrawalAmount += Number(item.amount ?? 0)
        }
        map.set(key, row)
      }
    }
    add('deposit', deposits.data?.items)
    add('withdrawal', withdrawals.data?.items)
    return [...map.values()].sort(
      (a, b) => b.depositAmount + b.withdrawalAmount - (a.depositAmount + a.withdrawalAmount),
    )
  }, [deposits.data, withdrawals.data])

  const serverChannels = useMemo<ChannelRow[]>(() => {
    return reportRows(liabilityReport.data, ['channels', 'by_channel', 'items', 'rows']).map((row) => ({
      channel: String(row.channel ?? row.name ?? 'unknown'),
      deposits: Number(row.deposit_count ?? row.deposits ?? 0),
      depositAmount: Number(row.deposit_amount ?? row.deposits_amount ?? 0),
      withdrawals: Number(row.withdrawal_count ?? row.withdrawals ?? 0),
      withdrawalAmount: Number(row.withdrawal_amount ?? row.withdrawals_amount ?? 0),
    }))
  }, [liabilityReport.data])

  const effectiveChannels = serverChannels.length ? serverChannels : channels
  const liabilityRows = useMemo(
    () => reportRows(liabilityReport.data, ['items', 'rows', 'liabilities', 'by_channel', 'channels']),
    [liabilityReport.data],
  )

  const liabilityMix = data?.charts.liability_vs_asset ?? []
  const liabilityMax = Math.max(...liabilityMix.map((item) => Number(item.value ?? 0)), 1)
  const cashflow = data?.charts.cashflow ?? []
  const cashflowMax = Math.max(
    ...cashflow.map((item) => Number((item as Record<string, unknown>)?.value ?? (item as Record<string, unknown>)?.amount ?? 0)),
    1,
  )

  return (
    <AdminShell eyebrow="Treasury controls" title="Liability & Settlement">
      <p className="max-w-3xl text-sm leading-6 text-slate-400">
        This is the admin view for what the platform owes members, what it holds across hot and cold wallets, what is
        pending, and how each crypto rail is performing. Figures come from the ledger, Crypto Chief, and payment records.
      </p>

      {error && (
        <p role="alert" className="mt-5 rounded-lg border border-red-400/20 bg-red-400/5 p-3 text-sm text-red-200">
          Unable to load the liability dashboard: {error.message}
        </p>
      )}

      <div className="mt-6 grid gap-4 md:grid-cols-4">
        <Metric label="Total liabilities" value={isLoading ? '…' : money(data?.position.liabilities.total)} detail="What the platform owes members" tone="warn" icon={Scale} />
        <Metric label="Assets" value={isLoading ? '…' : money(data?.position.assets.total)} detail="Current position" tone="good" icon={Landmark} />
        <Metric label="Equity" value={isLoading ? '…' : money(data?.position.equity.net)} detail={data ? `Surplus ${data.position.equity.surplus_ratio}% · ${data.position.equity.surplus_status}` : 'Net position'} icon={TrendingUp} />
        <Metric label="Active principal" value={isLoading ? '…' : money(data?.aum.active_principal)} detail="Locked member principal" icon={Wallet} />
      </div>

      <div className="mt-4 grid gap-4 md:grid-cols-4">
        <Metric label="Accrued today" value={isLoading ? '…' : money(data?.today.interest_accrued)} detail="Interest posted today" icon={Coins} />
        <Metric label="Daily interest due" value={isLoading ? '…' : money(data?.interest_forecast.daily_interest_due)} detail="Forecast run-rate" tone="warn" icon={CalendarClock} />
        <Metric label="Coverage" value={isLoading ? '…' : `${data?.interest_forecast.coverage_days ?? 0} days`} detail="At the current payout pace" icon={ShieldCheck} />
        <Metric label="Maturities in 30 days" value={isLoading ? '…' : money(data?.interest_forecast.maturities_30d)} detail="Principal and yield due" tone="warn" icon={Hourglass} />
      </div>

      <div className="mt-4 grid gap-4 md:grid-cols-4">
        <Metric label="Pending deposits" value={isLoading ? '…' : count(data?.counts.pending_deposits)} detail="Awaiting approval" icon={ArrowDownToLine} />
        <Metric label="Pending withdrawals" value={isLoading ? '…' : count(data?.counts.pending_withdrawals)} detail="Awaiting approval" tone="warn" icon={ArrowUpFromLine} />
        <Metric label="Lifetime net inflow" value={isLoading ? '…' : money(data?.lifetime.net_inflow)} detail={`Credited ${money(data?.lifetime.total_credited)} · Debited ${money(data?.lifetime.total_debited)}`} tone="good" icon={TrendingUp} />
        <Metric label="Costs to date" value={isLoading ? '…' : money(data?.costs_to_date)} detail="Recorded operating costs" icon={Receipt} />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <SectionCard title="Liability vs assets" action={isLoading ? 'Loading' : 'Ledger position'} icon={Scale}>
          <div className="space-y-4">
            {liabilityMix.map((item) => (
              <div key={item.name}>
                <div className="flex items-center justify-between text-sm text-slate-300">
                  <span>{item.name}</span>
                  <span className="font-medium text-white">{money(item.value)}</span>
                </div>
                <div className="mt-2 h-2 rounded-full bg-slate-800">
                  <div className="h-full rounded-full bg-emerald-400" style={{ width: barWidth(Number(item.value ?? 0), liabilityMax) }} />
                </div>
              </div>
            ))}
            {!isLoading && liabilityMix.length === 0 && <p className="text-sm text-slate-500"><Inbox size={16} className="mr-2 inline text-slate-600" />No liability chart returned by the ledger.</p>}
          </div>
        </SectionCard>

        <SectionCard title="Plan mix" action={isLoading ? 'Loading' : `${data?.charts.plan_mix.length ?? 0} plans`} icon={Package}>
          <div className="overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead>
                <tr className="text-slate-400">
                  <th className="pb-3 pr-4">Plan</th>
                  <th className="pb-3 pr-4">Principal</th>
                  <th className="pb-3">Investors</th>
                </tr>
              </thead>
              <tbody>
                {(data?.charts.plan_mix ?? []).map((plan) => (
                  <tr key={plan.plan_id} className="border-t border-slate-800 text-slate-200">
                    <td className="py-3 pr-4">{plan.name}</td>
                    <td className="py-3 pr-4">{money(plan.principal)}</td>
                    <td className="py-3">{count(plan.investors_count)}</td>
                  </tr>
                ))}
                {!isLoading && (data?.charts.plan_mix.length ?? 0) === 0 && (
                  <tr>
                    <td colSpan={3} className="py-6 text-center text-slate-500"><Inbox size={20} className="mx-auto mb-2 text-slate-600" />No plan mix returned.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </SectionCard>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <SectionCard title="Cashflow" action={isLoading ? 'Loading' : 'Recent movement'} icon={ArrowLeftRight}>
          <div className="space-y-3">
            {cashflow.map((item, index) => {
              const row = item as Record<string, unknown>
              const label = String(row.label ?? row.name ?? row.date ?? `Period ${index + 1}`)
              const value = Number(row.value ?? row.amount ?? 0)
              return (
                <div key={`${label}-${index}`}>
                  <div className="flex items-center justify-between text-sm text-slate-300">
                    <span>{label}</span>
                    <span className="font-medium text-white">{money(value)}</span>
                  </div>
                  <div className="mt-2 h-2 rounded-full bg-slate-800">
                    <div className="h-full rounded-full bg-emerald-400" style={{ width: barWidth(value, cashflowMax) }} />
                  </div>
                </div>
              )
            })}
            {!isLoading && cashflow.length === 0 && <p className="text-sm text-slate-500"><Inbox size={16} className="mr-2 inline text-slate-600" />No cashflow series returned.</p>}
          </div>
        </SectionCard>

        <SectionCard title="Channel performance" action={liabilityReport.data ? 'Lifetime totals' : deposits.isLoading || withdrawals.isLoading ? 'Loading' : `${effectiveChannels.length} channels`} icon={Network}>
          <div className="mb-3 flex justify-end">
            <CsvDownloadButton
              filename={`channel-performance-${new Date().toISOString().slice(0, 10)}.csv`}
              rows={[
                ['Channel', 'Deposits', 'Deposit amount', 'Withdrawals', 'Withdrawal amount', 'Net'],
                ...effectiveChannels.map((channel) => [
                  channel.channel,
                  channel.deposits,
                  channel.depositAmount,
                  channel.withdrawals,
                  channel.withdrawalAmount,
                  channel.depositAmount - channel.withdrawalAmount,
                ]),
              ]}
            />
          </div>
          <div className="overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead>
                <tr className="text-slate-400">
                  <th className="pb-3 pr-4">Channel</th>
                  <th className="pb-3 pr-4">Deposits</th>
                  <th className="pb-3 pr-4">Withdrawals</th>
                  <th className="pb-3">Net</th>
                </tr>
              </thead>
              <tbody>
                {effectiveChannels.map((channel) => (
                  <tr key={channel.channel} className="border-t border-slate-800 text-slate-200">
                    <td className="py-3 pr-4 font-medium text-white">{channel.channel}</td>
                    <td className="py-3 pr-4">{channel.deposits} · {money(channel.depositAmount)}</td>
                    <td className="py-3 pr-4">{channel.withdrawals} · {money(channel.withdrawalAmount)}</td>
                    <td className="py-3">{money(channel.depositAmount - channel.withdrawalAmount)}</td>
                  </tr>
                ))}
                {!deposits.isLoading && !withdrawals.isLoading && effectiveChannels.length === 0 && (
                  <tr>
                    <td colSpan={4} className="py-6 text-center text-slate-500"><Inbox size={20} className="mx-auto mb-2 text-slate-600" />No channel movements in the current queue.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-xs text-slate-500">
            {serverChannels.length
              ? 'Lifetime totals from fn_admin_liability_report.'
              : 'Based on the pending and recent deposit and withdrawal queue, not lifetime totals.'}
          </p>
        </SectionCard>
      </div>

      <div className="mt-6">
        <SectionCard title="Liability report" action={liabilityReport.isLoading ? 'Loading' : liabilityReport.data ? 'Live ledger data' : 'Unavailable'} icon={FileText}>
          <div className="mb-3 flex justify-end">
            <CsvDownloadButton
              filename={`liability-report-${new Date().toISOString().slice(0, 10)}.csv`}
              rows={recordsToCsv(liabilityRows)}
            />
          </div>
          <ReportTable
            rows={liabilityRows}
            empty="No liability rows returned."
            maxColumns={7}
          />
        </SectionCard>
      </div>

      <div className="mt-6">
        <SectionCard title="Live treasury reserve & rail health" action={railHealth.isLoading ? 'Loading' : 'Crypto Chief · Ledger'} icon={ShieldCheck}>
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <p className="max-w-3xl text-xs leading-5 text-slate-400">
              Hot and cold USDT balances are read from Crypto Chief. Maturities come from the investment ledger; unmatched
              sweeps are pending, broadcast, or completed without a transaction hash.
            </p>
            <button type="button" onClick={refreshReservePanel} className="inline-flex shrink-0 items-center gap-2 rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-300">
              <RefreshCw size={14} aria-hidden="true" /> Refresh
            </button>
          </div>

          {reserveUnavailable && (
            <p role="alert" className="mt-4 rounded-lg border border-amber-400/20 bg-amber-400/5 p-3 text-xs text-amber-200">
              Crypto Chief balance data is unavailable. Configure the merchant credentials and wallet addresses, then refresh.
            </p>
          )}
          {(railHealthData?.errors?.length ?? 0) > 0 && (
            <p role="alert" className="mt-3 rounded-lg border border-red-400/20 bg-red-400/5 p-3 text-xs text-red-200">
              {railHealthData?.errors.join(' ')}
            </p>
          )}
          {(investments.error || sweeps.error) && (
            <p role="alert" className="mt-3 rounded-lg border border-red-400/20 bg-red-400/5 p-3 text-xs text-red-200">
              Unable to load {investments.error ? 'upcoming maturities' : 'the sweep queue'}: {(investments.error ?? sweeps.error)?.message}
            </p>
          )}

          <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            <Metric
              label="Hot wallet"
              value={railHealth.isLoading ? '…' : hotReserve == null ? 'Unavailable' : moneyExact(hotReserve)}
              detail={hotCoverage == null ? 'No 7-day maturities' : `${coveragePercent(hotCoverage)} of 7-day maturities`}
              tone={hotReserve == null || (hotCoverage != null && hotCoverage < 1) ? 'warn' : 'good'}
              icon={Flame}
            />
            <Metric
              label="Cold reserve"
              value={railHealth.isLoading ? '…' : coldReserve == null ? 'Unavailable' : moneyExact(coldReserve)}
              detail="Custody reserve, not payout-ready"
              icon={Snowflake}
            />
            <Metric
              label="Total reserve"
              value={railHealth.isLoading ? '…' : totalReserve == null ? 'Unavailable' : moneyExact(totalReserve)}
              detail={totalCoverage == null ? 'No 30-day maturities' : `${coveragePercent(totalCoverage)} of 30-day maturities`}
              tone={totalReserve == null || (totalCoverage != null && totalCoverage < 1) ? 'warn' : 'good'}
              icon={Wallet}
            />
            <Metric
              label="Unmatched sweeps"
              value={sweeps.isLoading ? '…' : count(openSweeps.length)}
              detail={sweeps.isLoading ? 'Loading sweep queue' : `${moneyExact(openSweepAmount)} awaiting completion`}
              tone={openSweeps.length ? 'warn' : 'good'}
              icon={AlertTriangle}
            />
          </div>

          <div className="mt-6 grid gap-6 xl:grid-cols-[1.35fr_1fr]">
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-[.16em] text-slate-500">Rail balances</h3>
              <div className="mt-3 overflow-x-auto">
                <table className="min-w-full text-left text-sm">
                  <thead>
                    <tr className="text-slate-400">
                      <th className="pb-3 pr-4">Rail</th>
                      <th className="pb-3 pr-4">Hot wallet</th>
                      <th className="pb-3 pr-4">Cold wallet</th>
                      <th className="pb-3 pr-4">Total</th>
                      <th className="pb-3">Health</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(railHealthData?.rails ?? []).map((rail) => {
                      const health = rail.error
                        ? { label: 'Needs attention', className: 'bg-red-400/10 text-red-300' }
                        : rail.total == null
                          ? { label: 'Unavailable', className: 'bg-slate-700/60 text-slate-300' }
                          : { label: 'Live', className: 'bg-emerald-400/10 text-emerald-300' }
                      return (
                        <tr key={`${rail.network}-${rail.asset}`} className="border-t border-slate-800 align-top text-slate-200">
                          <td className="py-3 pr-4">
                            <p className="font-medium text-white">{rail.label}</p>
                            <p className="mt-0.5 text-[10px] uppercase tracking-[.12em] text-slate-500">{rail.network} · {rail.asset}</p>
                          </td>
                          <td className="py-3 pr-4">
                            <p className="font-medium text-white">{rail.hot.balance == null ? '—' : moneyAsset(rail.hot.balance, rail.asset)}</p>
                            <p className="mt-0.5 font-mono text-[10px] text-slate-500" title={rail.hot.address ?? undefined}>{maskAddress(rail.hot.address)}</p>
                          </td>
                          <td className="py-3 pr-4">
                            <p className="font-medium text-white">{rail.cold.balance == null ? '—' : moneyAsset(rail.cold.balance, rail.asset)}</p>
                            <p className="mt-0.5 font-mono text-[10px] text-slate-500" title={rail.cold.address ?? undefined}>{maskAddress(rail.cold.address)}</p>
                          </td>
                          <td className="py-3 pr-4 font-medium text-white">{rail.total == null ? '—' : moneyAsset(rail.total, rail.asset)}</td>
                          <td className="py-3">
                            <span className={`rounded-full px-2.5 py-1 text-xs ${health.className}`}>{health.label}</span>
                            {rail.error && <p className="mt-1 max-w-[220px] text-[10px] leading-4 text-red-200/80">{rail.error}</p>}
                          </td>
                        </tr>
                      )
                    })}
                    {railHealth.isLoading && (
                      <tr><td colSpan={5} className="py-6 text-center text-slate-500">Loading Crypto Chief balances…</td></tr>
                    )}
                    {!railHealth.isLoading && (railHealthData?.rails.length ?? 0) === 0 && (
                      <tr><td colSpan={5} className="py-6 text-center text-slate-500">No rail balances returned.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-[.16em] text-slate-500">Settlement coverage</h3>
              <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-4">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-sm font-medium text-white">Next 7 days</p>
                  <span className={`rounded-full px-2.5 py-1 text-[11px] ${hotCoverageBadge.className}`}>{hotCoverageBadge.label}</span>
                </div>
                <p className="mt-2 text-xl font-semibold text-white">{investments.isLoading ? '…' : money(maturityBuckets.due7d)}</p>
                <p className="mt-1 text-xs text-slate-400">
                  {count(maturityBuckets.count7d)} maturit{maturityBuckets.count7d === 1 ? 'y' : 'ies'} · hot wallet covers {coveragePercent(hotCoverage)}
                </p>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-4">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-sm font-medium text-white">Next 30 days</p>
                  <span className={`rounded-full px-2.5 py-1 text-[11px] ${totalCoverageBadge.className}`}>{totalCoverageBadge.label}</span>
                </div>
                <p className="mt-2 text-xl font-semibold text-white">{investments.isLoading ? '…' : money(maturityBuckets.due30d)}</p>
                <p className="mt-1 text-xs text-slate-400">
                  {count(maturityBuckets.count30d)} maturit{maturityBuckets.count30d === 1 ? 'y' : 'ies'} · total reserve covers {coveragePercent(totalCoverage)}
                </p>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-4">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-sm font-medium text-white">Unmatched sweeps</p>
                  <span className={`rounded-full px-2.5 py-1 text-[11px] ${openSweeps.length ? 'bg-amber-400/10 text-amber-300' : 'bg-emerald-400/10 text-emerald-300'}`}>
                    {sweeps.isLoading ? 'Loading' : openSweeps.length ? 'Review' : 'Clear'}
                  </span>
                </div>
                <p className="mt-2 text-xl font-semibold text-white">{sweeps.isLoading ? '…' : count(openSweeps.length)}</p>
                <p className="mt-1 text-xs text-slate-400">{sweeps.isLoading ? 'Loading sweep queue' : `${moneyExact(openSweepAmount)} waiting for completion`}</p>
                <Link href="/admin/wallet-sweeps" className="mt-2 inline-block text-xs text-emerald-300 underline underline-offset-2">Review sweep queue</Link>
              </div>
              {maturityBuckets.overdueCount > 0 && (
                <p className="rounded-xl border border-red-400/20 bg-red-400/5 p-3 text-xs text-red-200">
                  {count(maturityBuckets.overdueCount)} overdue maturit{maturityBuckets.overdueCount === 1 ? 'y' : 'ies'} worth {money(maturityBuckets.overdue)} need review.
                </p>
              )}
            </div>
          </div>

          <p className="mt-4 text-xs leading-5 text-slate-500">
            Coverage uses the hot wallet for 7-day maturities and hot + cold for 30-day maturities. Overdue contracts are excluded
            from the forward buckets and shown separately. Cold wallets are reserves, not automatic payout sources.
          </p>
        </SectionCard>
      </div>

      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Link href="/admin/deposits" className="rounded-xl border border-slate-800 bg-slate-900/40 p-4 text-sm text-slate-300 hover:border-emerald-400/40">
          <p className="flex items-center gap-2 font-medium text-white"><ArrowDownToLine size={16} />Deposits</p>
          <p className="mt-1 text-xs text-slate-400">Record and review collections.</p>
        </Link>
        <Link href="/admin/disbursements" className="rounded-xl border border-slate-800 bg-slate-900/40 p-4 text-sm text-slate-300 hover:border-emerald-400/40">
          <p className="flex items-center gap-2 font-medium text-white"><Banknote size={16} />Disbursements</p>
          <p className="mt-1 text-xs text-slate-400">Record payouts and track settlement.</p>
        </Link>
        <Link href="/admin/channels" className="rounded-xl border border-slate-800 bg-slate-900/40 p-4 text-sm text-slate-300 hover:border-emerald-400/40">
          <p className="flex items-center gap-2 font-medium text-white"><Network size={16} />Money Channels</p>
          <p className="mt-1 text-xs text-slate-400">Add or pause bank, OTC, and cash routes.</p>
        </Link>
        <Link href="/admin/accruals" className="rounded-xl border border-slate-800 bg-slate-900/40 p-4 text-sm text-slate-300 hover:border-emerald-400/40">
          <p className="flex items-center gap-2 font-medium text-white"><CalendarClock size={16} />Accruals & Maturity</p>
          <p className="mt-1 text-xs text-slate-400">See per-plan accruals and maturities.</p>
        </Link>
      </div>
    </AdminShell>
  )
}

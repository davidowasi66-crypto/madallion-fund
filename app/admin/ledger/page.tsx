'use client'

import { useEffect, useMemo, useState } from 'react'
import useSWR from 'swr'
import { AdminShell, Metric, SectionCard } from '@/components/admin-shell'
import { ReportTable } from '@/components/admin-report-table'
import { ArrowUpRight, BookOpen, CalendarDays, CircleAlert, Landmark, Scale, TrendingDown, TrendingUp } from 'lucide-react'
import { xanoAdminDashboard, xanoAdminPending, xanoLedgerDashboard, getFirstValue } from '@/lib/xano-client'
import { getAdminReconciliation, reportBoolean, reportNumber, reportRows } from '@/lib/admin-reports-api'
import { getLedgerTrialBalance } from '@/lib/xano-ledger'

const money = (value: number | undefined) => (value == null ? '—' : `${Math.round(value).toLocaleString('en-US')} USDT`)
const countLabel = (value: number | undefined) => (value == null ? '—' : value.toLocaleString('en-US'))
const display = (value: unknown) => (value == null || value === '' ? '—' : String(value))

export default function AdminDashboardPage() {
  const [loading, setLoading] = useState(true)
  const [dashboard, setDashboard] = useState<any>(null)
  const [ledger, setLedger] = useState<any>(null)
  const trial = useSWR('ledger-trial-balance', () => getLedgerTrialBalance(), { revalidateOnFocus: false })
  const recon = useSWR('ledger-reconciliation', () => getAdminReconciliation(), { revalidateOnFocus: false })

  useEffect(() => {
    let mounted = true

    async function load() {
      const [adminRes, ledgerRes] = await Promise.all([
        xanoAdminDashboard().catch(() => null),
        xanoLedgerDashboard().catch(() => null),
      ])

      if (!mounted) return

      setDashboard(adminRes)
      setLedger(ledgerRes)
      setLoading(false)
    }

    load()
    return () => { mounted = false }
  }, [])

  const adminSummary = useMemo(() => {
    const payload = dashboard?.summary ?? dashboard?.data ?? dashboard ?? {}
    return {
      totalValue: getFirstValue(payload, ['total_value', 'portfolio_value', 'net_balance', 'balance']) ?? null,
      reserve: getFirstValue(payload, ['reserve_surplus_ratio', 'reserveSurplusRatio']) ?? null,
      queued: getFirstValue(payload, ['pending_count', 'pending', 'queue_count']) ?? null,
      pnl: getFirstValue(payload, ['pnl', 'profit_loss']) ?? null,
    }
  }, [dashboard])

  const ledgerSummary = useMemo(() => {
    const payload = ledger?.summary ?? ledger?.data ?? ledger ?? {}
    return {
      netBalance: getFirstValue(payload, ['net_balance', 'netBalance']) ?? null,
      pendingMovement: getFirstValue(payload, ['pending_movement', 'pendingMovement']) ?? null,
      investorInflows: getFirstValue(payload, ['inflows', 'investor_inflows']) ?? null,
      investorOutflows: getFirstValue(payload, ['outflows', 'investor_outflows']) ?? null,
    }
  }, [ledger])

  const trialBalanced = reportBoolean(trial.data, ['is_balanced', 'balanced'])
  const trialDebits = reportNumber(trial.data, ['sum_debits', 'debits', 'total_debits'])
  const trialCredits = reportNumber(trial.data, ['sum_credits', 'credits', 'total_credits'])
  const trialDelta = reportNumber(trial.data, ['delta', 'difference'])
  const trialRows = reportRows(trial.data, ['accounts', 'items', 'rows'])
  const reconMatched = reportNumber(recon.data, ['matched', 'matched_count'])
  const reconUnmatched = reportNumber(recon.data, ['unmatched', 'unmatched_count'])
  const reconVariance = reportNumber(recon.data, ['difference', 'variance', 'delta'])
  const reconRows = reportRows(recon.data, ['items', 'rows', 'unmatched'])

  return (
    <AdminShell eyebrow="Treasury control room" title="Treasury overview">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-sm text-slate-400">Portfolio health</p>
          <h2 className="mt-2 text-3xl font-semibold text-white">{loading ? 'Loading…' : display(adminSummary.totalValue)}</h2>
        </div>
        <div className="inline-flex items-center gap-2 rounded-xl border border-emerald-500/20 bg-emerald-500/5 px-3 py-2 text-sm text-emerald-300">
          <TrendingUp size={14} /> Reserve surplus {display(adminSummary.reserve)}
        </div>
      </div>

      <div className="mt-6 grid gap-4 md:grid-cols-4">
        <Metric label="Net balance" value={loading ? '…' : display(ledgerSummary.netBalance)} detail="Across all wallets" tone="good" icon={Landmark} />
        <Metric label="Pending movement" value={loading ? '…' : display(ledgerSummary.pendingMovement)} detail="Awaiting settlement" tone="warn" icon={CircleAlert} />
        <Metric label="Investor inflows" value={loading ? '…' : display(ledgerSummary.investorInflows)} detail="This month" icon={TrendingUp} />
        <Metric label="Investor outflows" value={loading ? '…' : display(ledgerSummary.investorOutflows)} detail="This month" icon={TrendingDown} />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <SectionCard title="Trial balance" action={trial.isLoading ? 'Loading' : trial.data ? 'Live ledger data' : 'Unavailable'} icon={Scale}>
          <div className="mb-4 flex flex-wrap gap-3 text-sm text-slate-300">
            <span className={trialBalanced === false ? 'text-red-300' : trialBalanced ? 'text-emerald-300' : 'text-slate-400'}>
              {trialBalanced == null ? 'Status unavailable' : trialBalanced ? 'Balanced' : 'Out of balance'}
            </span>
            <span>Debits {money(trialDebits)}</span>
            <span>Credits {money(trialCredits)}</span>
            <span>Delta {money(trialDelta)}</span>
          </div>
          <ReportTable rows={trialRows} empty="No trial-balance rows returned." maxColumns={6} />
        </SectionCard>

        <SectionCard title="Reconciliation" action={recon.isLoading ? 'Loading' : recon.data ? 'Live ledger data' : 'Unavailable'} icon={Landmark}>
          <div className="mb-4 flex flex-wrap gap-3 text-sm text-slate-300">
            <span>Matched {countLabel(reconMatched)}</span>
            <span className={reconUnmatched ? 'text-amber-300' : 'text-emerald-300'}>Unmatched {countLabel(reconUnmatched)}</span>
            <span>Variance {money(reconVariance)}</span>
          </div>
          <ReportTable rows={reconRows} empty="No reconciliation rows returned." maxColumns={6} />
        </SectionCard>
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-[1.2fr_0.8fr]">
        <SectionCard title="Accruals" action={loading ? 'Loading' : 'Live ledger data'} icon={CalendarDays}>
          {loading ? (
            <p className="text-sm text-slate-400">Loading accrual data…</p>
          ) : (
            <div className="rounded-lg border border-slate-800 bg-slate-900/40 p-4 text-sm text-slate-400">
              <p className="font-medium text-slate-200">No accrual rows returned by the ledger.</p>
              <p className="mt-1">Open <a href="/admin/analytics" className="text-emerald-300 underline underline-offset-2">Analytics</a> for the full accrual report.</p>
            </div>
          )}
        </SectionCard>

        <SectionCard title="Operational notes" action="Attention" icon={BookOpen}>
          <div className="space-y-4 text-sm text-slate-300">
            <div className="flex items-start gap-3 rounded-lg border border-slate-800 bg-slate-900/40 p-3">
              <CircleAlert size={16} className="mt-0.5 text-amber-300" />
              <div>
                <p className="font-medium text-white">{loading ? 'Loading queue…' : `${display(adminSummary.queued)} pending approvals`}</p>
                <p className="mt-1 text-slate-400">Admin and treasury review queue is live.</p>
              </div>
            </div>
            <div className="flex items-start gap-3 rounded-lg border border-slate-800 bg-slate-900/40 p-3">
              <CalendarDays size={16} className="mt-0.5 text-emerald-300" />
              <div>
                <p className="font-medium text-white">Daily P&amp;L</p>
                <p className="mt-1 text-slate-400">Projected run-rate: {display(adminSummary.pnl)}</p>
              </div>
            </div>
            <div className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-900/40 p-3 text-slate-300">
              <span>Live queue</span>
              <span className="font-medium text-white">{loading ? '…' : display(adminSummary.queued)}</span>
            </div>
          </div>
        </SectionCard>
      </div>

      <div className="mt-6 flex items-center gap-2 text-sm text-slate-400">
        <ArrowUpRight size={14} className="text-emerald-300" />
        {loading ? 'Fetching live ledger metrics…' : dashboard || ledger ? 'Live ledger metrics connected.' : 'Ledger metrics unavailable.'}
      </div>
    </AdminShell>
  )
}

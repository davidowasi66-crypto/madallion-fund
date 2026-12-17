'use client'

import useSWR from 'swr'
import Link from 'next/link'
import { AlertTriangle, ArrowDownToLine, ArrowUpFromLine, Landmark, RefreshCw, ShieldAlert } from 'lucide-react'
import { AdminShell, Metric, SectionCard } from '@/components/admin-shell'
import { getReconciliation, type ReconciliationResult } from '@/lib/payment-operations-api'

function money(value: unknown, currency = 'USDT') {
  const amount = Number(value)
  return Number.isFinite(amount) ? `${(amount / 100).toLocaleString('en-US')} ${currency}` : '—'
}

function dateLabel(value: unknown) {
  const date = new Date(String(value ?? ''))
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString()
}

function Rows({ rows, currency, empty, actionHref, actionLabel = 'Open' }: { rows?: Record<string, any>[]; currency?: string; empty: string; actionHref?: (row: Record<string, any>) => string; actionLabel?: string }) {
  if (!rows?.length) return <p className="py-6 text-sm text-slate-500">{empty}</p>
  return (
    <div className="overflow-x-auto">
      <table className="min-w-full text-left text-sm">
        <thead><tr className="text-slate-400"><th className="pb-3 pr-4">Reference</th><th className="pb-3 pr-4">Amount</th><th className="pb-3 pr-4">Status</th><th className="pb-3 pr-4">Created</th>{actionHref ? <th className="pb-3">Action</th> : null}</tr></thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={`${row.id ?? row.reference ?? index}`} className="border-t border-slate-800 text-slate-200">
              <td className="py-3 pr-4 font-mono text-xs text-emerald-300">{row.reference ?? row.account_number ?? row.id ?? '—'}</td>
              <td className="py-3 pr-4 text-xs">{money(row.amount ?? row.balance, row.currency ?? currency)}</td>
              <td className="py-3 pr-4 text-xs">{row.status ?? row.asset ?? '—'}</td>
              <td className="py-3 pr-4 text-xs text-slate-400">{dateLabel(row.created_at ?? row.settled_at)}</td>
              {actionHref ? <td className="py-3 text-xs"><Link href={actionHref(row)} className="font-semibold text-emerald-300">{actionLabel}</Link></td> : null}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export default function ReconciliationPage() {
  const { data, error, isLoading, mutate } = useSWR<ReconciliationResult | null>('admin-payment-reconciliation', getReconciliation)
  const counts = data?.counts ?? {}
  const total = Object.values(counts).reduce((sum, value) => sum + Number(value || 0), 0)

  return (
    <AdminShell eyebrow="Money controls" title="Reconciliation">
      <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
        <p className="max-w-2xl text-sm leading-6 text-slate-400">
          Exceptions that need an operator: stale deposits, stale withdrawals, settled payouts without a reference, active
          payment points without an address, and rejected on-chain checks.
        </p>
        <button onClick={() => void mutate()} className="inline-flex items-center gap-2 rounded-lg border border-slate-700 px-4 py-2.5 text-sm text-slate-200">
          <RefreshCw size={15} /> Refresh
        </button>
      </div>

      <div className="mt-6 grid gap-4 md:grid-cols-4">
        <Metric label="Open exceptions" value={isLoading ? '…' : String(total)} detail="Across all checks" tone={total ? 'warn' : 'good'} icon={AlertTriangle} />
        <Metric label="Stale deposits" value={isLoading ? '…' : String(counts.stale_deposits ?? 0)} detail="Pending over 24h" icon={ArrowDownToLine} />
        <Metric label="Stale withdrawals" value={isLoading ? '…' : String(counts.stale_withdrawals ?? 0)} detail="Pending over 24h" icon={ArrowUpFromLine} />
        <Metric label="Missing addresses" value={isLoading ? '…' : String(counts.missing_addresses ?? 0)} detail="Active points with no wallet" icon={Landmark} />
      </div>

      {error && <div role="alert" className="mt-5 rounded-lg border border-red-400/20 bg-red-400/5 p-3 text-sm text-red-200">Unable to load reconciliation: {error.message}</div>}

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <SectionCard title="Stale deposits" action={`${counts.stale_deposits ?? 0} rows`} icon={ArrowDownToLine}>
          <Rows rows={data?.stale_deposits} empty="No stale deposits." actionHref={(row) => `/admin/deposits?reference=${encodeURIComponent(String(row.reference ?? row.id ?? ""))}`} />
          <Link href="/admin/deposits" className="mt-3 inline-block text-xs font-semibold text-emerald-300">Open deposits →</Link>
        </SectionCard>
        <SectionCard title="Stale withdrawals" action={`${counts.stale_withdrawals ?? 0} rows`} icon={ArrowUpFromLine}>
          <Rows rows={data?.stale_withdrawals} empty="No stale withdrawals." actionHref={(row) => `/admin/withdrawals?reference=${encodeURIComponent(String(row.reference ?? row.id ?? ""))}`} />
          <Link href="/admin/withdrawals" className="mt-3 inline-block text-xs font-semibold text-emerald-300">Open withdrawals →</Link>
        </SectionCard>
        <SectionCard title="Settled without payout reference" action={`${counts.missing_payout_refs ?? 0} rows`} icon={ShieldAlert}>
          <Rows rows={data?.missing_payout_refs} empty="Every settled withdrawal has a payout reference." actionHref={(row) => `/admin/withdrawals?reference=${encodeURIComponent(String(row.reference ?? row.id ?? ""))}`} />
        </SectionCard>
        <SectionCard title="Active points without address" action={`${counts.missing_addresses ?? 0} rows`} icon={Landmark}>
          <Rows rows={data?.missing_addresses} empty="Every active payment point has an address." actionHref={() => "/admin/payment-points"} />
          <Link href="/admin/payment-points" className="mt-3 inline-block text-xs font-semibold text-emerald-300">Open payment points →</Link>
        </SectionCard>
      </div>

      <div className="mt-6">
        <SectionCard title="Recent payment exceptions" action={`${counts.payment_exceptions ?? 0} events`} icon={AlertTriangle}>
          <Rows rows={data?.payment_exceptions} empty="No rejected or exception events in the last 30 days." actionHref={() => "/admin/payment-events"} />
          <Link href="/admin/payment-events" className="mt-3 inline-block text-xs font-semibold text-emerald-300">Open payment events →</Link>
        </SectionCard>
      </div>
    </AdminShell>
  )
}

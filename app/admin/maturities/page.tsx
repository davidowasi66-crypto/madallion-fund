'use client'

import Link from 'next/link'
import useSWR from 'swr'
import { useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  Bell,
  CalendarClock,
  CheckCircle2,
  CircleDollarSign,
  ClipboardCheck,
  Clock3,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react'
import { AdminShell, Metric, SectionCard } from '@/components/admin-shell'
import { MaturityPayoutActions, StageTrail } from '@/components/maturity-payout-actions'
import { getAdminInvestments, getAdminPending } from '@/lib/xano-admin'
import { getMaturityLedgerTransactions, notifyMaturityPayout } from '@/lib/maturity-payout-api'
import { buildMaturityRow, type MaturityRow } from '@/lib/maturity-payout-model'

const naira = new Intl.NumberFormat('en-NG', { style: 'currency', currency: 'NGN', maximumFractionDigits: 0 })
const lagosDate = new Intl.DateTimeFormat('en-NG', { dateStyle: 'medium', timeZone: 'Africa/Lagos' })

const money = (value: number) => naira.format(Number.isFinite(value) ? value : 0)
const date = (value: number | null) => (value ? lagosDate.format(new Date(value)) : '—')

export default function MaturityPayoutsPage() {
  const investments = useSWR('admin-maturity-investments', () => getAdminInvestments({ per_page: 100 }), { revalidateOnFocus: false })
  const pending = useSWR('admin-maturity-pending', () => getAdminPending({ p_kind: 'withdrawals', per_page: 100 }), { revalidateOnFocus: false })
  const ledger = useSWR('admin-maturity-ledger', getMaturityLedgerTransactions, { revalidateOnFocus: false })
  const [now, setNow] = useState<number | null>(null)
  const [windowDays, setWindowDays] = useState<'7' | '14' | '30' | '90' | 'all'>('30')
  const [view, setView] = useState<'queue' | 'exceptions'>('queue')
  const [bulkBusy, setBulkBusy] = useState(false)
  const [bulkMessage, setBulkMessage] = useState('')
  const [notified, setNotified] = useState<Set<string>>(new Set())

  useEffect(() => {
    setNow(Date.now())
  }, [])

  const refresh = async () => {
    await Promise.all([investments.mutate(), pending.mutate(), ledger.mutate()])
  }

  const rows = useMemo<MaturityRow[]>(() => {
    const pendingRows = pending.data?.items ?? []
    const ledgerRows = ledger.data ?? null
    return (investments.data?.items ?? [])
      .map((investment) => buildMaturityRow(investment, pendingRows, ledgerRows, now))
      .sort((a, b) => (a.maturity ?? Number.MAX_SAFE_INTEGER) - (b.maturity ?? Number.MAX_SAFE_INTEGER))
  }, [investments.data, pending.data, ledger.data, now])

  const limit = windowDays === 'all' ? null : Number(windowDays)
  const queueRows = useMemo(
    () =>
      rows.filter((row) => {
        if (row.stage === 'paid') return false
        if (limit == null) return true
        return row.days != null && row.days <= limit
      }),
    [rows, limit],
  )
  const exceptionRows = rows.filter((row) => row.stage === 'exception' || Boolean(row.exception))
  const dueSoon = rows.filter((row) => row.days != null && row.days >= 0 && row.days <= 14 && row.stage !== 'paid')
  const pendingCount = rows.filter((row) => row.stage === 'pending-review').length
  const approvedCount = rows.filter((row) => row.stage === 'approved').length
  const paidCount = rows.filter((row) => row.stage === 'paid').length
  const estimated = rows.filter((row) => row.stage !== 'paid').reduce((sum, row) => sum + row.amount, 0)
  const error = investments.error ?? pending.error ?? ledger.error

  async function notifyDue() {
    const targets = dueSoon.filter((row) => row.userId != null && !notified.has(String(row.investment.id)))
    if (!targets.length) {
      setBulkMessage('No un-notified members are due in the next 14 days.')
      return
    }
    setBulkBusy(true)
    setBulkMessage('')
    let sent = 0
    try {
      for (const row of targets) {
        const result = await notifyMaturityPayout({
          userId: row.userId!,
          investmentId: row.investment.id,
          amount: row.amount,
          maturityAt: row.maturity,
          planName: row.investment.plan?.name,
        })
        if (result && result.success !== false) {
          sent += 1
          setNotified((current) => new Set(current).add(String(row.investment.id)))
        }
      }
      setBulkMessage(`Sent ${sent} maturity notice${sent === 1 ? '' : 's'}.`)
    } catch (cause) {
      setBulkMessage(cause instanceof Error ? cause.message : 'Unable to send maturity notices.')
    } finally {
      setBulkBusy(false)
    }
  }

  return (
    <AdminShell eyebrow="Treasury controls" title="Maturity payouts">
      <p className="max-w-3xl text-sm leading-6 text-slate-400">
        Flag contracts approaching maturity, notify members, prepare a payout record for review, then approve and mark it paid.
        Money moves only after the human approval step.
      </p>

      <div className="mt-5">
        <SectionCard title="Scheduled maturity notices" action="Daily 08:00 Africa/Lagos" icon={Clock3}>
          <p className="max-w-3xl text-xs leading-5 text-slate-400">
            Vercel Schedules runs <code className="text-slate-300">maturity-notices</code> at 08:00 Africa/Lagos daily. It sends
            notices at 14, 7, 3, 1 and 0 days, or the milestones in
            <code className="text-slate-300">MATURITY_NOTICE_MILESTONES</code>. Use the manual Notify buttons if you need to
            send outside that schedule.
          </p>
        </SectionCard>
      </div>

      <div className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-5">
        <Metric label="Due in 14 days" value={String(dueSoon.length)} detail="Flagged for follow-up" tone="warn" icon={CalendarClock} />
        <Metric label="Pending review" value={String(pendingCount)} detail="Awaiting approval" tone="warn" icon={ClipboardCheck} />
        <Metric label="Approved" value={String(approvedCount)} detail="Ready for payment" icon={ShieldCheck} />
        <Metric label="Paid" value={String(paidCount)} detail="Matched to ledger" tone="good" icon={CheckCircle2} />
        <Metric label="Estimated payout" value={money(estimated)} detail="Principal + accrued, unpaid" icon={CircleDollarSign} />
      </div>

      {error && (
        <p role="alert" className="mt-5 rounded-lg border border-red-400/20 bg-red-400/5 p-3 text-sm text-red-200">
          Unable to load maturity data: {error.message}
        </p>
      )}

      <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2 text-xs text-slate-400">
            Window
            <select value={windowDays} onChange={(event) => setWindowDays(event.target.value as typeof windowDays)} className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-200">
              <option value="7">Next 7 days</option>
              <option value="14">Next 14 days</option>
              <option value="30">Next 30 days</option>
              <option value="90">Next 90 days</option>
              <option value="all">All open</option>
            </select>
          </label>
          <div className="flex rounded-lg border border-slate-700 p-1" role="tablist" aria-label="Maturity view">
            <button type="button" role="tab" aria-selected={view === 'queue'} onClick={() => setView('queue')} className={`rounded-md px-3 py-1.5 text-xs ${view === 'queue' ? 'bg-slate-800 text-white' : 'text-slate-400'}`}>Payout queue</button>
            <button type="button" role="tab" aria-selected={view === 'exceptions'} onClick={() => setView('exceptions')} className={`rounded-md px-3 py-1.5 text-xs ${view === 'exceptions' ? 'bg-red-400/15 text-red-200' : 'text-slate-400'}`}>Exceptions ({exceptionRows.length})</button>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => void notifyDue()} disabled={bulkBusy} className="inline-flex items-center gap-2 rounded-lg border border-slate-700 px-3 py-2 text-xs font-semibold text-slate-200 disabled:opacity-50">
            <Bell size={14} aria-hidden="true" /> {bulkBusy ? 'Sending…' : 'Notify due members'}
          </button>
          <button type="button" onClick={() => void refresh()} className="inline-flex items-center gap-2 rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-300">
            <RefreshCw size={14} aria-hidden="true" /> Refresh
          </button>
          <Link href="/admin/approvals" className="inline-flex items-center gap-2 rounded-lg bg-emerald-400/15 px-3 py-2 text-xs font-semibold text-emerald-300">
            <ClipboardCheck size={14} aria-hidden="true" /> Approvals
          </Link>
        </div>
      </div>
      {bulkMessage && <p role="status" className="mt-3 text-xs text-emerald-300">{bulkMessage}</p>}

      <div className="mt-5">
        <SectionCard
          title={view === 'queue' ? 'Maturity payout queue' : 'Exception queue'}
          action={investments.isLoading || pending.isLoading ? 'Loading' : `${view === 'queue' ? queueRows.length : exceptionRows.length} rows`}
          icon={view === 'queue' ? CalendarClock : AlertTriangle}
        >
          {view === 'queue' && (
            <p className="mb-4 max-w-3xl text-xs leading-5 text-slate-400">
              Flagged rows are within the selected window. Prepare creates a pending withdrawal; approve and mark paid are recorded through the unified approval service.
            </p>
          )}
          {view === 'exceptions' && (
            <p className="mb-4 max-w-3xl text-xs leading-5 text-amber-200/80">
              These need attention before a payout can be approved: missing member or maturity data, failed transfers, or a matured contract with no payout record.
            </p>
          )}
          <div className="overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead>
                <tr className="text-slate-400">
                  <th className="pb-3 pr-4">Member</th>
                  <th className="pb-3 pr-4">Plan</th>
                  <th className="pb-3 pr-4">Maturity</th>
                  <th className="pb-3 pr-4">Payout</th>
                  <th className="pb-3 pr-4">Trail</th>
                  {view === 'exceptions' && <th className="pb-3 pr-4">Exception</th>}
                  <th className="pb-3">Action</th>
                </tr>
              </thead>
              <tbody>
                {(view === 'queue' ? queueRows : exceptionRows).map((row) => (
                  <tr key={String(row.investment.id)} className="border-t border-slate-800 align-top text-slate-200">
                    <td className="py-3 pr-4">
                      <p className="font-medium text-white">{row.investment.user?.name ?? row.investment.user?.email ?? 'Unknown member'}</p>
                      <p className="mt-0.5 text-[10px] text-slate-500">ID {row.userId ?? 'missing'}</p>
                    </td>
                    <td className="py-3 pr-4">{row.investment.plan?.name ?? 'Unassigned plan'}</td>
                    <td className="py-3 pr-4">
                      <p>{date(row.maturity)}</p>
                      <p className={`mt-0.5 text-[10px] ${row.days != null && row.days < 0 ? 'text-red-300' : row.days != null && row.days <= 14 ? 'text-amber-200' : 'text-slate-500'}`}>
                        {row.days == null ? 'Date missing' : row.days < 0 ? `${Math.abs(row.days)}d overdue` : `${row.days}d left`}
                      </p>
                    </td>
                    <td className="py-3 pr-4 font-medium text-white">{money(row.amount)}</td>
                    <td className="py-3 pr-4"><StageTrail stage={row.stage} /></td>
                    {view === 'exceptions' && <td className="py-3 pr-4 text-[11px] text-red-200">{row.exception || 'Needs review'}</td>}
                    <td className="py-3"><MaturityPayoutActions row={row} onRefresh={refresh} /></td>
                  </tr>
                ))}
                {!investments.isLoading && !pending.isLoading && (view === 'queue' ? queueRows : exceptionRows).length === 0 && (
                  <tr>
                    <td colSpan={view === 'exceptions' ? 7 : 6} className="py-8 text-center text-slate-500">
                      <CheckCircle2 size={20} className="mx-auto mb-2 text-emerald-400/60" />
                      {view === 'queue' ? 'No maturities in this window.' : 'No exceptions in the maturity queue.'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </SectionCard>
      </div>
    </AdminShell>
  )
}

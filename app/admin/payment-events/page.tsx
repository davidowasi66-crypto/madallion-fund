'use client'

import { useState } from 'react'
import useSWR from 'swr'
import { AlertTriangle, CheckCircle2, RefreshCw, Search, ShieldCheck, Webhook } from 'lucide-react'
import { AdminShell, Metric, SectionCard } from '@/components/admin-shell'
import { AssetIcon } from '@/components/brand-mark'
import {
  listPaymentEvents,
  verifyDeposit,
  type DepositVerificationResult,
  type PaymentEventRecord,
} from '@/lib/payment-operations-api'
import { broadcastTelegramProof } from '@/lib/telegram-client'

function dateLabel(value?: number | null) {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString()
}

function statusClass(status: string) {
  if (status === 'verified' || status === 'matched') return 'bg-emerald-400/10 text-emerald-300'
  if (status === 'rejected' || status === 'failed') return 'bg-red-400/10 text-red-300'
  if (status === 'exception') return 'bg-amber-400/10 text-amber-300'
  return 'bg-slate-500/10 text-slate-300'
}

export default function PaymentEventsPage() {
  const [eventType, setEventType] = useState('')
  const [status, setStatus] = useState('')
  const [search, setSearch] = useState('')
  const [reference, setReference] = useState('')
  const [verifying, setVerifying] = useState(false)
  const [verification, setVerification] = useState<DepositVerificationResult | null>(null)
  const [failure, setFailure] = useState('')
  const key = ['admin-payment-events', eventType, status, search] as const
  const { data, error, isLoading, mutate } = useSWR<PaymentEventRecord[] | null>(key, () => listPaymentEvents({ event_type: eventType || undefined, status: status || undefined, search: search || undefined }))

  const events = data ?? []
  const verified = events.filter((event) => event.status === 'verified' || event.status === 'matched').length
  const exceptions = events.filter((event) => event.status === 'rejected' || event.status === 'exception' || event.status === 'failed').length

  async function runVerification(event: React.FormEvent) {
    event.preventDefault()
    if (!reference.trim()) return
    setVerifying(true)
    setVerification(null)
    setFailure('')
    try {
      const result = await verifyDeposit(reference.trim())
      setVerification(result)
      await mutate()
      if (result.credited && !result.already_processed) {
        const amount = Number(result.amount ?? result.value_coin ?? 0)
        await broadcastTelegramProof({
          kind: 'deposit',
          amount,
          asset: result.asset ?? 'USDT',
          network: result.network ?? '',
          reference: reference.trim(),
          plansUrl: `${window.location.origin}/plans`,
        })
      }
    } catch (cause) {
      setFailure(cause instanceof Error ? cause.message : 'Unable to verify this deposit.')
    } finally {
      setVerifying(false)
    }
  }

  return (
    <AdminShell eyebrow="Money controls" title="Payment Events">
      <p className="max-w-2xl text-sm leading-6 text-slate-400">
        Every webhook, on-chain verification, and reconciliation result is recorded here. Verify a deposit reference against
        the public chain for TRC20 and EVM networks. Solana is recorded for manual review.
      </p>

      <div className="mt-6 grid gap-4 md:grid-cols-3">
        <Metric label="Events" value={String(events.length)} detail="Latest payment activity" tone="good" icon={Webhook} />
        <Metric label="Verified" value={String(verified)} detail="Matched to the ledger" icon={CheckCircle2} />
        <Metric label="Exceptions" value={String(exceptions)} detail="Need review" tone="warn" icon={AlertTriangle} />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
        <SectionCard title="Event log" action={isLoading ? 'Loading' : `${events.length} events`} icon={Webhook}>
          <div className="mb-4 grid gap-3 sm:grid-cols-3">
            <label className="block text-xs font-semibold text-slate-400">
              Type
              <select value={eventType} onChange={(event) => setEventType(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white">
                <option value="">All</option>
                <option value="onchain_verification">On-chain verification</option>
                <option value="webhook">Webhook</option>
                <option value="reconciliation">Reconciliation</option>
                <option value="payout">Payout</option>
              </select>
            </label>
            <label className="block text-xs font-semibold text-slate-400">
              Status
              <select value={status} onChange={(event) => setStatus(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white">
                <option value="">All</option>
                <option value="verified">Verified</option>
                <option value="rejected">Rejected</option>
                <option value="exception">Exception</option>
                <option value="failed">Failed</option>
              </select>
            </label>
            <label className="block text-xs font-semibold text-slate-400">
              Search
              <span className="relative mt-1 block">
                <Search size={14} className="absolute left-3 top-3 text-slate-500" />
                <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Reference or hash" className="w-full rounded-lg border border-slate-700 bg-slate-900 py-2 pl-9 pr-3 text-sm text-white" />
              </span>
            </label>
          </div>

          {error && <p role="alert" className="mb-4 rounded-lg border border-red-400/20 bg-red-400/5 p-3 text-sm text-red-200">Unable to load events: {error.message}</p>}

          <div className="overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead>
                <tr className="text-slate-400">
                  <th className="pb-3 pr-4">Time</th>
                  <th className="pb-3 pr-4">Type</th>
                  <th className="pb-3 pr-4">Reference</th>
                  <th className="pb-3 pr-4">Network</th>
                  <th className="pb-3 pr-4">Amount</th>
                  <th className="pb-3 pr-4">Status</th>
                  <th className="pb-3">Message</th>
                </tr>
              </thead>
              <tbody>
                {events.map((event) => (
                  <tr key={event.id} className="border-t border-slate-800 text-slate-200">
                    <td className="py-3 pr-4 text-xs text-slate-400">{dateLabel(event.created_at)}</td>
                    <td className="py-3 pr-4 text-xs">{event.event_type}</td>
                    <td className="py-3 pr-4 font-mono text-xs text-emerald-300">{event.reference || '—'}</td>
                    <td className="py-3 pr-4 text-xs">
                      <span className="inline-flex items-center gap-1.5">
                        <AssetIcon symbol={event.network || event.asset || ''} size={14} />
                        {event.network || '—'}{event.asset ? ` · ${event.asset}` : ''}
                      </span>
                    </td>
                    <td className="py-3 pr-4 text-xs">{event.amount != null ? `${(event.amount / 100).toLocaleString('en-US')} ${event.asset ?? ''}` : '—'}</td>
                    <td className="py-3 pr-4"><span className={`rounded-full px-2.5 py-1 text-[11px] ${statusClass(event.status)}`}>{event.status}</span></td>
                    <td className="py-3 text-xs text-slate-400">{event.message || '—'}</td>
                  </tr>
                ))}
                {!isLoading && events.length === 0 && (
                  <tr><td colSpan={7} className="py-10 text-center text-slate-500">No payment events match this filter.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </SectionCard>

        <SectionCard title="Verify a deposit" action="Public chain check" icon={ShieldCheck}>
          <form onSubmit={runVerification} className="space-y-3">
            <label className="block text-xs font-semibold text-slate-400">
              Deposit reference
              <input value={reference} onChange={(event) => setReference(event.target.value)} placeholder="DEP-…" className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 font-mono text-sm text-white" />
            </label>
            <button type="submit" disabled={verifying || !reference.trim()} className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-400 px-4 py-2.5 text-sm font-semibold text-slate-950 disabled:opacity-60">
              {verifying && <RefreshCw className="animate-spin" size={15} />} {verifying ? 'Checking chain…' : 'Verify deposit'}
            </button>
          </form>

          {failure && <p role="alert" className="mt-4 rounded-lg border border-red-400/20 bg-red-400/5 p-3 text-sm text-red-200">{failure}</p>}
          {verification && (
            <div className={`mt-4 rounded-xl border p-4 text-sm ${verification.verified ? 'border-emerald-400/20 bg-emerald-400/5 text-emerald-100' : 'border-amber-400/20 bg-amber-400/5 text-amber-100'}`}>
              <p className="font-semibold">{verification.verified ? 'Verified on-chain' : 'Not verified'}</p>
              <p className="mt-1 text-xs leading-5">{verification.reason}</p>
              <dl className="mt-3 space-y-1 text-xs">
                <div className="flex justify-between gap-3"><dt>Network</dt><dd>{verification.network || '—'}</dd></div>
                <div className="flex justify-between gap-3"><dt>Amount</dt><dd>{verification.amount_minor != null ? `${(verification.amount_minor / 100).toLocaleString('en-US')} ${verification.asset ?? ''}` : '—'}</dd></div>
                <div className="flex justify-between gap-3"><dt>Confirmations</dt><dd>{verification.confirmations ?? 0} / {verification.required_confirmations ?? 0}</dd></div>
                <div className="flex justify-between gap-3"><dt>Event</dt><dd>#{verification.event_id ?? '—'}</dd></div>
                <div className="flex justify-between gap-3"><dt>Auto-credit</dt><dd>{verification.auto_credit?.credited ? 'Posted to member wallet' : (verification.auto_credit?.reason ?? 'Not applied')}</dd></div>
                {verification.auto_credit?.sweep && <div className="flex justify-between gap-3"><dt>Sweep</dt><dd>Queued #{verification.auto_credit.sweep.id ?? '—'}</dd></div>}
              </dl>
            </div>
          )}
          <p className="mt-4 text-[11px] leading-5 text-slate-500">
            The verifier checks the token contract, recipient address, amount, transaction success, and confirmation count.
            A verified result is recorded in the event log and on the ledger transaction; approval remains a separate admin step.
          </p>
        </SectionCard>
      </div>
    </AdminShell>
  )
}

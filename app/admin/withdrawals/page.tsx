'use client'

import { useEffect, useState } from 'react'
import { ArrowUpFromLine, Banknote, Loader2, Send } from 'lucide-react'
import { AdminShell, SectionCard } from '@/components/admin-shell'
import { ApprovalDecisionForm } from '@/components/approval-decision'
import { OtcRecordForm } from '@/components/otc-record-form'
import { getAdminPending, type AdminPendingResponse } from '@/lib/xano-admin'
import { CsvDownloadButton } from '@/components/csv-download-button'

const money = (v: unknown) => `${Number(v || 0).toLocaleString('en-US', { maximumFractionDigits: 0 })} USDT`

export default function AdminWithdrawalsPage() {
  const [data, setData] = useState<AdminPendingResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)
  const [broadcasting, setBroadcasting] = useState('')
  const [broadcastMessage, setBroadcastMessage] = useState('')
  const [broadcastError, setBroadcastError] = useState('')
  const [manualShareUrl, setManualShareUrl] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')

  useEffect(() => {
    let mounted = true
    setLoading(true)
    getAdminPending({ p_kind: 'withdrawals', per_page: 50 })
      .then((payload) => {
        if (!mounted) return
        setData(payload)
      })
      .catch((cause) => {
        if (!mounted) return
        setError(cause instanceof Error ? cause.message : 'Unable to load withdrawals')
      })
      .finally(() => {
        if (mounted) setLoading(false)
      })
    return () => {
      mounted = false
    }
  }, [refreshKey])

  const rows = data?.items ?? []
  const filteredRows = rows.filter((row) => {
    if (statusFilter === 'all') return true
    const status = String(row.status ?? '').toLowerCase()
    if (statusFilter === 'pending') return status === 'pending'
    if (statusFilter === 'paid') return /paid|completed|settled|success|approved|posted/.test(status)
    if (statusFilter === 'failed') return /failed|rejected|cancelled|canceled/.test(status)
    return true
  })

  async function broadcastWithdrawal(row: (typeof rows)[number]) {
    const id = String(row.id ?? '')
    if (!id) return
    setBroadcasting(id)
    setBroadcastMessage('')
    setBroadcastError('')
    setManualShareUrl('')
    try {
      const verifyUrl = `${window.location.origin}/proof?withdrawal_id=${encodeURIComponent(id)}`
      const member = String(row.user?.name ?? '').trim()
      const maskedMember = member ? `${member.slice(0, 1)}***` : 'Verified member'
      const reference = String(row.reference ?? id)
      const maskedReference = reference.length > 6 ? `${reference.slice(0, 4)}…${reference.slice(-2)}` : `${reference.slice(0, 2)}***`
      const caption = `${maskedMember} · Withdrawal paid · ${money(row.amount)} · ${maskedReference}`
      const amount = Number(row.amount ?? 0)
      if (!(amount > 0)) throw new Error('This withdrawal has no amount to broadcast.')
      const isCrypto = String(row.channel ?? '').toLowerCase() === 'crypto'
      const network = isCrypto ? String(row.partner_name ?? row.network ?? '') : ''
      const response = await fetch('/api/telegram/broadcast', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind: 'withdrawal',
          amount,
          asset: row.currency ?? 'USDT',
          network,
          member: row.user?.name ?? '',
          reference,
          txHash: row.tx_hash ?? row.txid ?? row.transaction_hash ?? '',
          verifyUrl,
          plansUrl: `${window.location.origin}/plans`,
        }),
      })
      const payload = await response.json().catch(() => null)
      if (!response.ok) throw new Error(payload?.error ?? 'Unable to broadcast this withdrawal.')
      if (payload?.mode === 'unconfigured') {
        const shareUrl = `https://t.me/share/url?url=${encodeURIComponent(verifyUrl)}&text=${encodeURIComponent(caption)}`
        setManualShareUrl(shareUrl)
        await navigator.clipboard.writeText(shareUrl).catch(() => {})
        setBroadcastMessage('Telegram bot is not configured. Share link copied; open it below.')
      } else {
        setBroadcastMessage('Withdrawal broadcast to Telegram.')
      }
    } catch (cause) {
      setBroadcastError(cause instanceof Error ? cause.message : 'Unable to broadcast this withdrawal.')
    } finally {
      setBroadcasting('')
    }
  }

  return (
    <AdminShell eyebrow="Admin" title="Withdrawals">
      {error && (
        <p role="alert" className="mb-4 rounded-lg border border-red-400/20 bg-red-400/5 p-3 text-sm text-red-200">
          {error}
        </p>
      )}
      {broadcastMessage && (
        <p role="status" className="mb-4 rounded-lg border border-emerald-400/20 bg-emerald-400/5 p-3 text-sm text-emerald-200">
          {broadcastMessage}
          {manualShareUrl && (
            <a href={manualShareUrl} target="_blank" rel="noreferrer" className="ml-2 font-semibold underline underline-offset-2">
              Open Telegram share
            </a>
          )}
        </p>
      )}
      {broadcastError && (
        <p role="alert" className="mb-4 rounded-lg border border-red-400/20 bg-red-400/5 p-3 text-sm text-red-200">
          {broadcastError}
        </p>
      )}
      <div className="mb-6">
        <SectionCard title="Record OTC or manual payout" action="Creates a pending row" icon={Banknote}>
          <OtcRecordForm kind="withdrawal" onRecorded={() => setRefreshKey((value) => value + 1)} />
        </SectionCard>
      </div>
      <SectionCard title="Pending & recent withdrawals" action={loading ? 'Loading' : `${filteredRows.length} of ${rows.length} rows`} icon={ArrowUpFromLine}>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter withdrawals by status">
            {[['all', 'All'], ['pending', 'Pending'], ['paid', 'Paid'], ['failed', 'Failed']].map(([value, label]) => (
              <button key={value} type="button" onClick={() => setStatusFilter(value)} className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-medium ${statusFilter === value ? 'border-emerald-400/40 bg-emerald-400/10 text-emerald-200' : 'border-slate-700 text-slate-300 hover:border-slate-500'}`}>
                {label}
              </button>
            ))}
          </div>
          <CsvDownloadButton
            filename={`withdrawals-${new Date().toISOString().slice(0, 10)}.csv`}
            rows={[
              ['ID', 'Reference', 'Member', 'Amount', 'Channel', 'Partner', 'Status', 'Created at'],
              ...filteredRows.map((row) => [
                row.id ?? '',
                row.reference ?? '',
                row.user?.name ?? row.user?.email ?? '',
                row.amount ?? '',
                row.channel ?? row.method ?? '',
                row.partner_name ?? '',
                row.status ?? '',
                row.created_at ?? '',
              ]),
            ]}
          />
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead>
              <tr className="text-slate-400">
                <th className="pb-3 pr-4">Reference</th>
                <th className="pb-3 pr-4">Member</th>
                <th className="pb-3 pr-4">Amount</th>
                <th className="pb-3 pr-4">Channel</th>
                <th className="pb-3 pr-4">Partner</th>
                <th className="pb-3 pr-4">Status</th>
                <th className="pb-3 pr-4">Proof</th>
                <th className="pb-3 pr-4">Broadcast</th>
                <th className="pb-3 pr-4">Date</th>
                <th className="pb-3">Decision</th>
              </tr>
            </thead>
            <tbody>
              {filteredRows.map((row) => (
                <tr key={row.id} className="border-t border-slate-800 text-slate-200">
                  <td className="py-3 pr-4">{row.reference || row.id}</td>
                  <td className="py-3 pr-4">{row.user?.name ?? row.user?.email ?? '—'}</td>
                  <td className="py-3 pr-4 font-medium">{money(row.amount)}</td>
                  <td className="py-3 pr-4">{row.channel ?? row.method ?? '—'}</td>
                  <td className="py-3 pr-4">{row.partner_name ?? '—'}</td>
                  <td className="py-3 pr-4">{row.status}{row.is_overdue ? ' · overdue' : ''}</td>
                  <td className="py-3 pr-4">
                    {row.proof_url ? (
                      <a href={row.proof_url} target="_blank" rel="noreferrer" className="text-emerald-300 underline">
                        View
                      </a>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td className="py-3 pr-4">
                    {/paid|completed|settled|success|approved|posted/i.test(String(row.status ?? '')) ? (
                      <button
                        type="button"
                        onClick={() => void broadcastWithdrawal(row)}
                        disabled={broadcasting === String(row.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-2 py-1 text-[10px] font-medium text-slate-300 disabled:opacity-50"
                      >
                        {broadcasting === String(row.id) ? <Loader2 size={10} className="animate-spin" aria-hidden="true" /> : <Send size={10} aria-hidden="true" />}
                        Telegram
                      </button>
                    ) : (
                      <span className="text-xs text-slate-500">{String(row.status ?? '').toLowerCase() === 'pending' ? 'After payout' : '—'}</span>
                    )}
                  </td>
                  <td className="py-3 text-slate-400">
                    {row.created_at
                      ? new Date(Number(row.created_at) < 1e12 ? Number(row.created_at) * 1000 : row.created_at).toLocaleString('en-US')
                      : '—'}
                  </td>
                  <td className="py-3 pl-2 align-top">
                    {String(row.status ?? '').toLowerCase() === 'pending' ? (
                      <ApprovalDecisionForm kind="withdrawals" item={row} onRecorded={async () => setRefreshKey((value) => value + 1)} />
                    ) : (
                      <span className="text-xs text-slate-500">Decided</span>
                    )}
                  </td>
                </tr>
              ))}
              {!loading && filteredRows.length === 0 && (
                <tr>
                  <td colSpan={10} className="py-8 text-center text-slate-500">
                    <ArrowUpFromLine size={20} className="mx-auto mb-2 text-slate-600" />
                    No withdrawals in the pending queue.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </SectionCard>
    </AdminShell>
  )
}

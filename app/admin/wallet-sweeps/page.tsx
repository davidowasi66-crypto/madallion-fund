'use client'

import { useState } from 'react'
import useSWR from 'swr'
import { CheckCircle2, Clock3, RefreshCw, Send, Snowflake, XCircle } from 'lucide-react'
import { AdminShell, Metric, SectionCard } from '@/components/admin-shell'
import { listWalletSweeps, updateWalletSweep, type WalletSweepRecord } from '@/lib/payment-controls-api'
import { NETWORK_LABELS } from '@/lib/stablecoins'

const statusClass = (status: string) => {
  if (status === 'completed') return 'bg-emerald-400/10 text-emerald-300'
  if (status === 'pending') return 'bg-amber-400/10 text-amber-300'
  if (status === 'broadcast') return 'bg-sky-400/10 text-sky-300'
  return 'bg-red-400/10 text-red-300'
}

export default function WalletSweepsPage() {
  const [status, setStatus] = useState('')
  const { data, error, isLoading, mutate } = useSWR<WalletSweepRecord[] | null>(['admin-wallet-sweeps', status], () => listWalletSweeps(status || undefined))
  const [busyId, setBusyId] = useState<number | null>(null)
  const [txHashes, setTxHashes] = useState<Record<number, string>>({})
  const [message, setMessage] = useState('')
  const [failure, setFailure] = useState('')

  const sweeps = data ?? []
  const pending = sweeps.filter((sweep) => sweep.status === 'pending').length
  const total = sweeps.reduce((sum, sweep) => sum + Number(sweep.amount || 0), 0)

  async function setSweepStatus(sweep: WalletSweepRecord, next: string) {
    setBusyId(sweep.id)
    setMessage('')
    setFailure('')
    try {
      const result = await updateWalletSweep({
        id: sweep.id,
        status: next,
        ...(txHashes[sweep.id]?.trim() ? { tx_hash: txHashes[sweep.id].trim() } : {}),
      })
      if (!result) return setFailure('Unable to update this sweep right now.')
      await mutate()
      setMessage(`Sweep #${sweep.id} marked ${next}.`)
    } catch (cause) {
      setFailure(cause instanceof Error ? cause.message : 'Unable to update the sweep.')
    } finally {
      setBusyId(null)
    }
  }

  return (
    <AdminShell eyebrow="Money controls" title="Wallet Sweeps">
      <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
        <p className="max-w-2xl text-sm leading-6 text-slate-400">
          Hot-to-cold sweep instructions created by payment automation. Record the broadcast transaction hash, then mark the
          sweep completed. The platform does not sign or broadcast from this screen.
        </p>
        <button onClick={() => void mutate()} className="inline-flex items-center gap-2 rounded-lg border border-slate-700 px-4 py-2.5 text-sm text-slate-200"><RefreshCw size={15} /> Refresh</button>
      </div>

      <div className="mt-6 grid gap-4 md:grid-cols-3">
        <Metric label="Sweeps" value={String(sweeps.length)} detail="Instructions in view" icon={Snowflake} />
        <Metric label="Pending" value={String(pending)} detail="Waiting for broadcast" tone={pending ? 'warn' : 'good'} icon={Clock3} />
        <Metric label="Amount" value={`${(total / 100).toLocaleString('en-US')}`} detail="Across visible sweeps" icon={Send} />
      </div>

      {message && <div role="status" className="mt-5 rounded-lg border border-emerald-400/20 bg-emerald-400/5 p-3 text-sm text-emerald-200">{message}</div>}
      {failure && <div role="alert" className="mt-5 rounded-lg border border-red-400/20 bg-red-400/5 p-3 text-sm text-red-200">{failure}</div>}
      {error && <div role="alert" className="mt-5 rounded-lg border border-red-400/20 bg-red-400/5 p-3 text-sm text-red-200">Unable to load sweeps: {error.message}</div>}

      <div className="mt-6">
        <SectionCard title="Sweep queue" action={isLoading ? 'Loading' : `${sweeps.length} rows`} icon={Snowflake}>
          <div className="mb-4 flex justify-end">
            <select value={status} onChange={(event) => setStatus(event.target.value)} className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white">
              <option value="">All statuses</option>
              <option value="pending">Pending</option>
              <option value="broadcast">Broadcast</option>
              <option value="completed">Completed</option>
              <option value="failed">Failed</option>
              <option value="cancelled">Cancelled</option>
            </select>
          </div>
          <div className="overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead><tr className="text-slate-400"><th className="pb-3 pr-4">Asset / network</th><th className="pb-3 pr-4">Amount</th><th className="pb-3 pr-4">Cold wallet</th><th className="pb-3 pr-4">Deposit</th><th className="pb-3 pr-4">Status</th><th className="pb-3 pr-4">Tx hash</th><th className="pb-3 text-right">Actions</th></tr></thead>
              <tbody>
                {sweeps.map((sweep) => (
                  <tr key={sweep.id} className="border-t border-slate-800 text-slate-200">
                    <td className="py-3 pr-4"><p className="font-medium text-white">{sweep.asset}</p><p className="text-xs text-slate-500">{NETWORK_LABELS[sweep.network]}</p></td>
                    <td className="py-3 pr-4">{`${(sweep.amount / 100).toLocaleString('en-US')} ${sweep.asset}`}</td>
                    <td className="py-3 pr-4 font-mono text-[11px] text-slate-400">{sweep.to_address}</td>
                    <td className="py-3 pr-4 font-mono text-xs text-emerald-300">{sweep.deposit_reference || '—'}</td>
                    <td className="py-3 pr-4"><span className={`rounded-full px-2.5 py-1 text-[11px] ${statusClass(sweep.status)}`}>{sweep.status}</span></td>
                    <td className="py-3 pr-4">
                      <input value={txHashes[sweep.id] ?? sweep.tx_hash ?? ''} onChange={(event) => setTxHashes({ ...txHashes, [sweep.id]: event.target.value })} placeholder="Broadcast hash" className="w-44 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 font-mono text-[11px] text-white" />
                    </td>
                    <td className="py-3 text-right">
                      <div className="inline-flex flex-wrap justify-end gap-2">
                        <button disabled={busyId === sweep.id || sweep.status !== 'pending'} onClick={() => void setSweepStatus(sweep, 'broadcast')} className="inline-flex items-center gap-1.5 rounded-lg border border-sky-400/30 px-3 py-2 text-xs text-sky-200 disabled:opacity-40"><Send size={13} /> Broadcast</button>
                        <button disabled={busyId === sweep.id || sweep.status === 'completed'} onClick={() => void setSweepStatus(sweep, 'completed')} className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/30 px-3 py-2 text-xs text-emerald-200 disabled:opacity-40"><CheckCircle2 size={13} /> Complete</button>
                        <button disabled={busyId === sweep.id || sweep.status === 'failed'} onClick={() => void setSweepStatus(sweep, 'failed')} className="inline-flex items-center gap-1.5 rounded-lg border border-red-400/30 px-3 py-2 text-xs text-red-300 disabled:opacity-40"><XCircle size={13} /> Fail</button>
                      </div>
                    </td>
                  </tr>
                ))}
                {!isLoading && sweeps.length === 0 && <tr><td colSpan={7} className="py-10 text-center text-slate-500">No sweep instructions yet.</td></tr>}
              </tbody>
            </table>
          </div>
        </SectionCard>
      </div>
    </AdminShell>
  )
}

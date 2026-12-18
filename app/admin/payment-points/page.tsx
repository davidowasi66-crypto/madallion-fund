'use client'

import { useMemo, useState } from 'react'
import useSWR from 'swr'
import { Coins, Copy, Pause, Pencil, Play, Plus, RefreshCw, ShieldCheck, Trash2, X } from 'lucide-react'
import { AdminShell, Metric, SectionCard } from '@/components/admin-shell'
import { AssetIcon } from '@/components/brand-mark'
import {
  archivePaymentEndpoint,
  listPaymentEndpoints,
  savePaymentEndpoint,
  type PaymentEndpointInput,
  type PaymentEndpointRecord,
} from '@/lib/payment-endpoint-api'
import {
  isNetworkAllowed,
  maskCryptoAddress,
  NETWORK_CONFIRMATIONS,
  NETWORK_LABELS,
  networksForAsset,
  STABLECOINS,
  validateCryptoAddress,
  type CryptoNetwork,
  type Stablecoin,
} from '@/lib/stablecoins'

type Draft = PaymentEndpointInput & { minMajor?: string; maxMajor?: string }

const emptyDraft = (): Draft => ({
  asset: 'USDT',
  network: 'TRC20',
  address: '',
  label: 'USDT · TRON (TRC20)',
  memo: '',
  status: 'active',
  confirmations: NETWORK_CONFIRMATIONS.TRC20,
  minMajor: '10',
  maxMajor: '',
  instructions: '',
})

const toMajor = (minor?: number | null) => (minor == null ? '' : String(minor / 100))
const toMinor = (major?: string) => {
  const value = Number(major)
  return Number.isFinite(value) && value > 0 ? Math.round(value * 100) : undefined
}
const isPaused = (endpoint: PaymentEndpointRecord) => endpoint.status !== 'active'

export default function PaymentPointsPage() {
  const { data, error, isLoading, mutate } = useSWR<PaymentEndpointRecord[] | null>('admin-payment-endpoints', listPaymentEndpoints)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [confirmArchive, setConfirmArchive] = useState<PaymentEndpointRecord | null>(null)
  const [saving, setSaving] = useState(false)
  const [archiving, setArchiving] = useState(false)
  const [togglingId, setTogglingId] = useState<number | null>(null)
  const [message, setMessage] = useState('')
  const [failure, setFailure] = useState('')
  const [copied, setCopied] = useState<number | null>(null)

  const endpoints = data ?? []
  const activeCount = endpoints.filter((endpoint) => endpoint.status === 'active' && endpoint.address).length
  const pausedCount = endpoints.filter((endpoint) => endpoint.status !== 'active').length
  const grouped = useMemo(() => {
    const map = new Map<string, PaymentEndpointRecord[]>()
    for (const endpoint of endpoints) map.set(endpoint.asset, [...(map.get(endpoint.asset) ?? []), endpoint])
    return Array.from(map.entries())
  }, [endpoints])

  function openNew() {
    setFailure('')
    setMessage('')
    setDraft(emptyDraft())
  }

  function openEdit(endpoint: PaymentEndpointRecord) {
    setFailure('')
    setMessage('')
    setDraft({
      id: endpoint.id,
      asset: endpoint.asset,
      network: endpoint.network,
      address: endpoint.address,
      label: endpoint.label ?? '',
      memo: endpoint.memo ?? '',
      status: endpoint.status,
      confirmations: endpoint.confirmations,
      minMajor: toMajor(endpoint.min_amount),
      maxMajor: toMajor(endpoint.max_amount),
      instructions: endpoint.instructions ?? '',
    })
  }

  function changeAsset(next: Stablecoin) {
    setDraft((current) => {
      if (!current) return current
      const network = isNetworkAllowed(next, current.network) ? current.network : networksForAsset(next)[0]
      return { ...current, asset: next, network, label: `${next} · ${NETWORK_LABELS[network]}`, confirmations: NETWORK_CONFIRMATIONS[network] }
    })
  }

  function changeNetwork(next: CryptoNetwork) {
    setDraft((current) => current ? {
      ...current,
      network: next,
      label: `${current.asset} · ${NETWORK_LABELS[next]}`,
      confirmations: NETWORK_CONFIRMATIONS[next],
    } : current)
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    if (!draft) return
    setMessage('')
    setFailure('')
    if (!draft.address.trim()) return setFailure('Enter the deposit address.')
    if (!isNetworkAllowed(draft.asset, draft.network)) return setFailure(`${draft.asset} is not supported on ${NETWORK_LABELS[draft.network]}.`)
    const addressError = validateCryptoAddress(draft.network, draft.address)
    if (addressError) return setFailure(addressError)
    setSaving(true)
    try {
      const result = await savePaymentEndpoint({
        ...(draft.id ? { id: draft.id } : {}),
        asset: draft.asset,
        network: draft.network,
        address: draft.address.trim(),
        label: draft.label?.trim() || undefined,
        memo: draft.memo?.trim() || undefined,
        status: draft.status ?? 'active',
        confirmations: Number(draft.confirmations) || NETWORK_CONFIRMATIONS[draft.network],
        min_amount: toMinor(draft.minMajor),
        max_amount: toMinor(draft.maxMajor) ?? null,
        instructions: draft.instructions?.trim() || undefined,
      })
      if (!result) return setFailure('Unable to save this payment point right now.')
      await mutate()
      setMessage(draft.id ? 'Payment point updated.' : 'Payment point added.')
      setDraft(null)
    } catch (cause) {
      setFailure(cause instanceof Error ? cause.message : 'Unable to save the payment point.')
    } finally {
      setSaving(false)
    }
  }

  async function toggle(endpoint: PaymentEndpointRecord) {
    setTogglingId(endpoint.id)
    setMessage('')
    setFailure('')
    try {
      const result = await savePaymentEndpoint({
        id: endpoint.id,
        asset: endpoint.asset,
        network: endpoint.network,
        address: endpoint.address,
        label: endpoint.label ?? undefined,
        memo: endpoint.memo ?? undefined,
        status: isPaused(endpoint) ? 'active' : 'paused',
        confirmations: endpoint.confirmations,
        min_amount: endpoint.min_amount,
        max_amount: endpoint.max_amount ?? null,
        instructions: endpoint.instructions ?? undefined,
      })
      if (!result) return setFailure('Unable to change this payment point status right now.')
      await mutate()
      setMessage(isPaused(endpoint) ? 'Payment point activated.' : 'Payment point paused.')
    } catch (cause) {
      setFailure(cause instanceof Error ? cause.message : 'Unable to change the payment point status.')
    } finally {
      setTogglingId(null)
    }
  }

  async function archive() {
    if (!confirmArchive) return
    setArchiving(true)
    setMessage('')
    setFailure('')
    try {
      const result = await archivePaymentEndpoint(confirmArchive.id)
      if (!result) return setFailure('Unable to archive this payment point right now.')
      await mutate()
      setMessage('Payment point archived.')
      setConfirmArchive(null)
    } catch (cause) {
      setFailure(cause instanceof Error ? cause.message : 'Unable to archive the payment point.')
    } finally {
      setArchiving(false)
    }
  }

  async function copyAddress(endpoint: PaymentEndpointRecord) {
    try {
      await navigator.clipboard.writeText(endpoint.address)
      setCopied(endpoint.id)
      window.setTimeout(() => setCopied(null), 1800)
    } catch {
      setFailure('Copy is unavailable in this browser.')
    }
  }

  return (
    <AdminShell eyebrow="Money controls" title="Payment Points">
      <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
        <p className="max-w-2xl text-sm leading-6 text-slate-400">
          Every deposit address lives in the ledger. Add a TRC20, ERC20, BEP20, Solana, Polygon, or Base wallet here, activate it,
          and the member deposit screen reads it from the secure backend. Paused or archived points never reach members.
        </p>
        <button onClick={openNew} className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-400 px-4 py-2.5 text-sm font-semibold text-slate-950">
          <Plus size={16} /> Add payment point
        </button>
      </div>

      <div className="mt-6 grid gap-4 md:grid-cols-3">
        <Metric label="Payment points" value={String(endpoints.length)} detail="Asset and network routes" tone="good" icon={Coins} />
        <Metric label="Active" value={String(activeCount)} detail="Visible to members" icon={ShieldCheck} />
        <Metric label="Paused" value={String(pausedCount)} detail="Hidden from members" tone="warn" icon={Pause} />
      </div>

      {message && <div role="status" className="mt-5 rounded-lg border border-emerald-400/20 bg-emerald-400/5 p-3 text-sm text-emerald-200">{message}</div>}
      {failure && <div role="alert" className="mt-5 rounded-lg border border-red-400/20 bg-red-400/5 p-3 text-sm text-red-200">{failure}</div>}
      {error && <div role="alert" className="mt-5 rounded-lg border border-red-400/20 bg-red-400/5 p-3 text-sm text-red-200">Unable to load payment points: {error.message}</div>}

      <div className="mt-6 space-y-6">
        {isLoading ? (
          <SectionCard title="Payment points" action="Loading ledger data" icon={Coins}><p className="py-8 text-center text-sm text-slate-400">Loading payment points from the ledger…</p></SectionCard>
        ) : grouped.length === 0 ? (
          <SectionCard title="Payment points" action="No rows" icon={Coins}><p className="py-8 text-center text-sm text-slate-400">No payment points yet. Add the first deposit address.</p></SectionCard>
        ) : grouped.map(([asset, rows]) => (
          <SectionCard key={asset} title={`${asset} deposit routes`} action={`${rows.length} networks`} icon={Coins}>
            <div className="overflow-x-auto">
              <table className="min-w-full text-left text-sm">
                <thead><tr className="text-slate-400"><th className="pb-3 pr-4">Network</th><th className="pb-3 pr-4">Address</th><th className="pb-3 pr-4">Status</th><th className="pb-3 pr-4">Confirmations</th><th className="pb-3 pr-4">Minimum</th><th className="pb-3 text-right">Actions</th></tr></thead>
                <tbody>
                  {rows.map((endpoint) => (
                    <tr key={endpoint.id} className="border-t border-slate-800 text-slate-200">
                      <td className="py-3 pr-4">
                        <div className="flex items-center gap-2">
                          <AssetIcon symbol={endpoint.network} size={18} />
                          <div>
                            <p className="font-medium text-white">{NETWORK_LABELS[endpoint.network]}</p>
                            <p className="text-xs text-slate-500">{endpoint.label || 'No label'}</p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 pr-4">
                        {endpoint.address ? (
                          <button onClick={() => void copyAddress(endpoint)} className="inline-flex items-center gap-2 font-mono text-xs text-emerald-300 hover:text-emerald-200" title={endpoint.address}>
                            {maskCryptoAddress(endpoint.address)} <Copy size={12} />
                          </button>
                        ) : <span className="text-xs text-amber-300">Address not set</span>}
                        {copied === endpoint.id && <span className="ml-2 text-[10px] text-slate-400">Copied</span>}
                      </td>
                      <td className="py-3 pr-4"><span className={`rounded-full px-2.5 py-1 text-xs ${endpoint.status === 'active' && endpoint.address ? 'bg-emerald-400/10 text-emerald-300' : endpoint.status === 'archived' ? 'bg-slate-500/10 text-slate-400' : 'bg-amber-400/10 text-amber-300'}`}>{endpoint.status === 'active' && !endpoint.address ? 'Needs address' : endpoint.status}</span></td>
                      <td className="py-3 pr-4">{endpoint.confirmations}</td>
                      <td className="py-3 pr-4">{endpoint.min_amount ? `${endpoint.min_amount / 100} ${endpoint.asset}` : '—'}</td>
                      <td className="py-3 text-right">
                        <div className="inline-flex flex-wrap justify-end gap-2">
                          <button onClick={() => openEdit(endpoint)} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-200 hover:border-emerald-400/50"><Pencil size={13} /> Edit</button>
                          <button disabled={togglingId === endpoint.id || !endpoint.address || endpoint.status === 'archived'} onClick={() => void toggle(endpoint)} className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/30 px-3 py-2 text-xs text-amber-200 hover:border-amber-400/60 disabled:opacity-40">
                            {togglingId === endpoint.id ? <RefreshCw className="animate-spin" size={13} /> : isPaused(endpoint) ? <Play size={13} /> : <Pause size={13} />} {isPaused(endpoint) ? 'Activate' : 'Pause'}
                          </button>
                          <button onClick={() => { setFailure(''); setConfirmArchive(endpoint) }} disabled={endpoint.status === 'archived'} className="inline-flex items-center gap-1.5 rounded-lg border border-red-400/30 px-3 py-2 text-xs text-red-300 hover:border-red-400/60 disabled:opacity-40"><Trash2 size={13} /> Archive</button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </SectionCard>
        ))}
      </div>

      {draft && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/75 p-4 backdrop-blur-sm sm:items-center">
          <form onSubmit={submit} className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-slate-700 bg-[#101a29] p-6 shadow-2xl">
            <div className="flex items-start justify-between">
              <div><p className="text-[10px] uppercase tracking-[.18em] text-emerald-300">{draft.id ? 'Edit payment point' : 'New payment point'}</p><h2 className="mt-2 text-xl font-semibold text-white">Deposit wallet</h2></div>
              <button type="button" onClick={() => setDraft(null)} className="rounded-lg border border-slate-700 p-2 text-slate-400" aria-label="Close"><X size={16} /></button>
            </div>

            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <label className="block text-xs font-semibold text-slate-400">Asset<select value={draft.asset} onChange={(event) => changeAsset(event.target.value as Stablecoin)} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white">{STABLECOINS.map((asset) => <option key={asset} value={asset}>{asset}</option>)}</select></label>
              <label className="block text-xs font-semibold text-slate-400">Network<select value={draft.network} onChange={(event) => changeNetwork(event.target.value as CryptoNetwork)} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white">{networksForAsset(draft.asset).map((network) => <option key={network} value={network}>{NETWORK_LABELS[network]}</option>)}</select></label>
            </div>

            <label className="mt-4 block text-xs font-semibold text-slate-400">Deposit address<input value={draft.address} onChange={(event) => setDraft({ ...draft, address: event.target.value })} autoComplete="off" spellCheck={false} placeholder={draft.network === 'TRC20' ? 'T…' : draft.network === 'SOLANA' ? 'Base58 address' : '0x…'} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 font-mono text-sm text-white" /></label>
            <p className="mt-1 text-[11px] text-slate-500">{draft.network === 'TRC20' ? 'Tron addresses start with T and are 34 characters.' : draft.network === 'SOLANA' ? 'Solana addresses are 32–44 base58 characters.' : 'EVM addresses start with 0x and are 42 characters.'}</p>

            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <label className="block text-xs font-semibold text-slate-400">Label<input value={draft.label ?? ''} onChange={(event) => setDraft({ ...draft, label: event.target.value })} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white" /></label>
              <label className="block text-xs font-semibold text-slate-400">Memo / tag (optional)<input value={draft.memo ?? ''} onChange={(event) => setDraft({ ...draft, memo: event.target.value })} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white" /></label>
            </div>

            <div className="mt-4 grid gap-4 sm:grid-cols-3">
              <label className="block text-xs font-semibold text-slate-400">Status<select value={draft.status ?? 'active'} onChange={(event) => setDraft({ ...draft, status: event.target.value as Draft['status'] })} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white"><option value="active">Active</option><option value="paused">Paused</option><option value="archived">Archived</option></select></label>
              <label className="block text-xs font-semibold text-slate-400">Confirmations<input type="number" min={1} max={200} value={draft.confirmations ?? NETWORK_CONFIRMATIONS[draft.network]} onChange={(event) => setDraft({ ...draft, confirmations: Number(event.target.value) })} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white" /></label>
              <label className="block text-xs font-semibold text-slate-400">Minimum ({draft.asset})<input type="number" min={0.01} step="0.01" value={draft.minMajor ?? ''} onChange={(event) => setDraft({ ...draft, minMajor: event.target.value })} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white" /></label>
            </div>

            <label className="mt-4 block text-xs font-semibold text-slate-400">Maximum ({draft.asset}, optional)<input type="number" min={0} step="0.01" value={draft.maxMajor ?? ''} onChange={(event) => setDraft({ ...draft, maxMajor: event.target.value })} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white" /></label>
            <label className="mt-4 block text-xs font-semibold text-slate-400">Member instructions<textarea value={draft.instructions ?? ''} onChange={(event) => setDraft({ ...draft, instructions: event.target.value })} rows={3} placeholder="Only send the selected asset on this network. Wrong-network transfers cannot be recovered." className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white" /></label>

            {failure && <p role="alert" className="mt-4 rounded-lg border border-red-400/20 bg-red-400/5 p-3 text-sm text-red-200">{failure}</p>}

            <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
              <button type="button" onClick={() => setDraft(null)} className="rounded-lg border border-slate-700 px-4 py-2.5 text-sm text-slate-300">Cancel</button>
              <button type="submit" disabled={saving} className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-400 px-4 py-2.5 text-sm font-semibold text-slate-950 disabled:opacity-60">{saving && <RefreshCw className="animate-spin" size={15} />} {saving ? 'Saving…' : 'Save payment point'}</button>
            </div>
          </form>
        </div>
      )}

      {confirmArchive && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-slate-700 bg-[#101a29] p-6 shadow-2xl">
            <h2 className="text-lg font-semibold text-white">Archive payment point?</h2>
            <p className="mt-2 text-sm leading-6 text-slate-400">{confirmArchive.asset} on {NETWORK_LABELS[confirmArchive.network]} will stop appearing on the member deposit screen. Existing deposit records keep their address.</p>
            <div className="mt-6 flex justify-end gap-3">
              <button onClick={() => setConfirmArchive(null)} className="rounded-lg border border-slate-700 px-4 py-2.5 text-sm text-slate-300">Cancel</button>
              <button onClick={() => void archive()} disabled={archiving} className="inline-flex items-center gap-2 rounded-lg bg-red-400 px-4 py-2.5 text-sm font-semibold text-slate-950 disabled:opacity-60">{archiving && <RefreshCw className="animate-spin" size={15} />} Archive</button>
            </div>
          </div>
        </div>
      )}
    </AdminShell>
  )
}

'use client'

import { useEffect, useState } from 'react'
import useSWR from 'swr'
import { Banknote, Pencil, Plus, RefreshCw, ShieldCheck, Snowflake, Split, X } from 'lucide-react'
import { AdminShell, Metric, SectionCard } from '@/components/admin-shell'
import { CronHealthPanel } from '@/components/cron-health-panel'
import {
  applyFeeSplit,
  getPaymentSettings,
  listSweepTargets,
  savePaymentSettings,
  saveSweepTarget,
  type PaymentSettingsRecord,
  type SweepTargetRecord,
} from '@/lib/payment-controls-api'
import {
  isNetworkAllowed,
  NETWORK_LABELS,
  networksForAsset,
  STABLECOINS,
  validateCryptoAddress,
  type CryptoNetwork,
  type Stablecoin,
} from '@/lib/stablecoins'

type SettingsForm = {
  auto_credit_enabled: boolean
  fee_split_enabled: boolean
  fee_split_percent: string
  sweep_enabled: boolean
  sweep_threshold_major: string
  notes: string
}

type TargetDraft = {
  id?: number
  asset: Stablecoin
  network: CryptoNetwork
  cold_address: string
  threshold_major: string
  enabled: boolean
  note: string
}

const toForm = (settings: PaymentSettingsRecord): SettingsForm => ({
  auto_credit_enabled: settings.auto_credit_enabled,
  fee_split_enabled: settings.fee_split_enabled,
  fee_split_percent: String(settings.fee_split_bps / 100),
  sweep_enabled: settings.sweep_enabled,
  sweep_threshold_major: String(settings.sweep_threshold / 100),
  notes: settings.notes ?? '',
})

const emptyTarget = (): TargetDraft => ({
  asset: 'USDT',
  network: 'TRC20',
  cold_address: '',
  threshold_major: '1000',
  enabled: true,
  note: '',
})

export default function PaymentControlsPage() {
  const settingsSwr = useSWR<PaymentSettingsRecord | null>('admin-payment-settings', getPaymentSettings)
  const targetsSwr = useSWR<SweepTargetRecord[] | null>('admin-wallet-sweep-targets', listSweepTargets)
  const [form, setForm] = useState<SettingsForm | null>(null)
  const [draft, setDraft] = useState<TargetDraft | null>(null)
  const [saving, setSaving] = useState(false)
  const [savingTarget, setSavingTarget] = useState(false)
  const [splitting, setSplitting] = useState(false)
  const [message, setMessage] = useState('')
  const [failure, setFailure] = useState('')

  useEffect(() => {
    if (settingsSwr.data) setForm(toForm(settingsSwr.data))
  }, [settingsSwr.data])

  const settings = settingsSwr.data
  const targets = targetsSwr.data ?? []

  async function save(event: React.FormEvent) {
    event.preventDefault()
    if (!form) return
    setSaving(true)
    setMessage('')
    setFailure('')
    try {
      const percent = Number(form.fee_split_percent)
      const threshold = Number(form.sweep_threshold_major)
      if (!Number.isFinite(percent) || percent < 0 || percent > 100) return setFailure('Fee reserve share must be between 0 and 100%.')
      if (!Number.isFinite(threshold) || threshold < 0.01) return setFailure('Sweep threshold must be at least 0.01.')
      const result = await savePaymentSettings({
        auto_credit_enabled: form.auto_credit_enabled,
        fee_split_enabled: form.fee_split_enabled,
        fee_split_bps: Math.round(percent * 100),
        sweep_enabled: form.sweep_enabled,
        sweep_threshold: Math.round(threshold * 100),
        notes: form.notes.trim() || undefined,
      })
      if (!result) return setFailure('Unable to save payment controls right now.')
      setMessage('Payment controls saved. The changes apply to the next verified deposit and fee split run.')
      await settingsSwr.mutate()
    } catch (cause) {
      setFailure(cause instanceof Error ? cause.message : 'Unable to save payment controls.')
    } finally {
      setSaving(false)
    }
  }

  async function runFeeSplit() {
    setSplitting(true)
    setMessage('')
    setFailure('')
    try {
      const result = await applyFeeSplit()
      setMessage(result.message || `Applied fee split to ${result.applied ?? 0} withdrawals.`)
    } catch (cause) {
      setFailure(cause instanceof Error ? cause.message : 'Unable to apply the fee split.')
    } finally {
      setSplitting(false)
    }
  }

  function openTarget(target?: SweepTargetRecord) {
    setFailure('')
    setMessage('')
    setDraft(target ? {
      id: target.id,
      asset: target.asset,
      network: target.network,
      cold_address: target.cold_address,
      threshold_major: String(target.threshold / 100),
      enabled: target.enabled,
      note: target.note ?? '',
    } : emptyTarget())
  }

  async function submitTarget(event: React.FormEvent) {
    event.preventDefault()
    if (!draft) return
    setFailure('')
    setMessage('')
    if (!isNetworkAllowed(draft.asset, draft.network)) return setFailure(`${draft.asset} is not supported on ${NETWORK_LABELS[draft.network]}.`)
    const addressError = validateCryptoAddress(draft.network, draft.cold_address)
    if (addressError) return setFailure(addressError)
    const threshold = Number(draft.threshold_major)
    if (!Number.isFinite(threshold) || threshold < 0.01) return setFailure('Enter a sweep threshold of at least 0.01.')
    setSavingTarget(true)
    try {
      const result = await saveSweepTarget({
        ...(draft.id ? { id: draft.id } : {}),
        asset: draft.asset,
        network: draft.network,
        cold_address: draft.cold_address.trim(),
        threshold: Math.round(threshold * 100),
        enabled: draft.enabled,
        note: draft.note.trim() || undefined,
      })
      if (!result) return setFailure('Unable to save this sweep target right now.')
      await targetsSwr.mutate()
      setMessage('Sweep target saved.')
      setDraft(null)
    } catch (cause) {
      setFailure(cause instanceof Error ? cause.message : 'Unable to save the sweep target.')
    } finally {
      setSavingTarget(false)
    }
  }

  return (
    <AdminShell eyebrow="Money controls" title="Payment Controls">
      <p className="max-w-3xl text-sm leading-6 text-slate-400">
        Control the crypto money rail from the ledger. Auto-credit releases a verified deposit without an admin approval. Fee split
        moves the withdrawal fee out of platform cash into revenue and an optional reserve. Sweeps queue hot-to-cold
        instructions when a verified deposit reaches the threshold.
      </p>

      {message && <div role="status" className="mt-5 rounded-lg border border-emerald-400/20 bg-emerald-400/5 p-3 text-sm text-emerald-200">{message}</div>}
      {failure && <div role="alert" className="mt-5 rounded-lg border border-red-400/20 bg-red-400/5 p-3 text-sm text-red-200">{failure}</div>}

      <div className="mt-6 grid gap-4 md:grid-cols-3">
        <Metric label="Auto-credit" value={settings?.auto_credit_enabled ? 'On' : 'Off'} detail="Verified deposits post immediately" tone={settings?.auto_credit_enabled ? 'good' : 'warn'} icon={ShieldCheck} />
        <Metric label="Fee split" value={settings?.fee_split_enabled ? `${settings.fee_split_bps / 100}% reserve` : 'Off'} detail="Withdrawal fee revenue routing" icon={Split} />
        <Metric label="Sweep automation" value={settings?.sweep_enabled ? 'On' : 'Off'} detail="Queues hot-to-cold instructions" tone={settings?.sweep_enabled ? 'good' : 'warn'} icon={Snowflake} />
      </div>

      <div className="mt-4">
        <CronHealthPanel
          job="payment-ops"
          title="Payment operations heartbeat"
          schedule="Vercel Schedules runs daily at 00:20 Africa/Lagos"
        />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_0.9fr]">
        <SectionCard title="Automation switches" action={settingsSwr.isLoading ? 'Loading' : 'Ledger-backed'} icon={ShieldCheck}>
          {!form ? (
            <p className="py-8 text-center text-sm text-slate-400">Loading payment controls from the ledger…</p>
          ) : (
            <form onSubmit={save} className="space-y-5">
              <label className="flex items-start justify-between gap-4 rounded-xl border border-slate-700 bg-slate-900/60 p-4">
                <span><span className="block text-sm font-semibold text-white">Auto-credit verified deposits</span><span className="mt-1 block text-xs leading-5 text-slate-400">A verified TRC20 or EVM deposit is posted to the member wallet immediately. Approval is no longer required.</span></span>
                <input type="checkbox" checked={form.auto_credit_enabled} onChange={(event) => setForm({ ...form, auto_credit_enabled: event.target.checked })} className="mt-1 h-5 w-5 accent-emerald-400" />
              </label>

              <div className="rounded-xl border border-slate-700 bg-slate-900/60 p-4">
                <label className="flex items-start justify-between gap-4">
                  <span><span className="block text-sm font-semibold text-white">Split withdrawal fee revenue</span><span className="mt-1 block text-xs leading-5 text-slate-400">Moves the fee out of platform cash. The reserve share goes to platform:fee_reserve; the rest goes to platform:fee_revenue.</span></span>
                  <input type="checkbox" checked={form.fee_split_enabled} onChange={(event) => setForm({ ...form, fee_split_enabled: event.target.checked })} className="mt-1 h-5 w-5 accent-emerald-400" />
                </label>
                <label className="mt-4 block text-xs font-semibold text-slate-400">Reserve share (%)
                  <input type="number" min={0} max={100} step="0.01" value={form.fee_split_percent} onChange={(event) => setForm({ ...form, fee_split_percent: event.target.value })} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white" />
                </label>
              </div>

              <div className="rounded-xl border border-slate-700 bg-slate-900/60 p-4">
                <label className="flex items-start justify-between gap-4">
                  <span><span className="block text-sm font-semibold text-white">Queue hot-to-cold sweeps</span><span className="mt-1 block text-xs leading-5 text-slate-400">When a verified deposit reaches the threshold, a sweep instruction is created. The admin Sweeps page records the broadcast hash.</span></span>
                  <input type="checkbox" checked={form.sweep_enabled} onChange={(event) => setForm({ ...form, sweep_enabled: event.target.checked })} className="mt-1 h-5 w-5 accent-emerald-400" />
                </label>
                <label className="mt-4 block text-xs font-semibold text-slate-400">Global sweep threshold (USDT/USDC)
                  <input type="number" min={0.01} step="0.01" value={form.sweep_threshold_major} onChange={(event) => setForm({ ...form, sweep_threshold_major: event.target.value })} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white" />
                </label>
              </div>

              <label className="block text-xs font-semibold text-slate-400">Notes
                <textarea value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} rows={3} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white" />
              </label>

              <div className="flex flex-wrap gap-3">
                <button type="submit" disabled={saving} className="inline-flex items-center gap-2 rounded-lg bg-emerald-400 px-4 py-2.5 text-sm font-semibold text-slate-950 disabled:opacity-60">{saving && <RefreshCw className="animate-spin" size={15} />} Save controls</button>
                <button type="button" onClick={() => void runFeeSplit()} disabled={splitting || !settings?.fee_split_enabled} className="inline-flex items-center gap-2 rounded-lg border border-emerald-400/30 px-4 py-2.5 text-sm font-semibold text-emerald-200 disabled:opacity-40">{splitting && <RefreshCw className="animate-spin" size={15} />} Apply fee split now</button>
              </div>
            </form>
          )}
        </SectionCard>

        <SectionCard title="Sweep targets" action={targetsSwr.isLoading ? 'Loading' : `${targets.length} targets`} icon={Banknote}>
          <div className="mb-4 flex justify-end"><button onClick={() => openTarget()} className="inline-flex items-center gap-2 rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-200"><Plus size={14} /> Add target</button></div>
          <div className="space-y-3">
            {targets.map((target) => (
              <div key={target.id} className="rounded-xl border border-slate-700 bg-slate-900/60 p-3">
                <div className="flex items-start justify-between gap-3">
                  <div><p className="text-sm font-semibold text-white">{target.asset} · {NETWORK_LABELS[target.network]}</p><p className="mt-1 break-all font-mono text-[11px] text-slate-400">{target.cold_address}</p><p className="mt-1 text-xs text-slate-500">Threshold {target.threshold / 100} {target.asset} · {target.enabled ? 'Enabled' : 'Paused'}</p></div>
                  <button onClick={() => openTarget(target)} className="rounded-lg border border-slate-700 p-2 text-slate-300" aria-label="Edit target"><Pencil size={14} /></button>
                </div>
              </div>
            ))}
            {!targetsSwr.isLoading && targets.length === 0 && <p className="py-6 text-center text-sm text-slate-500">No sweep targets yet. Add the cold wallet for each network you use.</p>}
          </div>
        </SectionCard>
      </div>

      {draft && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm">
          <form onSubmit={submitTarget} className="w-full max-w-lg rounded-2xl border border-slate-700 bg-[#101a29] p-6 shadow-2xl">
            <div className="flex items-start justify-between"><div><p className="text-[10px] uppercase tracking-[.18em] text-emerald-300">{draft.id ? 'Edit sweep target' : 'New sweep target'}</p><h2 className="mt-2 text-xl font-semibold text-white">Cold wallet</h2></div><button type="button" onClick={() => setDraft(null)} className="rounded-lg border border-slate-700 p-2 text-slate-400"><X size={16} /></button></div>
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <label className="block text-xs font-semibold text-slate-400">Asset<select value={draft.asset} onChange={(event) => { const asset = event.target.value as Stablecoin; setDraft({ ...draft, asset, network: isNetworkAllowed(asset, draft.network) ? draft.network : networksForAsset(asset)[0] }) }} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white">{STABLECOINS.map((asset) => <option key={asset} value={asset}>{asset}</option>)}</select></label>
              <label className="block text-xs font-semibold text-slate-400">Network<select value={draft.network} onChange={(event) => setDraft({ ...draft, network: event.target.value as CryptoNetwork })} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white">{networksForAsset(draft.asset).map((network) => <option key={network} value={network}>{NETWORK_LABELS[network]}</option>)}</select></label>
            </div>
            <label className="mt-4 block text-xs font-semibold text-slate-400">Cold wallet address<input value={draft.cold_address} onChange={(event) => setDraft({ ...draft, cold_address: event.target.value })} spellCheck={false} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 font-mono text-sm text-white" /></label>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <label className="block text-xs font-semibold text-slate-400">Threshold ({draft.asset})<input type="number" min={0.01} step="0.01" value={draft.threshold_major} onChange={(event) => setDraft({ ...draft, threshold_major: event.target.value })} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white" /></label>
              <label className="flex items-center gap-3 pt-6 text-xs font-semibold text-slate-400"><input type="checkbox" checked={draft.enabled} onChange={(event) => setDraft({ ...draft, enabled: event.target.checked })} className="h-5 w-5 accent-emerald-400" /> Enabled</label>
            </div>
            <label className="mt-4 block text-xs font-semibold text-slate-400">Note<textarea value={draft.note} onChange={(event) => setDraft({ ...draft, note: event.target.value })} rows={2} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white" /></label>
            {failure && <p role="alert" className="mt-4 rounded-lg border border-red-400/20 bg-red-400/5 p-3 text-sm text-red-200">{failure}</p>}
            <div className="mt-6 flex justify-end gap-3"><button type="button" onClick={() => setDraft(null)} className="rounded-lg border border-slate-700 px-4 py-2.5 text-sm text-slate-300">Cancel</button><button type="submit" disabled={savingTarget} className="inline-flex items-center gap-2 rounded-lg bg-emerald-400 px-4 py-2.5 text-sm font-semibold text-slate-950 disabled:opacity-60">{savingTarget && <RefreshCw className="animate-spin" size={15} />} Save target</button></div>
          </form>
        </div>
      )}
    </AdminShell>
  )
}

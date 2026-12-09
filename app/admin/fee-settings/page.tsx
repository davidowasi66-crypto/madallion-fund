'use client'

import { useMemo, useState } from 'react'
import useSWR from 'swr'
import { Percent, Plus, RefreshCw, Save } from 'lucide-react'
import { AdminShell, Metric, SectionCard } from '@/components/admin-shell'
import {
  getFeeSettings,
  saveFeeSetting,
  type FeeAsset,
  type FeeKey,
  type FeeNetwork,
  type FeeSettingRecord,
} from '@/lib/fee-settings-api'
import { CRYPTO_NETWORKS, NETWORK_LABELS, STABLECOINS } from '@/lib/stablecoins'

const FEE_KEYS: Array<{ key: FeeKey; label: string; description: string }> = [
  { key: 'deposit', label: 'Deposit', description: 'Charged when a stablecoin deposit is credited.' },
  { key: 'withdrawal', label: 'Withdrawal', description: 'Fallback withdrawal rate when a first/on-demand rule is not set.' },
  { key: 'first_withdrawal', label: 'First withdrawal', description: 'First wallet withdrawal for a member.' },
  { key: 'on_demand_withdrawal', label: 'On-demand withdrawal', description: 'Later wallet withdrawals.' },
  { key: 'early_exit', label: 'Early exit penalty', description: 'Applied when principal exits before maturity.' },
  { key: 'management', label: 'Management fee', description: 'Periodic management fee on active plans.' },
  { key: 'rollover', label: 'Rollover fee', description: 'Charged when a plan rolls over.' },
  { key: 'scheduled_settlement', label: 'Scheduled settlement', description: 'Fee on scheduled interest settlements.' },
  { key: 'maturity_principal', label: 'Maturity principal', description: 'Fee on principal returned at maturity.' },
]

const FEE_LABELS = Object.fromEntries(FEE_KEYS.map((row) => [row.key, row.label])) as Record<FeeKey, string>
const ASSETS: FeeAsset[] = ['ALL', ...STABLECOINS]
const NETWORKS: FeeNetwork[] = ['ALL', ...CRYPTO_NETWORKS]

type FormState = {
  id?: number
  fee_key: FeeKey
  label: string
  enabled: boolean
  fee_pct: string
  min_fee: string
  max_fee: string
  min_amount: string
  asset: FeeAsset
  network: FeeNetwork
  notes: string
}

const emptyForm = (): FormState => ({
  fee_key: 'withdrawal',
  label: FEE_LABELS.withdrawal,
  enabled: true,
  fee_pct: '0',
  min_fee: '0',
  max_fee: '0',
  min_amount: '0',
  asset: 'ALL',
  network: 'ALL',
  notes: '',
})

const toMinor = (value: string): number => Math.round((Number(value) || 0) * 100)
const money = (minor: number): string => (Number(minor || 0) / 100).toLocaleString('en-US', { maximumFractionDigits: 2 })
const percent = (bps: number): string => `${(Number(bps || 0) / 100).toLocaleString('en-US', { maximumFractionDigits: 2 })}%`
const scope = (row: Pick<FeeSettingRecord, 'asset' | 'network'>): string =>
  row.asset === 'ALL' && row.network === 'ALL'
    ? 'All stablecoins · all networks'
    : `${row.asset === 'ALL' ? 'All assets' : row.asset} · ${row.network === 'ALL' ? 'all networks' : NETWORK_LABELS[row.network]}`

export default function FeeSettingsPage() {
  const { data, isLoading, error, mutate } = useSWR('admin-fee-settings', getFeeSettings, { revalidateOnFocus: false })
  const [form, setForm] = useState<FormState>(emptyForm)
  const [saving, setSaving] = useState(false)
  const [busyId, setBusyId] = useState<number | null>(null)
  const [message, setMessage] = useState('')
  const [formError, setFormError] = useState('')

  const rows = useMemo(
    () => [...(data ?? [])].sort((a, b) => a.fee_key.localeCompare(b.fee_key) || a.asset.localeCompare(b.asset) || a.network.localeCompare(b.network)),
    [data],
  )
  const enabledCount = rows.filter((row) => row.enabled).length
  const disabledCount = rows.length - enabledCount

  function edit(row: FeeSettingRecord) {
    setForm({
      id: row.id,
      fee_key: row.fee_key,
      label: row.label,
      enabled: row.enabled,
      fee_pct: String(row.fee_bps / 100),
      min_fee: String(row.min_fee / 100),
      max_fee: String(row.max_fee / 100),
      min_amount: String(row.min_amount / 100),
      asset: row.asset,
      network: row.network,
      notes: row.notes ?? '',
    })
    setMessage('')
    setFormError('')
  }

  function newOverride() {
    setForm(emptyForm())
    setMessage('')
    setFormError('')
  }

  async function save(event: React.FormEvent) {
    event.preventDefault()
    setSaving(true)
    setMessage('')
    setFormError('')
    try {
      const saved = await saveFeeSetting({
        ...(form.id ? { id: form.id } : {}),
        fee_key: form.fee_key,
        label: form.label.trim() || FEE_LABELS[form.fee_key],
        enabled: form.enabled,
        fee_bps: Math.round((Number(form.fee_pct) || 0) * 100),
        min_fee: toMinor(form.min_fee),
        max_fee: toMinor(form.max_fee),
        min_amount: toMinor(form.min_amount),
        asset: form.asset,
        network: form.network,
        notes: form.notes.trim() || null,
      })
      if (!saved) {
        setFormError('The fee setting was not saved.')
        return
      }
      setMessage(`Saved ${FEE_LABELS[form.fee_key]} for ${scope(form)}.`)
      setForm((current) => ({ ...current, id: saved.id }))
      await mutate()
    } catch (cause) {
      setFormError(cause instanceof Error ? cause.message : 'Unable to save the fee setting.')
    } finally {
      setSaving(false)
    }
  }

  async function toggle(row: FeeSettingRecord) {
    setBusyId(row.id)
    setMessage('')
    setFormError('')
    try {
      await saveFeeSetting({
        id: row.id,
        fee_key: row.fee_key,
        label: row.label,
        enabled: !row.enabled,
        fee_bps: row.fee_bps,
        min_fee: row.min_fee,
        max_fee: row.max_fee,
        min_amount: row.min_amount,
        asset: row.asset,
        network: row.network,
        notes: row.notes ?? null,
      })
      setMessage(`${FEE_LABELS[row.fee_key]} is now ${row.enabled ? 'disabled' : 'enabled'} for ${scope(row)}.`)
      await mutate()
    } catch (cause) {
      setFormError(cause instanceof Error ? cause.message : 'Unable to update the fee setting.')
    } finally {
      setBusyId(null)
    }
  }

  return (
    <AdminShell eyebrow="Payment configuration" title="Fee Settings">
      <p className="max-w-3xl text-sm leading-6 text-slate-400">
        Set or disable stablecoin fees by fee type, asset, and network. The most specific rule wins: asset + network,
        then asset, then network, then the all-assets/all-networks default. Withdrawal fees are read on the server, so
        members cannot send their own rate.
      </p>

      <div className="mt-6 grid gap-4 md:grid-cols-3">
        <Metric label="Fee rules" value={isLoading ? '…' : String(rows.length)} detail="Global and override rows" icon={Percent} />
        <Metric label="Enabled" value={isLoading ? '…' : String(enabledCount)} detail="Charged at the configured rate" tone="good" />
        <Metric label="Disabled" value={isLoading ? '…' : String(disabledCount)} detail="Treated as zero fee" tone={disabledCount ? 'warn' : 'default'} />
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-[1.2fr_.8fr]">
        <SectionCard title="Live fee rules" action={isLoading ? 'Loading' : `${rows.length} rows`} icon={Percent}>
          <div className="mb-4 flex items-center justify-between gap-3">
            <p className="text-xs text-slate-400">Amounts are stored in minor units and shown in USDT/USDC.</p>
            <div className="flex gap-2">
              <button type="button" onClick={() => void mutate()} className="inline-flex items-center gap-2 rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-300 hover:border-emerald-400/50">
                <RefreshCw size={14} /> Refresh
              </button>
              <button type="button" onClick={newOverride} className="inline-flex items-center gap-2 rounded-lg border border-emerald-400/30 bg-emerald-400/10 px-3 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-400/15">
                <Plus size={14} /> New rule
              </button>
            </div>
          </div>

          {error ? (
            <p className="py-6 text-sm text-red-300">Unable to load fee settings.</p>
          ) : isLoading ? (
            <p className="py-6 text-sm text-slate-400">Loading fee settings…</p>
          ) : rows.length === 0 ? (
            <p className="py-6 text-sm text-slate-400">No fee rules returned. Create a global rule to start.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-left text-xs">
                <thead className="border-b border-slate-800 text-[10px] uppercase tracking-[.14em] text-slate-500">
                  <tr>
                    <th className="py-2 pr-3 font-medium">Fee</th>
                    <th className="py-2 pr-3 font-medium">Applies to</th>
                    <th className="py-2 pr-3 font-medium">Rate</th>
                    <th className="py-2 pr-3 font-medium">Min fee</th>
                    <th className="py-2 pr-3 font-medium">Max fee</th>
                    <th className="py-2 pr-3 font-medium">Min amount</th>
                    <th className="py-2 pr-3 font-medium">Status</th>
                    <th className="py-2 text-right font-medium">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {rows.map((row) => (
                    <tr key={row.id} className="text-slate-300">
                      <td className="py-3 pr-3">
                        <p className="font-medium text-white">{FEE_LABELS[row.fee_key] ?? row.label}</p>
                        {row.notes ? <p className="mt-0.5 max-w-[180px] truncate text-[10px] text-slate-500">{row.notes}</p> : null}
                      </td>
                      <td className="py-3 pr-3">{scope(row)}</td>
                      <td className="py-3 pr-3 font-semibold text-white">{percent(row.fee_bps)}</td>
                      <td className="py-3 pr-3">{row.min_fee ? money(row.min_fee) : '—'}</td>
                      <td className="py-3 pr-3">{row.max_fee ? money(row.max_fee) : 'No cap'}</td>
                      <td className="py-3 pr-3">{row.min_amount ? money(row.min_amount) : '—'}</td>
                      <td className="py-3 pr-3">
                        <span className={`rounded-full px-2 py-1 text-[10px] font-semibold ${row.enabled ? 'bg-emerald-400/10 text-emerald-300' : 'bg-slate-700/60 text-slate-400'}`}>
                          {row.enabled ? 'Enabled' : 'Disabled'}
                        </span>
                      </td>
                      <td className="py-3 text-right">
                        <div className="flex justify-end gap-2">
                          <button type="button" onClick={() => edit(row)} className="rounded-lg border border-slate-700 px-2.5 py-1.5 text-[11px] text-slate-200 hover:border-emerald-400/50">Edit</button>
                          <button type="button" disabled={busyId === row.id} onClick={() => void toggle(row)} className="rounded-lg border border-slate-700 px-2.5 py-1.5 text-[11px] text-slate-200 hover:border-amber-400/50 disabled:opacity-50">
                            {busyId === row.id ? '…' : row.enabled ? 'Disable' : 'Enable'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {message && <p role="status" className="mt-4 rounded-lg border border-emerald-400/20 bg-emerald-400/5 px-3 py-2 text-xs text-emerald-300">{message}</p>}
          {formError && <p role="alert" className="mt-4 rounded-lg border border-red-400/20 bg-red-400/5 px-3 py-2 text-xs text-red-300">{formError}</p>}
        </SectionCard>

        <SectionCard title={form.id ? `Edit fee rule #${form.id}` : 'Create a fee rule'} action="Most specific rule wins" icon={Save}>
          <form onSubmit={save} className="space-y-3">
            <label className="block">
              <span className="text-xs text-slate-400">Fee type</span>
              <select
                value={form.fee_key}
                onChange={(event) => {
                  const fee_key = event.target.value as FeeKey
                  setForm({ ...form, fee_key, label: FEE_LABELS[fee_key] })
                }}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
              >
                {FEE_KEYS.map((row) => <option key={row.key} value={row.key}>{row.label}</option>)}
              </select>
              <span className="mt-1 block text-[10px] leading-4 text-slate-500">{FEE_KEYS.find((row) => row.key === form.fee_key)?.description}</span>
            </label>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="text-xs text-slate-400">Asset</span>
                <select value={form.asset} onChange={(event) => setForm({ ...form, asset: event.target.value as FeeAsset })} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white">
                  {ASSETS.map((asset) => <option key={asset} value={asset}>{asset}</option>)}
                </select>
              </label>
              <label className="block">
                <span className="text-xs text-slate-400">Network</span>
                <select value={form.network} onChange={(event) => setForm({ ...form, network: event.target.value as FeeNetwork })} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white">
                  {NETWORKS.map((network) => <option key={network} value={network}>{network === 'ALL' ? 'ALL' : NETWORK_LABELS[network]}</option>)}
                </select>
              </label>
            </div>

            <label className="block">
              <span className="text-xs text-slate-400">Label</span>
              <input value={form.label} onChange={(event) => setForm({ ...form, label: event.target.value })} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white" />
            </label>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="text-xs text-slate-400">Fee rate (%)</span>
                <input type="number" min="0" max="100" step="0.01" value={form.fee_pct} onChange={(event) => setForm({ ...form, fee_pct: event.target.value })} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white" />
              </label>
              <label className="block">
                <span className="text-xs text-slate-400">Minimum amount (USDT/USDC)</span>
                <input type="number" min="0" step="0.01" value={form.min_amount} onChange={(event) => setForm({ ...form, min_amount: event.target.value })} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white" />
              </label>
              <label className="block">
                <span className="text-xs text-slate-400">Minimum fee (USDT/USDC)</span>
                <input type="number" min="0" step="0.01" value={form.min_fee} onChange={(event) => setForm({ ...form, min_fee: event.target.value })} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white" />
              </label>
              <label className="block">
                <span className="text-xs text-slate-400">Maximum fee (0 = no cap)</span>
                <input type="number" min="0" step="0.01" value={form.max_fee} onChange={(event) => setForm({ ...form, max_fee: event.target.value })} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white" />
              </label>
            </div>

            <label className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-900/40 px-3 py-2 text-xs text-slate-300">
              <input type="checkbox" checked={form.enabled} onChange={(event) => setForm({ ...form, enabled: event.target.checked })} />
              Charge this fee. Unchecked means zero fee.
            </label>

            <label className="block">
              <span className="text-xs text-slate-400">Notes</span>
              <textarea value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} rows={2} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white" />
            </label>

            <div className="flex gap-2 pt-1">
              <button disabled={saving} className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-emerald-400 px-4 py-2 text-xs font-semibold text-slate-950 disabled:opacity-60">
                <Save size={14} /> {saving ? 'Saving…' : form.id ? 'Save changes' : 'Create rule'}
              </button>
              <button type="button" onClick={newOverride} className="rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-300 hover:border-slate-500">Reset</button>
            </div>
          </form>
        </SectionCard>
      </div>
    </AdminShell>
  )
}

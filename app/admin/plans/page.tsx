'use client'

import useSWR from 'swr'
import { useMemo, useState } from 'react'
import { CalendarClock, Layers, Package, Pause, Pencil, Percent, Play, Plus, RefreshCw, Trash2, X } from 'lucide-react'
import { AdminShell, Metric, SectionCard } from '@/components/admin-shell'
import { ReportTable } from '@/components/admin-report-table'
import { getAdminPlanPerformance, reportRows, type ReportPayload } from '@/lib/admin-reports-api'
import { createAdminPlan, deleteAdminPlan, getAdminPlans, pauseAdminPlan, resumeAdminPlan, syncAdminPlans, updateAdminPlan, type AdminPlan } from '@/lib/admin-plans-api'
import { cadenceDescription, cadenceLabel, isTrialPlan, type PayoutMode } from '@/lib/payout-cadence'
import { applyStandardPlanTemplate } from '@/lib/plan-template'
import { formatPercent } from '@/lib/format'

const emptyPlan: Partial<AdminPlan> = { name: '', principal_returned: true, featured: false, one_time: false }
const optionalNumber = (value: unknown): number | undefined => {
  if (value == null || value === '') return undefined
  const parsed = Number(value)
  return Number.isFinite(parsed) ? Math.max(0, parsed) : undefined
}
const planControls = (plan: AdminPlan) => [
  plan.lock_boost_bps != null ? `Lock +${plan.lock_boost_bps} bps` : null,
  plan.growth_bonus_bps != null ? `Growth +${plan.growth_bonus_bps} bps` : null,
  plan.t3_bonus_bps != null ? `T-3 +${plan.t3_bonus_bps} bps` : null,
  plan.cancel_before_days != null ? `Cancel T-${plan.cancel_before_days}` : null,
  plan.referral_fee_pct != null ? `Referral ${plan.referral_fee_pct}%` : null,
].filter(Boolean).join(' · ')
const money = (cents: number) => `${Math.round((cents || 0) / 100).toLocaleString('en-US')} USDT`
const rate = (bps: number) => `${((bps || 0) / 100).toFixed(2)}%`
const totalYield = (bps: number | undefined, days: number | undefined) => formatPercent(((Number(bps) || 0) / 100) * (Number(days) || 0))
const pausedOf = (plan: AdminPlan) => plan.is_paused === true || String(plan.status ?? '').toLowerCase() === 'paused'

export default function PlansAdminPage() {
  const { data: plans = [], error, isLoading, mutate } = useSWR('admin-plans-function', getAdminPlans)
  const performance = useSWR<ReportPayload | null>('admin-plan-performance', getAdminPlanPerformance, { revalidateOnFocus: false })
  const [draft, setDraft] = useState<Partial<AdminPlan> | null>(null)
  const [confirmDelete, setConfirmDelete] = useState<AdminPlan | null>(null)
  const [saving, setSaving] = useState(false)
  const [removing, setRemoving] = useState(false)
  const [togglingId, setTogglingId] = useState<number | null>(null)
  const [syncing, setSyncing] = useState(false)
  const [applyingPreset, setApplyingPreset] = useState(false)
  const [message, setMessage] = useState('')
  const [failure, setFailure] = useState('')
  const totals = useMemo(() => ({
    aum: plans.reduce((sum, plan) => sum + (plan.total_aum_cents || 0), 0),
    investors: plans.reduce((sum, plan) => sum + (plan.active_investments || 0), 0),
  }), [plans])
  const performanceRows = reportRows(performance.data, ['plans', 'items', 'rows', 'performance'])

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!draft?.name || !draft.duration_days || draft.daily_rate_bps === undefined) {
      setFailure('Plan name, daily rate, and duration are required.')
      return
    }
    const minimum = optionalNumber(draft.min_amount) ?? 0
    const maximum = optionalNumber(draft.max_amount) ?? 0
    if (maximum > 0 && maximum <= minimum) {
      setFailure('Maximum investment must be greater than the minimum, or 0 for no cap.')
      return
    }
    const trial = isTrialPlan(draft)
    const payoutMode = draft.payout_mode
    if (!payoutMode) {
      setFailure('Choose a settlement mode.')
      return
    }
    const durationDays = Number(draft.duration_days)
    if (!(durationDays > 0)) {
      setFailure('Duration must be at least one day.')
      return
    }
    setSaving(true); setMessage(''); setFailure('')
    try {
      const referralReward = optionalNumber(draft.referral_reward)
      const settlementInterval = optionalNumber(draft.settlement_interval_days)
      const firstSettlement = optionalNumber(draft.first_settlement_day)
      const settlementDay = optionalNumber(draft.settlement_day_of_month)
      const cadence = {
        payout_mode: payoutMode,
        payout_cadence: payoutMode === 'at_maturity' ? 'at maturity' : payoutMode,
        ...(settlementInterval !== undefined ? { settlement_interval_days: settlementInterval } : {}),
        ...(firstSettlement !== undefined ? { first_settlement_day: firstSettlement } : {}),
        ...(settlementDay !== undefined ? { settlement_day_of_month: Math.min(31, Math.max(1, settlementDay)) } : {}),
        ...(trial ? { early_exit_allowed: false } : draft.early_exit_allowed !== undefined ? { early_exit_allowed: Boolean(draft.early_exit_allowed) } : {}),
      }
      const lockBoost = optionalNumber(draft.lock_boost_bps)
      const growthBonus = optionalNumber(draft.growth_bonus_bps)
      const t3Bonus = optionalNumber(draft.t3_bonus_bps)
      const cancelBefore = optionalNumber(draft.cancel_before_days)
      const referralFee = optionalNumber(draft.referral_fee_pct)
      const maxReferrals = optionalNumber(draft.max_referrals)
      const minReferral = optionalNumber(draft.min_referral_amount)
      const controls = {
        ...(lockBoost !== undefined ? { lock_boost_bps: lockBoost } : {}),
        ...(growthBonus !== undefined ? { growth_bonus_bps: growthBonus } : {}),
        ...(t3Bonus !== undefined ? { t3_bonus_bps: t3Bonus } : {}),
        ...(cancelBefore !== undefined ? { cancel_before_days: cancelBefore } : {}),
        ...(referralFee !== undefined ? { referral_fee_pct: referralFee } : {}),
        ...(maxReferrals !== undefined ? { max_referrals: maxReferrals } : {}),
        ...(minReferral !== undefined ? { min_referral_amount: minReferral } : {}),
        one_time: trial ? true : Boolean(draft.one_time),
      }
      const metadata: Record<string, unknown> = {
        ...(draft.metadata ?? {}),
        ...(draft.min_amount === undefined && draft.max_amount === undefined
          ? {}
          : {
              min_amount: minimum,
              max_amount: maximum,
              min_deposit_cents: Math.round(minimum * 100),
              max_deposit_cents: Math.round(maximum * 100),
            }),
        ...cadence,
        ...controls,
        is_trial: trial,
        featured: Boolean(draft.featured),
      }
      delete metadata.early_exit_penalty_bps
      delete metadata.early_exit_fee_bps
      const payload = {
        name: draft.name,
        daily_rate_bps: Number(draft.daily_rate_bps),
        duration_days: durationDays,
        principal_returned: Boolean(draft.principal_returned),
        description: draft.description || '',
        ...(referralReward !== undefined ? { referral_reward: referralReward } : {}),
        featured: Boolean(draft.featured),
        is_trial: trial,
        ...cadence,
        ...controls,
        ...(Object.keys(metadata).length ? { metadata } : {}),
      }
      if (draft.id) await updateAdminPlan(draft.id, payload)
      else await createAdminPlan(payload)
      setDraft(null); await mutate()
      setMessage(draft.id ? 'Plan updated. Existing contracts keep their locked rate.' : 'Plan created.')
    } catch (saveError) {
      setFailure(saveError instanceof Error ? saveError.message : 'Unable to save plan.')
    } finally { setSaving(false) }
  }

  const togglePause = async (plan: AdminPlan) => {
    setTogglingId(plan.id); setMessage(''); setFailure('')
    try {
      const paused = pausedOf(plan)
      if (paused) await resumeAdminPlan(plan.id)
      else await pauseAdminPlan(plan.id)
      await mutate()
      setMessage(paused
        ? `"${plan.name}" is active again — new members can subscribe.`
        : `"${plan.name}" is paused. New subscriptions are blocked. Existing investments keep their locked terms until maturity.`)
    } catch (cause) {
      setFailure(cause instanceof Error ? cause.message : 'Unable to update pause state.')
    } finally { setTogglingId(null) }
  }

  const remove = async () => {
    if (!confirmDelete) return
    setRemoving(true); setMessage(''); setFailure('')
    try {
      await deleteAdminPlan(confirmDelete.id)
      await mutate()
      setMessage(`"${confirmDelete.name}" was removed from the catalogue.`)
      setConfirmDelete(null)
    } catch (cause) {
      setFailure(cause instanceof Error ? cause.message : 'Unable to delete plan.')
    } finally { setRemoving(false) }
  }

  const sync = async () => {
    setSyncing(true); setMessage(''); setFailure('')
    try {
      await syncAdminPlans()
      await mutate()
      setMessage('Live plan catalogue confirmed. No templates were applied.')
    } catch (cause) {
      setFailure(cause instanceof Error ? cause.message : 'Unable to sync plans.')
    } finally { setSyncing(false) }
  }

  const applyPreset = async () => {
    if (!window.confirm('Apply the standard 7-tier template? This updates rates, ranges, payout cadence, early-exit rules, and referral rewards for matching plans.')) return
    setApplyingPreset(true); setMessage(''); setFailure('')
    try {
      const result = await applyStandardPlanTemplate(plans)
      await mutate()
      setMessage(`Standard 7-tier preset applied: ${result.updated} updated, ${result.created} created, ${result.unchanged} unchanged.`)
    } catch (cause) {
      setFailure(cause instanceof Error ? cause.message : 'Unable to apply the standard plan preset.')
    } finally { setApplyingPreset(false) }
  }

  return <AdminShell eyebrow="Product controls" title="Investment Plans & Yield Tiers">
    <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end"><div><p className="max-w-2xl text-sm leading-6 text-slate-400">Create, edit, pause, or remove yield tiers. Pause blocks new subscriptions only — existing member contracts keep their locked rate until maturity.</p></div><div className="flex flex-wrap gap-3"><button disabled={syncing} onClick={sync} className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-700 px-4 py-2.5 text-sm font-semibold text-slate-200 hover:border-emerald-400/50 disabled:opacity-60">{syncing ? <RefreshCw className="animate-spin" size={16} /> : <RefreshCw size={16} />}{syncing ? 'Syncing…' : 'Sync plans'}</button><button disabled={applyingPreset || syncing} onClick={applyPreset} className="inline-flex items-center justify-center gap-2 rounded-lg border border-amber-400/40 bg-amber-400/10 px-4 py-2.5 text-sm font-semibold text-amber-200 hover:border-amber-300/60 disabled:opacity-60">{applyingPreset ? <RefreshCw className="animate-spin" size={16} /> : <Layers size={16} />}{applyingPreset ? 'Applying preset…' : 'Apply 7-tier preset'}</button><button onClick={() => setDraft(emptyPlan)} className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-400 px-4 py-2.5 text-sm font-semibold text-slate-950"><Plus size={16} /> Create New Plan</button></div></div>
    <div className="mt-6 grid gap-4 md:grid-cols-3"><Metric label="Total active plans" value={String(plans.length)} detail="Live yield tiers" tone="good" icon={Package} /><Metric label="Total AUM across plans" value={money(totals.aum)} detail="Locked principal" icon={Percent} /><Metric label="Active subscriptions" value={String(totals.investors)} detail="Currently earning" icon={CalendarClock} /></div>
    {message && <div role="status" className="mt-5 rounded-lg border border-emerald-400/20 bg-emerald-400/5 p-3 text-sm text-emerald-200">{message}</div>}
    {failure && <div role="alert" className="mt-5 rounded-lg border border-red-400/20 bg-red-400/5 p-3 text-sm text-red-200">{failure}</div>}
    {error && <div role="alert" className="mt-5 rounded-lg border border-red-400/20 bg-red-400/5 p-3 text-sm text-red-200">Unable to load plans. Check administrator access or the ledger admin API.</div>}
    <SectionCard title="Live plan catalogue" action={isLoading ? 'Loading' : `${plans.length} plans`} icon={Package}>
      <div className="overflow-x-auto"><table className="w-full min-w-[1180px] text-left text-sm"><thead className="border-b border-slate-800 text-[10px] uppercase tracking-[.16em] text-slate-500"><tr><th className="pb-3">Plan</th><th className="pb-3">Daily rate</th><th className="pb-3">Total yield</th><th className="pb-3">Tier range</th><th className="pb-3">Duration</th><th className="pb-3">Status</th><th className="pb-3">Settlement</th><th className="pb-3">Early exit</th><th className="pb-3">Referral</th><th className="pb-3">Investors</th><th className="pb-3">Locked AUM</th><th className="pb-3 text-right">Actions</th></tr></thead><tbody className="divide-y divide-slate-800/70">{isLoading ? Array.from({ length: 4 }).map((_, index) => <tr key={index}><td colSpan={12} className="py-5"><div className="h-5 animate-pulse rounded bg-slate-800" /></td></tr>) : plans.map(plan => {
        const paused = pausedOf(plan)
        return <tr key={plan.id}><td className="py-4 font-medium text-white">{plan.name}<span className="block text-xs text-slate-500">{plan.description}</span>{planControls(plan) && <span className="mt-1 block text-[10px] text-slate-500">{planControls(plan)}</span>}</td><td className="py-4 text-emerald-300">{rate(plan.daily_rate_bps)} / day<span className="block text-xs text-slate-500">{plan.daily_rate_bps} bps</span></td><td className="py-4 text-emerald-200">{totalYield(plan.daily_rate_bps, plan.duration_days)}%</td><td className="py-4 text-slate-300">{plan.min_amount ? money(Number(plan.min_amount) * 100) : '—'}{plan.max_amount ? ` – ${money(Number(plan.max_amount) * 100)}` : ' · no cap'}</td><td className="py-4 text-slate-300">{plan.duration_days} days</td><td className="py-4"><span className={`rounded-full px-2.5 py-1 text-xs ${paused ? 'bg-amber-400/10 text-amber-300' : 'bg-emerald-400/10 text-emerald-300'}`}>{paused ? 'Paused' : 'Active'}</span></td><td className="py-4"><span title={cadenceDescription(plan)} className="rounded-full bg-emerald-400/10 px-2.5 py-1 text-xs text-emerald-300">{cadenceLabel(plan)}</span><span className="mt-1 block text-xs text-slate-500">{plan.principal_returned ? 'Principal auto-returns' : 'Yield only'}</span></td><td className="py-4"><span className={plan.early_exit_allowed === false ? 'rounded-full bg-slate-700/60 px-2.5 py-1 text-xs text-slate-300' : 'rounded-full bg-emerald-400/10 px-2.5 py-1 text-xs text-emerald-300'}>{plan.early_exit_allowed === false ? 'No' : 'Yes'}</span></td><td className="py-4 text-slate-300">{Number(plan.referral_reward ?? 0) > 0 ? money(Number(plan.referral_reward) * 100) : '—'}</td><td className="py-4 text-slate-300">{plan.active_investments}</td><td className="py-4 text-slate-300">{money(plan.total_aum_cents)}</td><td className="py-4 text-right"><div className="inline-flex flex-wrap justify-end gap-2"><button onClick={() => setDraft(plan)} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-200 hover:border-emerald-400/50"><Pencil size={13} /> Edit</button><button disabled={togglingId === plan.id} onClick={() => togglePause(plan)} className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/30 px-3 py-2 text-xs text-amber-200 hover:border-amber-400/60 disabled:opacity-60">{togglingId === plan.id ? <RefreshCw className="animate-spin" size={13} /> : paused ? <Play size={13} /> : <Pause size={13} />}{paused ? 'Resume' : 'Pause'}</button><button onClick={() => { setFailure(''); setConfirmDelete(plan) }} className="inline-flex items-center gap-1.5 rounded-lg border border-red-400/30 px-3 py-2 text-xs text-red-300 hover:border-red-400/60"><Trash2 size={13} /> Remove</button></div></td></tr>
      })}</tbody></table>{!isLoading && plans.length === 0 && <div className="py-12 text-center text-sm text-slate-500"><Package size={20} className="mx-auto mb-2 text-slate-600" />No plans returned from the ledger yet.</div>}</div>
    </SectionCard>
    <div className="mt-6">
      <SectionCard title="Plan performance" action={performance.isLoading ? 'Loading' : performance.data ? 'Live ledger data' : 'Route pending'} icon={Percent}>
        <ReportTable rows={performanceRows} empty="No plan performance rows returned." maxColumns={7} />
      </SectionCard>
    </div>
    {draft && <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/75 p-4 backdrop-blur-sm sm:items-center"><form onSubmit={submit} className="w-full max-w-lg rounded-2xl border border-slate-700 bg-[#101a29] p-6 shadow-2xl"><div className="flex items-start justify-between"><div><p className="text-[10px] uppercase tracking-[.18em] text-emerald-300">{draft.id ? 'Edit plan' : 'New plan'}</p><h2 className="mt-2 text-xl font-semibold text-white">Investment Plan</h2></div><button type="button" onClick={() => setDraft(null)} aria-label="Close modal" className="rounded-lg p-2 text-slate-400 hover:bg-slate-800"><X size={18} /></button></div><div className="mt-6 grid gap-4 sm:grid-cols-2"><label className="sm:col-span-2"><span className="text-xs text-slate-400">Plan name</span><input required value={draft.name ?? ''} onChange={e => setDraft({ ...draft, name: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white" /></label><label><span className="text-xs text-slate-400">Daily rate (basis points)</span><input required min="1" type="number" value={draft.daily_rate_bps ?? ''} onChange={e => setDraft({ ...draft, daily_rate_bps: Number(e.target.value) })} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white" /><span className="mt-1 block text-xs text-emerald-300">{rate(Number(draft.daily_rate_bps) || 0)} per day</span></label><label><span className="text-xs text-slate-400">Duration in days</span><input required min="1" type="number" value={draft.duration_days ?? ''} onChange={e => setDraft({ ...draft, duration_days: Number(e.target.value) })} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white" /><span className="mt-1 block text-xs text-emerald-300">{totalYield(draft.daily_rate_bps, draft.duration_days)}% total over term</span></label><label><span className="text-xs text-slate-400">Settlement mode</span><select required value={draft.payout_mode ?? ''} onChange={e => setDraft({ ...draft, payout_mode: e.target.value as PayoutMode })} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white"><option value="" disabled>Select settlement mode</option><option value="upfront">Upfront</option><option value="daily">Daily</option><option value="weekly">Weekly</option><option value="biweekly">Biweekly</option><option value="monthly">Monthly</option><option value="at_maturity">At maturity</option></select>{isTrialPlan(draft) && <span className="mt-1 block text-xs text-slate-500">Trial follows the cadence selected here; daily is the standard.</span>}</label><label><span className="text-xs text-slate-400">Settlement interval (days)</span><input min="0" type="number" value={draft.settlement_interval_days ?? ''} onChange={e => setDraft({ ...draft, settlement_interval_days: Number(e.target.value) })} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white" /><span className="mt-1 block text-xs text-slate-500">0 = derive from mode</span></label><label><span className="text-xs text-slate-400">First settlement day</span><input min="0" type="number" value={draft.first_settlement_day ?? ''} onChange={e => setDraft({ ...draft, first_settlement_day: Number(e.target.value) })} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white" /></label><label><span className="text-xs text-slate-400">Monthly settlement day</span><input min="1" max="31" type="number" value={draft.settlement_day_of_month ?? ''} onChange={e => setDraft({ ...draft, settlement_day_of_month: Number(e.target.value) })} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white" /><span className="mt-1 block text-xs text-slate-500">Clamped to the last day in shorter months (e.g. Feb 28/29).</span></label><label><span className="text-xs text-slate-400">Minimum investment (USDT)</span><input min="0" type="number" value={draft.min_amount ?? ''} onChange={e => setDraft({ ...draft, min_amount: Number(e.target.value) })} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white" /></label><label><span className="text-xs text-slate-400">Maximum cap (USDT)</span><input min="0" type="number" value={draft.max_amount ?? ''} onChange={e => setDraft({ ...draft, max_amount: Number(e.target.value) })} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white" /><span className="mt-1 block text-xs text-slate-500">0 = no cap</span></label><label className="sm:col-span-2 flex items-center gap-3 rounded-lg border border-slate-700 bg-slate-900/50 p-3"><input type="checkbox" checked={draft.principal_returned !== false} onChange={e => setDraft({ ...draft, principal_returned: e.target.checked })} className="h-4 w-4 accent-emerald-400" /><span className="text-sm text-slate-200">Principal returned at maturity</span></label><label className="sm:col-span-2 flex items-center gap-3 rounded-lg border border-slate-700 bg-slate-900/50 p-3"><input type="checkbox" disabled={isTrialPlan(draft)} checked={!isTrialPlan(draft) && draft.early_exit_allowed !== false} onChange={e => setDraft({ ...draft, early_exit_allowed: e.target.checked })} className="h-4 w-4 accent-emerald-400 disabled:opacity-60" /><span className="text-sm text-slate-200">Partial early exit allowed<span className="mt-0.5 block text-[10px] text-slate-500">{isTrialPlan(draft) ? 'Trial plans do not allow early exit.' : 'Members can exit part of the principal before maturity. The penalty comes from fee settings.'}</span></span></label><label className="sm:col-span-2"><span className="text-xs text-slate-400">Referral reward (USDT)</span><input min="0" type="number" value={draft.referral_reward ?? ''} onChange={e => setDraft({ ...draft, referral_reward: Number(e.target.value) })} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white" /><span className="mt-1 block text-xs text-slate-500">Paid once per referred user per tier when the invitee activates this plan. Use 0 for none.</span></label><label><span className="text-xs text-slate-400">Lock boost bonus (bps)</span><input min="0" type="number" value={draft.lock_boost_bps ?? ''} onChange={e => setDraft({ ...draft, lock_boost_bps: Number(e.target.value) })} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white" /><span className="mt-1 block text-xs text-slate-500">Extra daily rate during extension days.</span></label><label><span className="text-xs text-slate-400">Growth bonus (bps)</span><input min="0" type="number" value={draft.growth_bonus_bps ?? ''} onChange={e => setDraft({ ...draft, growth_bonus_bps: Number(e.target.value) })} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white" /><span className="mt-1 block text-xs text-slate-500">Added to the daily rate in growth mode.</span></label><label><span className="text-xs text-slate-400">T-3 offer bonus (bps)</span><input min="0" type="number" value={draft.t3_bonus_bps ?? ''} onChange={e => setDraft({ ...draft, t3_bonus_bps: Number(e.target.value) })} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white" /><span className="mt-1 block text-xs text-slate-500">Bonus for accepting the maturity offer.</span></label><label><span className="text-xs text-slate-400">Cancel before (days)</span><input min="0" type="number" value={draft.cancel_before_days ?? ''} onChange={e => setDraft({ ...draft, cancel_before_days: Number(e.target.value) })} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white" /><span className="mt-1 block text-xs text-slate-500">Auto-rollover cut-off before maturity.</span></label><label><span className="text-xs text-slate-400">Referral fee (%)</span><input min="0" step="0.01" type="number" value={draft.referral_fee_pct ?? ''} onChange={e => setDraft({ ...draft, referral_fee_pct: Number(e.target.value) })} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white" /></label><label><span className="text-xs text-slate-400">Max referrals</span><input min="0" type="number" value={draft.max_referrals ?? ''} onChange={e => setDraft({ ...draft, max_referrals: Number(e.target.value) })} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white" /><span className="mt-1 block text-xs text-slate-500">0 = no plan-specific cap.</span></label><label><span className="text-xs text-slate-400">Min referral amount (USDT)</span><input min="0" type="number" value={draft.min_referral_amount ?? ''} onChange={e => setDraft({ ...draft, min_referral_amount: Number(e.target.value) })} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white" /></label><label className="sm:col-span-2 flex items-center gap-3 rounded-lg border border-slate-700 bg-slate-900/50 p-3"><input type="checkbox" disabled={isTrialPlan(draft)} checked={isTrialPlan(draft) || draft.one_time === true} onChange={e => setDraft({ ...draft, one_time: e.target.checked })} className="h-4 w-4 accent-emerald-400 disabled:opacity-60" /><span className="text-sm text-slate-200">One-time plan<span className="mt-0.5 block text-[10px] text-slate-500">{isTrialPlan(draft) ? 'Trial is always one-time.' : 'Each member can subscribe once.'}</span></span></label><label className="sm:col-span-2 flex items-center gap-3 rounded-lg border border-slate-700 bg-slate-900/50 p-3"><input type="checkbox" checked={draft.featured === true} onChange={e => setDraft({ ...draft, featured: e.target.checked })} className="h-4 w-4 accent-emerald-400" /><span className="text-sm text-slate-200">Featured tier — highlighted on the plans page</span></label></div>{draft.id && <p className="mt-4 text-xs leading-5 text-amber-200/80">Existing active user contracts retain their original locked rate; new rates apply to subsequent subscriptions.</p>}<div className="mt-6 flex justify-end gap-3"><button type="button" onClick={() => setDraft(null)} className="rounded-lg border border-slate-700 px-4 py-2.5 text-sm text-slate-300">Cancel</button><button disabled={saving} className="inline-flex items-center gap-2 rounded-lg bg-emerald-400 px-4 py-2.5 text-sm font-semibold text-slate-950">{saving && <RefreshCw className="animate-spin" size={15} />}{saving ? 'Saving…' : draft.id ? 'Save changes' : 'Create plan'}</button></div></form></div>}
    {confirmDelete && <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/75 p-4 backdrop-blur-sm sm:items-center"><div role="alertdialog" aria-label="Confirm plan removal" className="w-full max-w-md rounded-2xl border border-red-400/30 bg-[#101a29] p-6 shadow-2xl"><div className="flex items-start gap-3"><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-red-400/10 text-red-300"><Trash2 size={18} /></span><div><h2 className="text-lg font-semibold text-white">Remove “{confirmDelete.name}”?</h2><p className="mt-2 text-sm leading-6 text-slate-400">This calls DELETE /fn_admin_plan/{'{id}'}. The catalogue stops offering the plan. Existing investments keep their locked terms until maturity.</p></div></div><div className="mt-6 flex justify-end gap-3"><button onClick={() => setConfirmDelete(null)} className="rounded-lg border border-slate-700 px-4 py-2.5 text-sm text-slate-300">Cancel</button><button onClick={remove} disabled={removing} className="inline-flex items-center gap-2 rounded-lg bg-red-400 px-4 py-2.5 text-sm font-semibold text-slate-950 disabled:opacity-70">{removing && <RefreshCw className="animate-spin" size={15} />}{removing ? 'Removing…' : 'Remove plan'}</button></div></div></div>}
  </AdminShell>
}

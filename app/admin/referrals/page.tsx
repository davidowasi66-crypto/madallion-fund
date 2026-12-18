'use client'

import useSWR from 'swr'
import { useMemo, useState } from 'react'
import { CheckCircle2, Gift, Pencil, Plus, RefreshCw, Trash2, UsersRound, Wallet, X } from 'lucide-react'
import { AdminShell, Metric, SectionCard } from '@/components/admin-shell'
import { getAdminPlans, type AdminPlan } from '@/lib/admin-plans-api'
import {
  createAdminReferral,
  deleteAdminReferral,
  getAdminReferrals,
  updateAdminReferral,
  type AdminReferral,
} from '@/lib/admin-referrals-api'
import { formatTimestamp } from '@/lib/pending-route'

type Draft = {
  id?: number | string
  referrer_user_id: string
  referred_user_id: string
  plan_id: string
  investment_id: string
  reward_amount: string
  status: string
  credit_wallet: boolean
}

const emptyDraft: Draft = {
  referrer_user_id: '',
  referred_user_id: '',
  plan_id: '',
  investment_id: '',
  reward_amount: '',
  status: 'qualified',
  credit_wallet: true,
}

const money = (cents?: number) =>
  `${((Number(cents) || 0) / 100).toLocaleString('en-US', { maximumFractionDigits: 2 })} USDT`

const statusTone = (status?: string) => {
  switch (String(status ?? '').toLowerCase()) {
    case 'settled':
      return 'bg-emerald-400/10 text-emerald-300'
    case 'qualified':
      return 'bg-sky-400/10 text-sky-300'
    case 'rejected':
      return 'bg-red-400/10 text-red-300'
    default:
      return 'bg-amber-400/10 text-amber-300'
  }
}

const userLabel = (name?: string, id?: number, email?: string) =>
  name || (id ? `User #${id}` : email || '—')

export default function ReferralsAdminPage() {
  const { data: referrals = [], error, isLoading, mutate } = useSWR('admin-referrals', getAdminReferrals)
  const { data: plans = [] } = useSWR('admin-plans-function', getAdminPlans)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [confirmDelete, setConfirmDelete] = useState<AdminReferral | null>(null)
  const [statusFilter, setStatusFilter] = useState('all')
  const [saving, setSaving] = useState(false)
  const [removing, setRemoving] = useState(false)
  const [message, setMessage] = useState('')
  const [failure, setFailure] = useState('')

  const metrics = useMemo(() => {
    const settled = referrals.filter((row) => String(row.status).toLowerCase() === 'settled').length
    const qualified = referrals.filter((row) =>
      ['qualified', 'settled'].includes(String(row.status).toLowerCase()),
    ).length
    const rewards = referrals.reduce((sum, row) => sum + (Number(row.reward_amount) || 0), 0)
    return { total: referrals.length, qualified, settled, rewards }
  }, [referrals])

  const visible = useMemo(
    () =>
      statusFilter === 'all'
        ? referrals
        : referrals.filter((row) => String(row.status).toLowerCase() === statusFilter),
    [referrals, statusFilter],
  )

  const openCreate = () => {
    setFailure('')
    setDraft({ ...emptyDraft })
  }

  const openEdit = (referral: AdminReferral) => {
    setFailure('')
    setDraft({
      id: referral.id,
      referrer_user_id: referral.referrer_user_id ? String(referral.referrer_user_id) : '',
      referred_user_id: referral.referred_user_id ? String(referral.referred_user_id) : '',
      plan_id: referral.plan_id ? String(referral.plan_id) : '',
      investment_id: referral.investment_id ? String(referral.investment_id) : '',
      reward_amount: referral.reward_amount ? String(referral.reward_amount / 100) : '',
      status: String(referral.status ?? 'qualified'),
      credit_wallet: false,
    })
  }

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!draft) return
    const referrer = Number(draft.referrer_user_id)
    const referred = Number(draft.referred_user_id)
    const planId = Number(draft.plan_id)
    const investmentId = draft.investment_id ? Number(draft.investment_id) : undefined
    const reward = Math.round(Number(draft.reward_amount) * 100)
    if (!Number.isFinite(referrer) || referrer <= 0 || !Number.isFinite(referred) || referred <= 0) {
      setFailure('Referrer and referred user IDs are required.')
      return
    }
    if (!Number.isFinite(planId) || planId <= 0) {
      setFailure('Select the plan that triggered the referral.')
      return
    }
    if (!Number.isFinite(reward) || reward <= 0) {
      setFailure('Enter a reward amount greater than zero.')
      return
    }
    setSaving(true)
    setMessage('')
    setFailure('')
    try {
      if (draft.id != null) {
        await updateAdminReferral(draft.id, { status: draft.status, reward_amount: reward })
        setMessage('Referral updated.')
      } else {
        await createAdminReferral({
          referrer_user_id: referrer,
          referred_user_id: referred,
          plan_id: planId,
          ...(investmentId && Number.isFinite(investmentId) ? { investment_id: investmentId } : {}),
          reward_amount: reward,
          status: draft.status,
          credit_wallet: draft.credit_wallet,
        })
        setMessage('Referral created and credited.')
      }
      setDraft(null)
      await mutate()
    } catch (cause) {
      setFailure(cause instanceof Error ? cause.message : 'Unable to save the referral.')
    } finally {
      setSaving(false)
    }
  }

  const remove = async () => {
    if (!confirmDelete) return
    setRemoving(true)
    setMessage('')
    setFailure('')
    try {
      await deleteAdminReferral(confirmDelete.id)
      await mutate()
      setMessage('Referral deleted.')
      setConfirmDelete(null)
    } catch (cause) {
      setFailure(cause instanceof Error ? cause.message : 'Unable to delete the referral.')
    } finally {
      setRemoving(false)
    }
  }

  return (
    <AdminShell eyebrow="People controls" title="Referral Ledger">
      <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
        <p className="max-w-2xl text-sm leading-6 text-slate-400">
          Review referral lifecycle records, manually grant rewards, release or reject clawbacks, and remove
          fraudulent entries. Reward amounts are stored in minor units; the form accepts USDT.
        </p>
        <button
          onClick={openCreate}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-400 px-4 py-2.5 text-sm font-semibold text-slate-950"
        >
          <Plus size={16} /> New referral
        </button>
      </div>

      <div className="mt-6 grid gap-4 md:grid-cols-4">
        <Metric label="Referral records" value={String(metrics.total)} detail="All lifecycle states" icon={UsersRound} />
        <Metric label="Qualified" value={String(metrics.qualified)} detail="Qualified or settled" tone="good" icon={CheckCircle2} />
        <Metric label="Settled" value={String(metrics.settled)} detail="Rewards released" tone="good" icon={Wallet} />
        <Metric label="Reward value" value={money(metrics.rewards)} detail="Recorded referral rewards" icon={Gift} />
      </div>

      {message && <div role="status" className="mt-5 rounded-lg border border-emerald-400/20 bg-emerald-400/5 p-3 text-sm text-emerald-200">{message}</div>}
      {failure && <div role="alert" className="mt-5 rounded-lg border border-red-400/20 bg-red-400/5 p-3 text-sm text-red-200">{failure}</div>}
      {error && <div role="alert" className="mt-5 rounded-lg border border-red-400/20 bg-red-400/5 p-3 text-sm text-red-200">Unable to load referrals. Check administrator access or the ledger admin API.</div>}

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[.18em] text-slate-500">Referral records</p>
          <p className="mt-1 text-sm text-slate-400">Filter by lifecycle status.</p>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value)}
            className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-200"
            aria-label="Filter referrals by status"
          >
            <option value="all">All statuses</option>
            <option value="pending">Pending</option>
            <option value="qualified">Qualified</option>
            <option value="settled">Settled</option>
            <option value="rejected">Rejected</option>
          </select>
          <span className="text-xs text-slate-500">{isLoading ? 'Loading' : `${visible.length} rows`}</span>
        </div>
      </div>

      <div className="mt-3">
        <SectionCard
          title="Referral records"
          action={isLoading ? 'Loading' : `${visible.length} rows`}
          icon={Gift}
        >
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] text-left text-sm">
              <thead className="border-b border-slate-800 text-[10px] uppercase tracking-[.16em] text-slate-500">
                <tr>
                  <th className="pb-3">Referral</th>
                  <th className="pb-3">Referrer</th>
                  <th className="pb-3">Referred</th>
                  <th className="pb-3">Plan</th>
                  <th className="pb-3">Reward</th>
                  <th className="pb-3">Status</th>
                  <th className="pb-3">Created</th>
                  <th className="pb-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {isLoading
                  ? Array.from({ length: 4 }).map((_, index) => (
                      <tr key={index}>
                        <td colSpan={8} className="py-5">
                          <div className="h-5 animate-pulse rounded bg-slate-800" />
                        </td>
                      </tr>
                    ))
                  : visible.map((referral) => (
                      <tr key={String(referral.id)}>
                        <td className="py-4 text-slate-300">
                          #{String(referral.id)}
                          {referral.investment_id && (
                            <span className="block text-xs text-slate-500">Investment #{referral.investment_id}</span>
                          )}
                        </td>
                        <td className="py-4 text-slate-200">
                          {userLabel(referral.referrer_name, referral.referrer_user_id, referral.referrer_email)}
                          {referral.referrer_email && (
                            <span className="block text-xs text-slate-500">{referral.referrer_email}</span>
                          )}
                        </td>
                        <td className="py-4 text-slate-200">
                          {userLabel(referral.referred_name, referral.referred_user_id, referral.referred_email)}
                          {referral.referred_email && (
                            <span className="block text-xs text-slate-500">{referral.referred_email}</span>
                          )}
                        </td>
                        <td className="py-4 text-slate-300">
                          {referral.plan_name || (referral.plan_id ? `Plan #${referral.plan_id}` : '—')}
                        </td>
                        <td className="py-4 text-emerald-300">{money(referral.reward_amount)}</td>
                        <td className="py-4">
                          <span className={`rounded-full px-2.5 py-1 text-xs ${statusTone(referral.status)}`}>
                            {referral.status}
                          </span>
                          {referral.clawback_until && (
                            <span className="mt-1 block text-[10px] text-slate-500">
                              Clawback until {formatTimestamp(referral.clawback_until)}
                            </span>
                          )}
                        </td>
                        <td className="py-4 text-slate-400">{formatTimestamp(referral.created_at)}</td>
                        <td className="py-4 text-right">
                          <div className="inline-flex flex-wrap justify-end gap-2">
                            <button
                              onClick={() => openEdit(referral)}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-200 hover:border-emerald-400/50"
                            >
                              <Pencil size={13} /> Edit
                            </button>
                            <button
                              onClick={() => {
                                setFailure('')
                                setConfirmDelete(referral)
                              }}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-red-400/30 px-3 py-2 text-xs text-red-300 hover:border-red-400/60"
                            >
                              <Trash2 size={13} /> Delete
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
              </tbody>
            </table>
            {!isLoading && visible.length === 0 && (
              <div className="py-12 text-center text-sm text-slate-500">
                <Gift size={20} className="mx-auto mb-2 text-slate-600" />
                No referral records match this filter.
              </div>
            )}
          </div>
        </SectionCard>
      </div>

      {draft && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/75 p-4 backdrop-blur-sm sm:items-center">
          <form
            onSubmit={submit}
            className="w-full max-w-lg rounded-2xl border border-slate-700 bg-[#101a29] p-6 shadow-2xl"
          >
            <div className="flex items-start justify-between">
              <div>
                <p className="text-[10px] uppercase tracking-[.18em] text-emerald-300">
                  {draft.id != null ? 'Edit referral' : 'New referral'}
                </p>
                <h2 className="mt-2 text-xl font-semibold text-white">
                  {draft.id != null ? 'Update referral record' : 'Grant a referral reward'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setDraft(null)}
                aria-label="Close modal"
                className="rounded-lg p-2 text-slate-400 hover:bg-slate-800"
              >
                <X size={18} />
              </button>
            </div>

            <div className="mt-6 grid gap-4 sm:grid-cols-2">
              <label>
                <span className="text-xs text-slate-400">Referrer user ID</span>
                <input
                  required
                  min="1"
                  type="number"
                  disabled={draft.id != null}
                  value={draft.referrer_user_id}
                  onChange={(event) => setDraft({ ...draft, referrer_user_id: event.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white disabled:opacity-60"
                />
              </label>
              <label>
                <span className="text-xs text-slate-400">Referred user ID</span>
                <input
                  required
                  min="1"
                  type="number"
                  disabled={draft.id != null}
                  value={draft.referred_user_id}
                  onChange={(event) => setDraft({ ...draft, referred_user_id: event.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white disabled:opacity-60"
                />
              </label>
              <label>
                <span className="text-xs text-slate-400">Plan</span>
                <select
                  required
                  disabled={draft.id != null}
                  value={draft.plan_id}
                  onChange={(event) => setDraft({ ...draft, plan_id: event.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white disabled:opacity-60"
                >
                  <option value="">Select a plan</option>
                  {plans.filter((plan) => plan.id != null).map((plan: AdminPlan) => (
                    <option key={plan.id} value={plan.id}>
                      {plan.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <span className="text-xs text-slate-400">Investment ID (optional)</span>
                <input
                  min="1"
                  type="number"
                  disabled={draft.id != null}
                  value={draft.investment_id}
                  onChange={(event) => setDraft({ ...draft, investment_id: event.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white disabled:opacity-60"
                />
              </label>
              <label>
                <span className="text-xs text-slate-400">Reward amount (USDT)</span>
                <input
                  required
                  min="0.01"
                  step="0.01"
                  type="number"
                  value={draft.reward_amount}
                  onChange={(event) => setDraft({ ...draft, reward_amount: event.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white"
                />
                <span className="mt-1 block text-xs text-slate-500">Sent to the ledger in minor units.</span>
              </label>
              <label>
                <span className="text-xs text-slate-400">Status</span>
                <select
                  value={draft.status}
                  onChange={(event) => setDraft({ ...draft, status: event.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white"
                >
                  <option value="pending">Pending</option>
                  <option value="qualified">Qualified</option>
                  <option value="settled">Settled</option>
                  <option value="rejected">Rejected</option>
                </select>
              </label>
              {draft.id == null && (
                <label className="sm:col-span-2 flex items-center gap-3 rounded-lg border border-slate-700 bg-slate-900/50 p-3">
                  <input
                    type="checkbox"
                    checked={draft.credit_wallet}
                    onChange={(event) => setDraft({ ...draft, credit_wallet: event.target.checked })}
                    className="h-4 w-4 accent-emerald-400"
                  />
                  <span className="text-sm text-slate-200">
                    Credit the referrer wallet now
                    <span className="mt-0.5 block text-[10px] text-slate-500">
                      Posts a double-entry transaction through the ledger.
                    </span>
                  </span>
                </label>
              )}
            </div>

            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setDraft(null)}
                className="rounded-lg border border-slate-700 px-4 py-2.5 text-sm text-slate-300"
              >
                Cancel
              </button>
              <button
                disabled={saving}
                className="inline-flex items-center gap-2 rounded-lg bg-emerald-400 px-4 py-2.5 text-sm font-semibold text-slate-950 disabled:opacity-70"
              >
                {saving && <RefreshCw className="animate-spin" size={15} />}
                {saving ? 'Saving…' : draft.id != null ? 'Save changes' : 'Create referral'}
              </button>
            </div>
          </form>
        </div>
      )}

      {confirmDelete && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/75 p-4 backdrop-blur-sm sm:items-center">
          <div
            role="alertdialog"
            aria-label="Confirm referral deletion"
            className="w-full max-w-md rounded-2xl border border-red-400/30 bg-[#101a29] p-6 shadow-2xl"
          >
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-red-400/10 text-red-300">
                <Trash2 size={18} />
              </span>
              <div>
                <h2 className="text-lg font-semibold text-white">Delete referral #{String(confirmDelete.id)}?</h2>
                <p className="mt-2 text-sm leading-6 text-slate-400">
                  This calls DELETE /fn_admin_referral/{String(confirmDelete.id)}. Use it only for erroneous or
                  fraudulent entries.
                </p>
              </div>
            </div>
            <div className="mt-6 flex justify-end gap-3">
              <button
                onClick={() => setConfirmDelete(null)}
                className="rounded-lg border border-slate-700 px-4 py-2.5 text-sm text-slate-300"
              >
                Cancel
              </button>
              <button
                onClick={remove}
                disabled={removing}
                className="inline-flex items-center gap-2 rounded-lg bg-red-400 px-4 py-2.5 text-sm font-semibold text-slate-950 disabled:opacity-70"
              >
                {removing && <RefreshCw className="animate-spin" size={15} />}
                {removing ? 'Deleting…' : 'Delete referral'}
              </button>
            </div>
          </div>
        </div>
      )}
    </AdminShell>
  )
}

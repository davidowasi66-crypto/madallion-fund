'use client'

import { useState } from 'react'
import { Bell, Check, CheckCircle2, Clock3, ShieldCheck, Wallet } from 'lucide-react'
import {
  approveMaturityPayout,
  markMaturityPayoutPaid,
  notifyMaturityPayout,
  prepareMaturityPayout,
} from '@/lib/maturity-payout-api'
import type { MaturityRow, MaturityStage } from '@/lib/maturity-payout-model'

const statusText = (value: unknown) => String(value ?? '').toLowerCase()

export function StageTrail({ stage }: { stage: MaturityStage }) {
  const steps = ['Pending review', 'Approved', 'Paid']
  const active = stage === 'pending-review' ? 0 : stage === 'approved' ? 1 : stage === 'paid' ? 2 : -1
  return (
    <div className="flex flex-wrap items-center gap-1.5" aria-label={`Payout status: ${stage}`}>
      {steps.map((step, index) => {
        const done = active >= index
        return (
          <span key={step} className="inline-flex items-center gap-1.5">
            <span className={`inline-flex items-center gap-1 rounded-full px-2 py-1 text-[9px] font-bold uppercase tracking-[.08em] ${
              done ? 'bg-emerald-400/15 text-emerald-300' : 'bg-slate-800 text-slate-500'
            }`}>
              {done ? <Check size={10} aria-hidden="true" /> : <Clock3 size={10} aria-hidden="true" />}
              {step}
            </span>
            {index < steps.length - 1 && <span className={`h-px w-3 ${active > index ? 'bg-emerald-400/50' : 'bg-slate-700'}`} />}
          </span>
        )
      })}
      {stage === 'exception' && <span className="rounded-full bg-red-400/10 px-2 py-1 text-[9px] font-bold uppercase tracking-[.08em] text-red-300">Exception</span>}
      {stage === 'upcoming' && <span className="rounded-full bg-amber-400/10 px-2 py-1 text-[9px] font-bold uppercase tracking-[.08em] text-amber-200">Flagged</span>}
    </div>
  )
}

export function MaturityPayoutActions({ row, onRefresh }: { row: MaturityRow; onRefresh: () => Promise<unknown> }) {
  const [busy, setBusy] = useState<'notify' | 'prepare' | 'approve' | 'pay' | null>(null)
  const [payoutRef, setPayoutRef] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const pendingId = row.pending?.id
  const pendingStatus = statusText(row.pending?.status)

  async function notify() {
    if (row.userId == null) return
    setBusy('notify')
    setMessage('')
    setError('')
    try {
      const result = await notifyMaturityPayout({
        userId: row.userId,
        investmentId: row.investment.id,
        amount: row.amount,
        maturityAt: row.maturity,
        planName: row.investment.plan?.name,
      })
      if (!result) {
        setError('Unable to create the maturity notification right now.')
        return
      }
      if (result.success === false) {
        setError(result.message ?? 'The notification could not be created.')
        return
      }
      setMessage('Member notified with amount and payout date.')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to notify this member.')
    } finally {
      setBusy(null)
    }
  }

  async function prepare() {
    if (row.userId == null || row.amount <= 0) return
    setBusy('prepare')
    setMessage('')
    setError('')
    try {
      const result = await prepareMaturityPayout({
        userId: row.userId,
        investmentId: row.investment.id,
        amount: row.amount,
        maturityAt: row.maturity,
        planName: row.investment.plan?.name,
      })
      if (!result) {
        setError('Unable to create the maturity payout record right now.')
        return
      }
      if (result.success === false) {
        setError(result.message ?? 'The payout record could not be created.')
        return
      }
      setMessage(`Payout ${result.reference ?? 'record'} created for review.`)
      await onRefresh()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to prepare this payout.')
    } finally {
      setBusy(null)
    }
  }

  async function approve() {
    if (pendingId == null) return
    setBusy('approve')
    setMessage('')
    setError('')
    try {
      const result = await approveMaturityPayout(pendingId, `Maturity payout for investment #${row.investment.id}`)
      if (!result) {
        setError('Unable to approve this payout right now.')
        return
      }
      if (result.status === 'failed') {
        setError(result.message ?? 'The approval service rejected this payout.')
        return
      }
      setMessage(result.requiresSecondApprover ? 'Approved. A second approver must confirm before payment.' : 'Payout approved.')
      await onRefresh()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to approve this payout.')
    } finally {
      setBusy(null)
    }
  }

  async function pay() {
    if (pendingId == null || !payoutRef.trim()) return
    setBusy('pay')
    setMessage('')
    setError('')
    try {
      const result = await markMaturityPayoutPaid(pendingId, payoutRef.trim(), `Maturity payout for investment #${row.investment.id}`)
      if (!result) {
        setError('Unable to mark this payout paid right now.')
        return
      }
      if (result.status === 'failed') {
        setError(result.message ?? 'The payment service rejected this payout.')
        return
      }
      setMessage('Payout marked paid. The ledger and member dashboard will refresh.')
      setPayoutRef('')
      await onRefresh()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to mark this payout paid.')
    } finally {
      setBusy(null)
    }
  }

  if (row.stage === 'paid') {
    return <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-300"><CheckCircle2 size={13} aria-hidden="true" /> Paid</span>
  }

  return (
    <div className="min-w-[13rem] space-y-2">
      <div className="flex flex-wrap gap-1.5">
        {(!row.pending || /fail|reject|cancel/.test(pendingStatus)) && row.userId != null && row.amount > 0 && (
          <button type="button" disabled={busy != null} onClick={() => void prepare()} className="inline-flex items-center gap-1 rounded-lg bg-emerald-400/15 px-2 py-1.5 text-[10px] font-semibold text-emerald-300 disabled:opacity-50">
            <Wallet size={11} aria-hidden="true" /> {busy === 'prepare' ? 'Preparing…' : row.pending ? 'Prepare replacement' : 'Prepare payout'}
          </button>
        )}
        {row.pending && !/approv|paid|settled|complete|fail|reject|cancel/.test(pendingStatus) && (
          <button type="button" disabled={busy != null} onClick={() => void approve()} className="inline-flex items-center gap-1 rounded-lg bg-emerald-400/15 px-2 py-1.5 text-[10px] font-semibold text-emerald-300 disabled:opacity-50">
            <ShieldCheck size={11} aria-hidden="true" /> {busy === 'approve' ? 'Approving…' : 'Approve'}
          </button>
        )}
        {row.userId != null && (
          <button type="button" disabled={busy != null} onClick={() => void notify()} className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-2 py-1.5 text-[10px] font-semibold text-slate-300 disabled:opacity-50">
            <Bell size={11} aria-hidden="true" /> {busy === 'notify' ? 'Notifying…' : 'Notify'}
          </button>
        )}
      </div>
      {row.pending && /approv/.test(pendingStatus) && (
        <div className="flex gap-1.5">
          <input value={payoutRef} onChange={(event) => setPayoutRef(event.target.value)} placeholder="Payout ref" aria-label="Payout reference" className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-[10px] text-slate-200" />
          <button type="button" disabled={busy != null || !payoutRef.trim()} onClick={() => void pay()} className="rounded-lg bg-[#C7A566] px-2 py-1.5 text-[10px] font-bold text-[#171208] disabled:opacity-50">
            {busy === 'pay' ? 'Paying…' : 'Mark paid'}
          </button>
        </div>
      )}
      {message && <p role="status" className="text-[10px] leading-4 text-emerald-300">{message}</p>}
      {error && <p role="alert" className="text-[10px] leading-4 text-red-300">{error}</p>}
    </div>
  )
}

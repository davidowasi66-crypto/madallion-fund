'use client'

import { useState } from 'react'
import { Check, X } from 'lucide-react'
import { APPROVAL_REASONS, approvalErrorMessage, payWithdrawal, submitApprovalDecision, type ApprovalDecision, type ApprovalKind } from '@/lib/approval-review-api'
import { broadcastTelegramProof } from '@/lib/telegram-client'

type PendingItem = {
  id: string | number
  reference?: string
  channel?: string | null
  amount?: number | string
  currency?: string | null
  tx_hash?: string | null
  partner_name?: string | null
  user?: { name?: string | null } | null
}

function broadcastSettledItem(kind: 'deposit' | 'withdrawal', item: PendingItem) {
  const amount = Number(item.amount ?? 0)
  if (!(amount > 0)) return Promise.resolve('skipped' as const)
  const origin = window.location.origin
  const id = String(item.id)
  const channel = String(item.channel ?? '').toLowerCase()
  return broadcastTelegramProof({
    kind,
    amount,
    asset: item.currency ?? 'USDT',
    network: channel === 'crypto' ? item.partner_name ?? '' : '',
    member: item.user?.name ?? '',
    reference: item.reference ?? id,
    txHash: item.tx_hash ?? '',
    ...(kind === 'withdrawal'
      ? { verifyUrl: `${origin}/proof?withdrawal_id=${encodeURIComponent(id)}` }
      : {}),
    plansUrl: `${origin}/plans`,
  })
}

export function ApprovalDecisionForm({
  kind,
  item,
  onRecorded,
}: {
  kind: ApprovalKind
  item: PendingItem
  onRecorded: () => Promise<unknown>
}) {
  const [reason, setReason] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState<ApprovalDecision | null>(null)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  async function decide(decision: ApprovalDecision) {
    if (!reason) {
      setError('Pick a reason before recording a decision.')
      return
    }
    setBusy(decision)
    setError('')
    setMessage('')
    try {
      const result = await submitApprovalDecision({
        kind,
        id: item.id,
        reference: item.reference,
        decision,
        reason,
        note,
      })

      if (!result) {
        setError('Unable to record this approval decision right now. The request remains pending.')
        return
      }
      if (result.status === 'failed') {
        setError(approvalErrorMessage(result.message ?? 'The approval service rejected this decision.'))
        return
      }
      let statusMessage =
        result.message ??
        (result.requiresSecondApprover
          ? 'Decision recorded. A second approver must confirm before money moves.'
          : decision === 'approve'
            ? 'Approved and recorded with a reason.'
            : 'Rejected and recorded with a reason.')

      const channel = String(item.channel ?? '').toLowerCase()
      const settled = /approved|paid|settled|completed|posted/i.test(result.status ?? '')
      const shouldBroadcast = decision === 'approve' && !result.requiresSecondApprover && settled
      const broadcastKind =
        shouldBroadcast && kind === 'deposits'
          ? 'deposit'
          : shouldBroadcast && kind === 'withdrawals' && channel !== 'crypto'
            ? 'withdrawal'
            : null
      if (broadcastKind) {
        const broadcast = await broadcastSettledItem(broadcastKind, item)
        if (broadcast === 'sent') statusMessage += ' Telegram post sent.'
        if (broadcast === 'unconfigured') statusMessage += ' Telegram bot is not configured.'
      }

      setMessage(statusMessage)
      setReason('')
      setNote('')
      await onRecorded()
    } catch (cause) {
      setError(approvalErrorMessage(cause))
    } finally {
      setBusy(null)
    }
  }

  async function payViaCryptoChief() {
    if (!reason) {
      setError('Pick a reason before recording a decision.')
      return
    }
    setBusy('pay')
    setError('')
    setMessage('')
    try {
      const reasonLabel = APPROVAL_REASONS.find((option) => option.value === reason)?.label ?? reason
      const result = await payWithdrawal({
        withdrawalId: item.id,
        reason: [reasonLabel, note.trim()].filter(Boolean).join(' — '),
      })
      if (result.status === 'paid') {
        setMessage('Paid via Crypto Chief. The ledger is settled and the fee is retained.')
      } else if (result.status === 'queued_for_topup') {
        setMessage(`Queued for top-up. Vault balance ${result.plan?.vaultBalance ?? '—'} ${result.plan?.asset ?? ''} is below the net payout; an admin alert was stored.`)
      } else {
        setMessage(`Payout status: ${result.status}`)
      }
      setReason('')
      setNote('')
      await onRecorded()
    } catch (cause) {
      setError(approvalErrorMessage(cause))
    } finally {
      setBusy(null)
    }
  }

  const isCryptoWithdrawal = kind === 'withdrawals' && String(item.channel ?? '').toLowerCase() === 'crypto'

  return (
    <div className="min-w-[15rem] space-y-2">
      <select
        value={reason}
        onChange={(event) => {
          setReason(event.target.value)
          setError('')
        }}
        aria-label={`Reason for ${item.reference ?? 'this request'}`}
        className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs text-slate-200"
      >
        <option value="">Select a reason…</option>
        {APPROVAL_REASONS.map((option) => (
          <option key={option.value} value={option.value}>{option.label}</option>
        ))}
      </select>
      <input
        value={note}
        onChange={(event) => setNote(event.target.value)}
        placeholder="Note (optional)"
        aria-label="Approval note"
        className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs text-slate-200"
      />
      <div className="flex gap-2">
        {isCryptoWithdrawal ? (
          <button
            type="button"
            disabled={busy != null || !reason}
            onClick={() => void payViaCryptoChief()}
            className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/15 px-2.5 py-1.5 text-xs text-emerald-300 disabled:opacity-50"
          >
            <Check size={13} aria-hidden="true" /> {busy === 'pay' ? 'Paying…' : 'Pay via Crypto Chief'}
          </button>
        ) : (
          <button
            type="button"
            disabled={busy != null || !reason}
            onClick={() => void decide('approve')}
            className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/15 px-2.5 py-1.5 text-xs text-emerald-300 disabled:opacity-50"
          >
            <Check size={13} aria-hidden="true" /> {busy === 'approve' ? 'Saving…' : 'Approve'}
          </button>
        )}
        <button
          type="button"
          disabled={busy != null || !reason}
          onClick={() => void decide('reject')}
          className="inline-flex items-center gap-1 rounded-lg bg-red-500/15 px-2.5 py-1.5 text-xs text-red-300 disabled:opacity-50"
        >
          <X size={13} aria-hidden="true" /> {busy === 'reject' ? 'Saving…' : 'Reject'}
        </button>
      </div>
      {message && <p role="status" className="text-[11px] leading-4 text-emerald-300">{message}</p>}
      {error && (
        <div className="space-y-1">
          <p role="alert" className="text-[11px] leading-4 text-red-300">{error}</p>
          <button
            type="button"
            onClick={() => void onRecorded()}
            className="text-[11px] font-medium text-emerald-300 underline"
          >
            Refresh queue
          </button>
        </div>
      )}
    </div>
  )
}

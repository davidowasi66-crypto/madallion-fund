'use client'

import useSWR from 'swr'
import { useState } from 'react'
import { ExternalLink, FileCheck2, Upload } from 'lucide-react'
import { normalizeReceiptUrl } from '@/lib/deposit-proof-api'
import { getWithdrawalProofs, submitWithdrawalProof } from '@/lib/withdrawal-proof-api'

const fieldClass = 'mt-1 w-full rounded-xl border border-[#dfe8e2] bg-white px-3 py-2 text-xs text-[#0b4537] outline-none focus:border-[#65a85c]'

const money = (value: unknown) => {
  const amount = Number(value)
  if (!Number.isFinite(amount)) return '—'
  return new Intl.NumberFormat('en-NG', { style: 'currency', currency: 'NGN', maximumFractionDigits: 0 }).format(amount / 100)
}

const date = (value: unknown) => {
  const numeric = Number(value)
  if (!Number.isFinite(numeric) || numeric <= 0) return '—'
  return new Date(numeric < 1e12 ? numeric * 1000 : numeric).toLocaleDateString('en-NG', { dateStyle: 'medium' })
}

export function WithdrawalProofPanel() {
  const { data, error, isLoading, mutate } = useSWR('withdrawal-proofs', getWithdrawalProofs, { revalidateOnFocus: false })
  const [withdrawalId, setWithdrawalId] = useState('')
  const [reference, setReference] = useState('')
  const [proofUrl, setProofUrl] = useState('')
  const [payoutReference, setPayoutReference] = useState('')
  const [amount, setAmount] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [formError, setFormError] = useState('')

  async function submit() {
    setMessage('')
    setFormError('')
    const normalized = normalizeReceiptUrl(proofUrl)
    if (!normalized) {
      setFormError('Enter a valid http(s) receipt link without a username or password.')
      return
    }
    if (!withdrawalId.trim() && !reference.trim()) {
      setFormError('Enter the withdrawal ID or reference so the receipt can be attached.')
      return
    }
    setBusy(true)
    try {
      const result = await submitWithdrawalProof({
        withdrawalId: Number(withdrawalId) > 0 ? Number(withdrawalId) : undefined,
        reference: reference.trim() || undefined,
        proofUrl: normalized,
        payoutReference: payoutReference.trim() || undefined,
        note: note.trim() || undefined,
        amountMinor: Number(amount) > 0 ? Math.round(Number(amount) * 100) : undefined,
      })
      if (!result) {
        setFormError('Xano did not accept this withdrawal receipt.')
        return
      }
      if (result.success === false) {
        setFormError(result.message ?? 'Xano rejected this withdrawal receipt.')
        return
      }
      setMessage(result.message ?? 'Withdrawal receipt submitted for verification.')
      setProofUrl('')
      setPayoutReference('')
      setAmount('')
      setNote('')
      await mutate()
    } catch (cause) {
      setFormError(cause instanceof Error ? cause.message : 'Unable to submit this receipt.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="mt-4 rounded-3xl border border-[#dfe8e2] soft-3d p-4 shadow-sm" aria-label="Withdrawal receipts">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[.16em] text-[#65a85c]">Withdrawal receipts</p>
          <h3 className="mt-1 text-sm font-semibold text-[#0b4537]">Attach a payout receipt</h3>
          <p className="mt-1 text-[11px] leading-5 text-[#708079]">
            Add a transfer receipt or payout screenshot to a withdrawal record for admin verification.
          </p>
        </div>
        <FileCheck2 size={18} className="shrink-0 text-[#65a85c]" aria-hidden="true" />
      </div>

      <form className="mt-3 grid gap-2 sm:grid-cols-2" onSubmit={(event) => { event.preventDefault(); void submit() }}>
        <label className="text-[10px] font-semibold text-[#60716b]">
          Withdrawal ID
          <input value={withdrawalId} onChange={(event) => setWithdrawalId(event.target.value)} inputMode="numeric" placeholder="e.g. 42" className={fieldClass} />
        </label>
        <label className="text-[10px] font-semibold text-[#60716b]">
          Reference
          <input value={reference} onChange={(event) => setReference(event.target.value)} placeholder="Payout reference" className={fieldClass} />
        </label>
        <label className="text-[10px] font-semibold text-[#60716b] sm:col-span-2">
          Receipt link
          <input value={proofUrl} onChange={(event) => setProofUrl(event.target.value)} placeholder="https://…" className={fieldClass} />
        </label>
        <label className="text-[10px] font-semibold text-[#60716b]">
          Payout reference
          <input value={payoutReference} onChange={(event) => setPayoutReference(event.target.value)} placeholder="Optional gateway ref" className={fieldClass} />
        </label>
        <label className="text-[10px] font-semibold text-[#60716b]">
          Amount (NGN)
          <input value={amount} onChange={(event) => setAmount(event.target.value)} inputMode="decimal" placeholder="Optional" className={fieldClass} />
        </label>
        <label className="text-[10px] font-semibold text-[#60716b] sm:col-span-2">
          Note
          <input value={note} onChange={(event) => setNote(event.target.value)} placeholder="Optional" className={fieldClass} />
        </label>
        <button type="submit" disabled={busy} className="soft-3d-button inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold disabled:opacity-50 sm:col-span-2">
          <Upload size={14} aria-hidden="true" /> {busy ? 'Submitting…' : 'Submit receipt'}
        </button>
      </form>
      {message && <p role="status" className="mt-2 text-[11px] text-[#2f7a4a]">{message}</p>}
      {formError && <p role="alert" className="mt-2 text-[11px] text-red-700">{formError}</p>}

      <div className="mt-4 border-t border-[#e7eee8] pt-3">
        <div className="flex items-center justify-between gap-2">
          <p className="text-[10px] font-bold uppercase tracking-[.14em] text-[#65a85c]">Submitted receipts</p>
          <button type="button" onClick={() => void mutate()} className="text-[10px] font-semibold text-[#2f7a4a] underline">Refresh</button>
        </div>
        {isLoading && <p className="mt-2 text-xs text-[#708079]">Loading receipts…</p>}
        {error && <p role="alert" className="mt-2 text-xs text-red-700">{error.message}</p>}
        {!isLoading && !error && data === null && <p className="mt-2 text-xs text-[#708079]">Xano did not return withdrawal receipts yet.</p>}
        {!isLoading && !error && data && data.length === 0 && <p className="mt-2 text-xs text-[#708079]">No withdrawal receipts submitted yet.</p>}
        {!!data?.length && (
          <div className="mt-2 divide-y divide-[#e7eee8]">
            {data.map((proof) => (
              <div key={String(proof.id)} className="flex items-start justify-between gap-3 py-2.5">
                <div className="min-w-0">
                  <p className="truncate font-mono text-[11px] font-semibold text-[#0b4537]">{proof.reference ?? proof.payout_reference ?? `Withdrawal ${proof.withdrawal_id ?? '—'}`}</p>
                  <p className="mt-0.5 text-[10px] text-[#708079]">{money(proof.amount)} · {proof.status ?? 'submitted'} · {date(proof.created_at)}</p>
                </div>
                {proof.proof_url ? (
                  <a href={proof.proof_url} target="_blank" rel="noopener noreferrer" className="inline-flex shrink-0 items-center gap-1 text-[10px] font-semibold text-[#2f7a4a] underline">
                    View <ExternalLink size={10} aria-hidden="true" />
                  </a>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  )
}

'use client'

import { useState } from 'react'
import { useSWRConfig } from 'swr'
import { AlertTriangle, LogOut } from 'lucide-react'
import type { Investment } from '@/lib/investment-api'
import { requestEarlyExit } from '@/lib/investment-controls-api'
import { memberSafeError } from '@/lib/member-routes'
import { toTimestamp } from '@/lib/pending-route'
import {
  earlyExitAllowed,
  earlyExitNet,
  earlyExitPenalty,
  earlyExitPenaltyBps,
  earlyExitTerms,
} from '@/lib/payout-cadence'

const money = (value: unknown) =>
  `${(Number.isFinite(Number(value)) ? Number(value) : 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USDT`

export function EarlyExitCard({ investment }: { investment: Investment }) {
  const { mutate } = useSWRConfig()
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  const plan = investment.plan ?? { name: investment.plan_name ?? 'Investment' }
  const maturity = toTimestamp(
    investment.maturity_at ?? investment.ends_at ?? investment.matures_at ?? investment.maturity_date ?? investment.end_date,
  )
  const status = String(investment.status ?? '').toLowerCase()
  const matured = maturity != null && maturity <= Date.now()
  const closed = /settled|completed|paid|matured|cancelled|refunded|exited|closed/.test(status)
  const allowed = earlyExitAllowed(plan)
  const principal = Number(investment.principal ?? 0)
  const penalty = earlyExitPenalty(principal, plan)
  const net = earlyExitNet(principal, plan)
  const penaltyBps = earlyExitPenaltyBps(plan)
  const penaltyPct = (penaltyBps / 100).toFixed(2).replace(/\.00$/, '')

  if (investment.id == null || closed || matured) return null

  async function submit() {
    if (investment.id == null || busy) return
    setBusy(true)
    setError('')
    setMessage('')
    try {
      const result = await requestEarlyExit(investment.id, 'member_request', penaltyBps)
      if (!result) {
        setError('Early exit is not available from the ledger yet. Please contact support.')
        return
      }
      if (result.success === false || /failed|rejected|error/.test(String(result.status ?? '').toLowerCase())) {
        setError(result.message ?? 'The ledger did not accept the early-exit request.')
        return
      }
      setMessage(
        result.message ??
          `Early exit requested. ${money(result.net_payout ?? net)} will be returned after the ${penaltyPct}% principal penalty.`,
      )
      setConfirming(false)
      await mutate((key) => typeof key === 'string' && /(member-investments|my-investments|my-wallet|my-cashflow)/.test(key))
    } catch (cause) {
      setError(memberSafeError(cause, 'Unable to request an early exit.'))
    } finally {
      setBusy(false)
    }
  }

  if (!allowed) {
    return (
      <section className="rounded-2xl border border-[#dfe8e2] bg-white p-4" aria-label="Early exit">
        <p className="text-[10px] font-bold uppercase tracking-[.16em] text-[#65a85c]">Early exit</p>
        <p className="mt-1 text-xs leading-5 text-[#708079]">{earlyExitTerms(plan)}</p>
      </section>
    )
  }

  return (
    <section className="rounded-2xl border border-[#dfe8e2] bg-white p-4" aria-label="Early exit">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[.16em] text-[#65a85c]">Early exit</p>
          <h3 className="mt-1 text-sm font-semibold text-[#0b4537]">Close this position before maturity</h3>
          <p className="mt-1 text-xs leading-5 text-[#708079]">
            You pay a {penaltyPct}% principal penalty and forfeit unpaid interest.
          </p>
        </div>
        <LogOut size={18} className="shrink-0 text-[#65a85c]" aria-hidden="true" />
      </div>

      <div className="mt-3 grid grid-cols-3 gap-2 text-xs">
        <div className="rounded-xl bg-[#f4f8f3] px-3 py-2">
          <p className="text-[10px] text-[#708079]">Principal</p>
          <p className="mt-0.5 font-semibold text-[#0b4537]">{money(principal)}</p>
        </div>
        <div className="rounded-xl bg-[#f4f8f3] px-3 py-2">
          <p className="text-[10px] text-[#708079]">Penalty</p>
          <p className="mt-0.5 font-semibold text-[#b4552f]">{money(penalty)}</p>
        </div>
        <div className="rounded-xl bg-[#f4f8f3] px-3 py-2">
          <p className="text-[10px] text-[#708079]">You receive</p>
          <p className="mt-0.5 font-semibold text-[#0b4537]">{money(net)}</p>
        </div>
      </div>

      {!confirming ? (
        <button
          type="button"
          onClick={() => setConfirming(true)}
          className="mt-3 w-full rounded-xl border border-[#dfe8e2] px-3 py-2.5 text-xs font-semibold text-[#0b4537]"
        >
          Request early exit
        </button>
      ) : (
        <div className="mt-3 rounded-xl border border-[#e7c9b8] bg-[#fdf4ef] p-3">
          <p className="flex items-start gap-2 text-xs leading-5 text-[#8a4b2f]">
            <AlertTriangle size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
            This closes the position now. Unpaid interest is forfeited and the penalty is deducted from principal.
          </p>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setConfirming(false)}
              disabled={busy}
              className="rounded-xl border border-[#dfe8e2] px-3 py-2.5 text-xs font-semibold text-[#60716b] disabled:opacity-50"
            >
              Keep position
            </button>
            <button
              type="button"
              onClick={() => void submit()}
              disabled={busy}
              className="rounded-xl bg-[#0b4537] px-3 py-2.5 text-xs font-semibold text-white disabled:opacity-50"
            >
              {busy ? 'Requesting…' : 'Confirm early exit'}
            </button>
          </div>
        </div>
      )}

      {message && <p role="status" className="mt-3 text-xs text-[#2f7a4a]">{message}</p>}
      {error && <p role="alert" className="mt-3 text-xs text-red-700">{error}</p>}
    </section>
  )
}

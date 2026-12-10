'use client'

import { useState } from 'react'
import { AlertTriangle, ArrowDownToLine, CheckCircle2, ChevronDown } from 'lucide-react'
import type { Investment, Plan } from '@/lib/investment-api'
import { requestEarlyExit, type EarlyExitResult } from '@/lib/investment-controls-api'
import { formatFeePct, formatUsdt } from '@/lib/fee-schedule'
import { useFeeSchedule } from '@/lib/use-fee-schedule'
import { formatTimestamp, toTimestamp } from '@/lib/pending-route'
import { fromMinorUnits } from '@/lib/xano-client'

const activeStatus = (status: unknown) => !/settled|completed|closed|paid|matured|refunded|cancelled/i.test(String(status ?? 'active'))

export function EarlyExitCard({
  investment,
  plan,
  onExited,
}: {
  investment: Investment
  plan?: Plan | null
  onExited?: (result: EarlyExitResult) => void
}) {
  const { policy } = useFeeSchedule(investment.currency)
  const [open, setOpen] = useState(false)
  const [amount, setAmount] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState<EarlyExitResult | null>(null)

  const principal = Math.max(0, Number(investment.principal) || 0)
  const principalMinor = Math.round(principal * 100)
  const maturity = toTimestamp(
    investment.maturity_at ?? investment.ends_at ?? investment.matures_at ?? investment.maturity_date ?? investment.end_date,
  )
  const matured = maturity != null && maturity <= Date.now()
  const allowed = (plan ?? investment.plan)?.early_exit_allowed === true
  const feeBps = policy?.early_exit_fee_bps

  if (!investment.id || !activeStatus(investment.status) || matured || !allowed || principal <= 0) return null

  const parsed = Number(amount.replace(/,/g, ''))
  const exitMinor = Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed * 100) : 0
  const penaltyMinor = feeBps == null ? null : Math.floor((exitMinor * feeBps) / 10000)
  const netMinor = penaltyMinor == null ? null : exitMinor - penaltyMinor
  const remainingMinor = Math.max(0, principalMinor - exitMinor)
  const fullExit = exitMinor >= principalMinor && principalMinor > 0
  const valid =
    exitMinor > 0 &&
    exitMinor <= principalMinor &&
    feeBps != null &&
    netMinor != null &&
    netMinor > 0

  const setPreset = (share: number) => {
    const next = share >= 1 ? principal : principal * share
    setAmount(Math.max(0, Math.min(principal, next)).toFixed(2))
    setError('')
    setResult(null)
  }

  async function submit() {
    if (!valid || busy || feeBps == null) return
    setBusy(true)
    setError('')
    setResult(null)
    try {
      const idempotencyKey =
        typeof crypto !== 'undefined' && 'randomUUID' in crypto
          ? crypto.randomUUID()
          : `early-exit-${investment.id}-${Date.now()}`
      const response = await requestEarlyExit(investment.id!, exitMinor, 'member_request', idempotencyKey)
      if (!response) {
        setError('Early exit is not available yet. Please try again later.')
        return
      }
      if (response.success === false) {
        setError(response.message ?? 'The ledger could not complete this early exit.')
        return
      }
      setResult(response)
      setAmount('')
      onExited?.(response)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The ledger could not complete this early exit.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="rounded-2xl border border-[#e8dfc6] bg-[#fbf7ec] p-4" aria-label="Early exit">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[.16em] text-[#9a6a1f]">
            <ArrowDownToLine size={12} aria-hidden="true" /> Early exit
          </p>
          <h3 className="mt-1 text-sm font-semibold text-[#4b3412]">Take part of your principal out</h3>
          <p className="mt-1 text-xs leading-5 text-[#7a6544]">
            Exit up to {formatUsdt(principal)} before {maturity ? formatTimestamp(maturity) : 'maturity'}.
            {feeBps != null
              ? ` A ${formatFeePct(feeBps)} penalty applies only to the amount you exit.`
              : ' The ledger fee policy is still loading.'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setOpen((current) => !current)
            setError('')
            setResult(null)
          }}
          aria-expanded={open}
          className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#d9c9a2] bg-white/70 px-2.5 py-1.5 text-[11px] font-semibold text-[#6b4d1d]"
        >
          {open ? 'Close' : 'Review'}
          <ChevronDown size={12} className={open ? 'rotate-180 transition' : 'transition'} aria-hidden="true" />
        </button>
      </div>

      {open && (
        <div className="mt-3 space-y-3">
          <label className="block text-[11px] font-semibold text-[#6b4d1d]">
            Amount to exit (USDT)
            <input
              type="number"
              inputMode="decimal"
              min="0"
              max={principal}
              step="0.01"
              value={amount}
              onChange={(event) => {
                setAmount(event.target.value)
                setError('')
                setResult(null)
              }}
              placeholder={principal.toFixed(2)}
              className="mt-1 w-full rounded-xl border border-[#d9c9a2] bg-white px-3 py-2.5 text-sm font-semibold text-[#4b3412] outline-none focus:border-[#9a6a1f]"
            />
          </label>

          <div className="flex flex-wrap gap-1.5">
            {[0.25, 0.5, 0.75].map((share) => (
              <button
                key={share}
                type="button"
                onClick={() => setPreset(share)}
                className="rounded-lg border border-[#d9c9a2] bg-white/70 px-2.5 py-1.5 text-[11px] font-semibold text-[#6b4d1d]"
              >
                {share * 100}%
              </button>
            ))}
            <button
              type="button"
              onClick={() => setPreset(1)}
              className="rounded-lg border border-[#d9c9a2] bg-white/70 px-2.5 py-1.5 text-[11px] font-semibold text-[#6b4d1d]"
            >
              Full exit
            </button>
          </div>

          <dl className="space-y-1.5 rounded-xl bg-white/70 px-3 py-3 text-xs text-[#6b4d1d]">
            <div className="flex justify-between gap-3">
              <dt>Exit amount</dt>
              <dd className="font-semibold tabular-nums">{formatUsdt(fromMinorUnits(exitMinor))}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt>Penalty {feeBps != null ? `(${formatFeePct(feeBps)})` : ''}</dt>
              <dd className="font-semibold tabular-nums">
                {penaltyMinor == null ? '—' : `−${formatUsdt(fromMinorUnits(penaltyMinor))}`}
              </dd>
            </div>
            <div className="flex justify-between gap-3 border-t border-[#e8dfc6] pt-1.5 text-[#4b3412]">
              <dt className="font-semibold">You receive</dt>
              <dd className="font-bold tabular-nums">{netMinor == null ? '—' : formatUsdt(fromMinorUnits(netMinor))}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt>Remaining principal</dt>
              <dd className="font-semibold tabular-nums">{formatUsdt(fromMinorUnits(remainingMinor))}</dd>
            </div>
          </dl>

          {fullExit && (
            <p className="flex items-start gap-2 rounded-xl border border-[#e2b48b] bg-[#fff4e8] px-3 py-2 text-[11px] leading-5 text-[#7a4a17]">
              <AlertTriangle size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
              This closes the position. Unpaid interest is forfeited and the net principal goes to your wallet.
            </p>
          )}

          {error && (
            <p role="alert" className="rounded-xl border border-[#d58a7a] bg-[#fff0ed] px-3 py-2 text-[11px] leading-5 text-[#8a2f1f]">
              {error}
            </p>
          )}

          {result && (
            <p role="status" className="flex items-start gap-2 rounded-xl border border-[#9ec9a7] bg-[#eef8f0] px-3 py-2 text-[11px] leading-5 text-[#245c34]">
              <CheckCircle2 size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
              {result.status === 'already_processed'
                ? result.message ?? 'This early exit request was already processed.'
                : result.status === 'partial_exit'
                  ? `Partial exit complete. ${formatUsdt(fromMinorUnits(result.net_payout ?? 0))} is in your wallet and ${formatUsdt(fromMinorUnits(result.remaining_principal ?? 0))} stays invested.`
                  : `Early exit complete. ${formatUsdt(fromMinorUnits(result.net_payout ?? 0))} is in your wallet.`}
            </p>
          )}

          <button
            type="button"
            onClick={submit}
            disabled={!valid || busy}
            className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-xl bg-[#8a5a16] px-3 py-2.5 text-xs font-bold text-white disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy ? 'Processing…' : fullExit ? `Exit all ${formatUsdt(principal)}` : `Exit ${exitMinor > 0 ? formatUsdt(fromMinorUnits(exitMinor)) : 'amount'}`}
          </button>
        </div>
      )}
    </section>
  )
}

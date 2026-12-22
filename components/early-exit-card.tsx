'use client'

import { useRef, useState } from 'react'
import { AlertTriangle, ArrowDownToLine, CheckCircle2, ChevronDown } from 'lucide-react'
import type { Investment, Plan } from '@/lib/investment-api'
import { requestEarlyExit, type EarlyExitResult } from '@/lib/investment-controls-api'
import { formatFeePct, formatUsdt } from '@/lib/fee-schedule'
import { useFeeSchedule } from '@/lib/use-fee-schedule'
import { formatTimestamp, toTimestamp } from '@/lib/pending-route'
import { fromMinorUnits } from '@/lib/xano-client'

const DAY = 24 * 60 * 60 * 1000
const MIN_PARTIAL_EXIT_MINOR = 1000
const MAX_ORIGINAL_SHARE = 0.30

const activeStatus = (status: unknown) => !/settled|completed|closed|paid|matured|refunded|cancelled/i.test(String(status ?? 'active'))
const metadataNumber = (value: unknown): number | null => {
  if (value == null || value === '') return null
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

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
  const idempotencyKey = useRef<string | null>(null)

  const principal = Math.max(0, Number(investment.principal) || 0)
  const principalMinor = Math.round(principal * 100)
  const metadata = investment.metadata ?? {}
  const originalPrincipalMinor = Math.max(
    principalMinor,
    metadataNumber(metadata.original_principal) ?? principalMinor,
  )
  const maxExitMinor = Math.floor(originalPrincipalMinor * MAX_ORIGINAL_SHARE)
  const accruedMinor = Math.max(0, Math.round((Number(investment.accrued_total) || 0) * 100))
  const settledMinor = Math.max(0, metadataNumber(metadata.settled_interest_total) ?? 0)
  const unpaidAccruedMinor = Math.max(0, accruedMinor - settledMinor)
  const partialExitTaken = metadata.partial_exit_taken === true

  const maturity = toTimestamp(
    investment.maturity_at ?? investment.ends_at ?? investment.matures_at ?? investment.maturity_date ?? investment.end_date,
  )
  const createdAt = toTimestamp(
    investment.created_at ?? investment.started_at ?? investment.start_date ?? investment.cohort_start_at,
  )
  const daySeven = createdAt != null ? createdAt + 7 * DAY : null
  const finalSeven = maturity != null ? maturity - 7 * DAY : null
  const beforeDaySeven = daySeven != null && Date.now() < daySeven
  const insideFinalSeven = finalSeven != null && Date.now() > finalSeven
  const matured = maturity != null && maturity <= Date.now()
  const allowed = (plan ?? investment.plan)?.early_exit_allowed !== false
  const feeBps = policy?.early_exit_fee_bps
  const rateBps = Number(investment.daily_rate_bps ?? plan?.daily_rate_bps ?? 0)

  if (!investment.id || !activeStatus(investment.status) || matured || !allowed || principal <= 0) return null

  const parsed = Number(amount.replace(/,/g, ''))
  const exitMinor = Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed * 100) : 0
  const penaltyMinor = feeBps == null ? null : Math.ceil((exitMinor * feeBps) / 10000)
  const unpaidSliceMinor =
    principalMinor > 0 ? Math.floor((unpaidAccruedMinor * Math.min(exitMinor, principalMinor)) / principalMinor) : 0
  const netMinor = penaltyMinor == null ? null : exitMinor - penaltyMinor + unpaidSliceMinor
  const remainingMinor = Math.max(0, principalMinor - exitMinor)
  const remainingDays = maturity != null ? Math.max(1, Math.ceil((maturity - Date.now()) / DAY)) : 0
  const remainingProjectionMinor = Math.floor((remainingMinor * rateBps * remainingDays) / 10000)
  const belowMinimum = exitMinor > 0 && exitMinor < MIN_PARTIAL_EXIT_MINOR
  const aboveMaximum = exitMinor > maxExitMinor
  const valid =
    exitMinor > 0 &&
    !belowMinimum &&
    !aboveMaximum &&
    feeBps != null &&
    netMinor != null &&
    netMinor > 0 &&
    !partialExitTaken &&
    !beforeDaySeven &&
    !insideFinalSeven

  const reason = partialExitTaken
    ? 'This position has already used its one partial exit.'
    : beforeDaySeven
      ? 'Partial exits open on day 7.'
      : insideFinalSeven
        ? 'This position is inside its final 7 days. Let it mature.'
        : maxExitMinor < MIN_PARTIAL_EXIT_MINOR
          ? 'This position is too small for a partial exit.'
          : ''

  const setPreset = (share: number) => {
    const target = Math.min(maxExitMinor, Math.max(MIN_PARTIAL_EXIT_MINOR, Math.floor(originalPrincipalMinor * share)))
    setAmount(fromMinorUnits(target).toFixed(2))
    setError('')
    setResult(null)
  }

  async function submit() {
    if (!valid || busy || feeBps == null) return
    setBusy(true)
    setError('')
    setResult(null)
    try {
      idempotencyKey.current ??=
        typeof crypto !== 'undefined' && 'randomUUID' in crypto
          ? crypto.randomUUID()
          : `early-exit-${investment.id}-${Date.now()}`
      const response = await requestEarlyExit(investment.id!, exitMinor, 'member_request', idempotencyKey.current)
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
      idempotencyKey.current = null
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
            <ArrowDownToLine size={12} aria-hidden="true" /> Partial early exit
          </p>
          <h3 className="mt-1 text-sm font-semibold text-[#4b3412]">Take part of your principal out</h3>
          <p className="mt-1 text-xs leading-5 text-[#7a6544]">
            Exit up to {formatUsdt(fromMinorUnits(maxExitMinor))} (30% of the original principal) before{' '}
            {maturity ? formatTimestamp(maturity) : 'maturity'}.
            {feeBps != null
              ? ` A ${formatFeePct(feeBps)} penalty applies only to the amount you exit. Unpaid accrued interest on that slice is paid with the exit.`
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

      {reason && (
        <p className="mt-3 rounded-xl border border-[#d9c9a2] bg-white/70 px-3 py-2 text-[11px] leading-5 text-[#6b4d1d]">
          {reason}
        </p>
      )}

      {open && !reason && (
        <div className="mt-3 space-y-3">
          <label className="block text-[11px] font-semibold text-[#6b4d1d]">
            Amount to exit (USDT)
            <input
              type="number"
              inputMode="decimal"
              min={fromMinorUnits(MIN_PARTIAL_EXIT_MINOR)}
              max={fromMinorUnits(maxExitMinor)}
              step="0.01"
              value={amount}
              onChange={(event) => {
                setAmount(event.target.value)
                setError('')
                setResult(null)
              }}
              placeholder={fromMinorUnits(Math.min(maxExitMinor, Math.max(MIN_PARTIAL_EXIT_MINOR, principalMinor))).toFixed(2)}
              className="mt-1 w-full rounded-xl border border-[#d9c9a2] bg-white px-3 py-2.5 text-sm font-semibold text-[#4b3412] outline-none focus:border-[#9a6a1f]"
            />
          </label>

          <div className="flex flex-wrap gap-1.5">
            {[0.1, 0.2, 0.3].map((share) => (
              <button
                key={share}
                type="button"
                onClick={() => setPreset(share)}
                className="rounded-lg border border-[#d9c9a2] bg-white/70 px-2.5 py-1.5 text-[11px] font-semibold text-[#6b4d1d]"
              >
                {Math.round(share * 100)}%
              </button>
            ))}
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
            <div className="flex justify-between gap-3">
              <dt>Accrued interest paid</dt>
              <dd className="font-semibold tabular-nums">{formatUsdt(fromMinorUnits(unpaidSliceMinor))}</dd>
            </div>
            <div className="flex justify-between gap-3 border-t border-[#e8dfc6] pt-1.5 text-[#4b3412]">
              <dt className="font-semibold">You receive</dt>
              <dd className="font-bold tabular-nums">{netMinor == null ? '—' : formatUsdt(fromMinorUnits(netMinor))}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt>New principal</dt>
              <dd className="font-semibold tabular-nums">{formatUsdt(fromMinorUnits(remainingMinor))}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt>Remaining term income</dt>
              <dd className="font-semibold tabular-nums">{formatUsdt(fromMinorUnits(remainingProjectionMinor))}</dd>
            </div>
          </dl>

          <p className="text-[11px] leading-5 text-[#7a6544]">
            The remaining principal keeps the same rate and the original maturity date. Referral rewards are not clawed back on a partial exit.
          </p>

          {(belowMinimum || aboveMaximum) && (
            <p className="flex items-start gap-2 rounded-xl border border-[#e2b48b] bg-[#fff4e8] px-3 py-2 text-[11px] leading-5 text-[#7a4a17]">
              <AlertTriangle size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
              {belowMinimum
                ? `The minimum partial exit is ${formatUsdt(fromMinorUnits(MIN_PARTIAL_EXIT_MINOR))}.`
                : `The maximum partial exit is ${formatUsdt(fromMinorUnits(maxExitMinor))}.`}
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
                ? result.message ?? 'This position has already used its one partial exit.'
                : `Partial exit complete. ${formatUsdt(fromMinorUnits(result.net_payout ?? 0))} is in your wallet and ${formatUsdt(fromMinorUnits(result.remaining_principal ?? 0))} stays invested.`}
            </p>
          )}

          <button
            type="button"
            onClick={submit}
            disabled={!valid || busy}
            className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-xl bg-[#8a5a16] px-3 py-2.5 text-xs font-bold text-white disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy ? 'Processing…' : `Exit ${exitMinor > 0 ? formatUsdt(fromMinorUnits(exitMinor)) : 'amount'}`}
          </button>
        </div>
      )}
    </section>
  )
}

'use client'

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { useSWRConfig } from 'swr'
import { Bell, CalendarClock, RefreshCw, RotateCw, Wallet } from 'lucide-react'
import type { Investment } from '@/lib/investment-api'
import { resolveMaturity, type MaturityResolutionAction } from '@/lib/investment-controls-api'
import { settleInvestment } from '@/lib/investment-settlement-api'
import { memberSafeError } from '@/lib/member-routes'
import { formatTimestamp, toTimestamp } from '@/lib/pending-route'

const money = (value: unknown) =>
  new Intl.NumberFormat('en-NG', { style: 'currency', currency: 'NGN', maximumFractionDigits: 0 }).format(
    Number.isFinite(Number(value)) ? Number(value) : 0,
  )

const RESOLUTION_OPTIONS: Array<{ value: MaturityResolutionAction; label: string; icon: typeof Wallet }> = [
  { value: 'payout_all', label: 'Withdraw all to wallet', icon: Wallet },
  { value: 'rollover_all', label: 'Roll over principal and interest', icon: RotateCw },
  { value: 'rollover_principal', label: 'Roll over principal only', icon: RotateCw },
]

const RESOLUTION_MESSAGES: Record<MaturityResolutionAction, string> = {
  payout_all: 'Payout instruction recorded. Funds will be released to your payout destination.',
  rollover_all: 'Rollover instruction recorded. Principal and interest will renew into the same plan.',
  rollover_principal: 'Rollover instruction recorded. Principal renews and interest becomes withdrawable.',
}

type SettlementState = 'not-matured' | 'settling' | 'settled' | 'error'

export function MaturityActions({ investment }: { investment: Investment }) {
  const investmentId = investment.id
  const maturity = toTimestamp(
    investment.maturity_at ?? investment.ends_at ?? investment.matures_at ?? investment.maturity_date ?? investment.end_date,
  )
  const matured = maturity != null && maturity <= Date.now()
  const alreadySettled = /settled|completed|paid|matured/.test(String(investment.status ?? '').toLowerCase())
  const [choice, setChoice] = useState<MaturityResolutionAction | null>(null)
  const [busy, setBusy] = useState<MaturityResolutionAction | null>(null)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [settlementState, setSettlementState] = useState<SettlementState>(matured ? (alreadySettled ? 'settled' : 'settling') : 'not-matured')
  const [settlementMessage, setSettlementMessage] = useState(alreadySettled ? 'Investment is already settled.' : '')
  const settlementInFlight = useRef(false)
  const settledRef = useRef(alreadySettled)
  const { mutate } = useSWRConfig()

  async function settleOnDemand() {
    if (investmentId == null || !matured || settledRef.current || settlementInFlight.current) return
    settlementInFlight.current = true
    setSettlementState('settling')
    setError('')
    try {
      const result = await settleInvestment(investmentId)
      if (!result) throw new Error('The settlement route is not available yet.')
      if (result.success === false || /failed|rejected|error/.test(String(result.status ?? '').toLowerCase())) {
        throw new Error(result.message || 'The ledger did not settle this matured investment.')
      }
      settledRef.current = true
      setSettlementState('settled')
      setSettlementMessage(result.message || 'Maturity settlement completed by the ledger.')
      await mutate((key) => typeof key === 'string' && /(member-investments|my-investments|my-wallet|my-cashflow)/.test(key))
    } catch (cause) {
      setSettlementState('error')
      setError(memberSafeError(cause, 'Unable to settle this matured investment.'))
    } finally {
      settlementInFlight.current = false
    }
  }

  useEffect(() => {
    if (matured && !alreadySettled) void settleOnDemand()
    // Settlement is intentionally attempted once per mounted matured investment;
    // Xano must make POST /settle idempotent for retries and concurrent sessions.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [investmentId, matured, alreadySettled])

  if (investmentId == null) return null

  async function resolve(action: MaturityResolutionAction) {
    if (settlementState !== 'settled') return
    setBusy(action)
    setError('')
    setMessage('')
    try {
      const result = await resolveMaturity(investmentId!, action)
      if (!result) {
        setError('Xano did not accept these maturity instructions.')
        return
      }
      if (result.status === 'failed' || result.success === false) {
        setError(result.message ?? 'The ledger did not accept that maturity instruction.')
        return
      }
      setChoice(null)
      setMessage(result.message ?? RESOLUTION_MESSAGES[result.resolution] ?? RESOLUTION_MESSAGES[action])
      await mutate((key) => typeof key === 'string' && /(member-investments|my-investments|my-wallet|my-cashflow)/.test(key))
    } catch (cause) {
      setError(memberSafeError(cause, 'Unable to record your maturity instruction.'))
    } finally {
      setBusy(null)
    }
  }

  return (
    <section className="rounded-2xl border border-[#dfe8e2] bg-white p-4" aria-label="Maturity instructions">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[.16em] text-[#65a85c]">At maturity</p>
          <h3 className="mt-1 text-sm font-semibold text-[#0b4537]">
            {matured ? 'This investment has matured' : 'Choose what happens when it matures'}
          </h3>
          <p className="mt-1 text-xs text-[#708079]">
            {maturity ? `Matures ${formatTimestamp(maturity)} · principal ${money(investment.principal)}` : 'Maturity date not reported by the ledger yet.'}
          </p>
        </div>
        <CalendarClock size={18} className="shrink-0 text-[#65a85c]" aria-hidden="true" />
      </div>

      {matured ? (
        <div className="mt-3">
          {settlementState === 'settling' && <p role="status" className="mb-3 flex items-center gap-2 text-xs text-[#60716b]"><RefreshCw size={13} className="animate-spin" />Settling matured investment with the ledger…</p>}
          {settlementState === 'settled' && settlementMessage && <p role="status" className="mb-3 rounded-xl bg-[#eef7eb] px-3 py-2 text-xs text-[#2f7a4a]">{settlementMessage}</p>}
          {settlementState === 'error' && <div className="mb-3"><p role="alert" className="text-xs text-red-700">{error}</p><button type="button" disabled={settlementInFlight.current} onClick={() => void settleOnDemand()} className="mt-2 inline-flex items-center gap-2 rounded-lg border border-[#dfe8e2] px-3 py-2 text-xs font-semibold text-[#0b4537] disabled:opacity-50"><RefreshCw size={13} />Retry settlement</button></div>}
          {RESOLUTION_OPTIONS.map((option) => {
            const Icon = option.icon
            const selected = choice === option.value
            return <button key={option.value} type="button" disabled={settlementState !== 'settled' || busy != null} onClick={() => setChoice(option.value)} aria-pressed={selected} className={`mb-2 flex w-full items-center gap-2 rounded-xl border px-3 py-2.5 text-left text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${selected ? 'border-[#0b4537] bg-[#eef7eb] text-[#0b4537]' : 'border-[#dfe8e2] text-[#60716b]'}`}><Icon size={14} aria-hidden="true" />{option.label}</button>
          })}
          {choice && <button type="button" disabled={busy != null || settlementState !== 'settled'} onClick={() => void resolve(choice)} className="mt-1 w-full rounded-xl bg-[#0b4537] py-3 text-xs font-semibold text-white disabled:opacity-50">{busy ? 'Recording…' : 'Confirm maturity instruction'}</button>}
        </div>
      ) : (
        <div className="mt-3 rounded-xl bg-[#f4f8f3] px-3 py-3">
          <p className="text-xs font-semibold text-[#0b4537]">Set your maturity plan</p>
          <p className="mt-0.5 text-[11px] text-[#708079]">Use the auto-reinvest control above while the plan is active. When it matures, the ledger settles it on demand and you can choose a payout or rollover instruction here.</p>
        </div>
      )}

      {message && <p role="status" className="mt-3 text-xs text-[#2f7a4a]">{message}</p>}
      {error && settlementState !== 'error' && <p role="alert" className="mt-3 text-xs text-red-700">{error}</p>}
      <Link href="/dashboard/notifications" className="mt-3 inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#2f7a4a] underline"><Bell size={11} aria-hidden="true" />Maturity reminders</Link>
    </section>
  )
}

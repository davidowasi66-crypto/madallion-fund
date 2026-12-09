'use client'

import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import useSWR from 'swr'
import { ArrowUpFromLine, Banknote, Clock3, ShieldCheck } from 'lucide-react'
import { clearXanoSession, getXanoSession } from '@/lib/xano-auth'
import { getMyWallet, requestWithdrawal } from '@/lib/investment-api'
import { calculateWithdrawal, formatFeePct, formatStable, withdrawalFeeBps, withdrawalMinimum } from '@/lib/fee-schedule'
import { useFeeSchedule } from '@/lib/use-fee-schedule'
import { memberSafeError } from '@/lib/member-routes'
import { loadPayoutDestination, PAYOUT_DESTINATION_SWR_KEY } from '@/lib/payout-destination'
import { addressBookGuard } from '@/lib/address-book'
import { NETWORK_LABELS } from '@/lib/stablecoins'
import { toNumeric } from '@/lib/xano-client'

function expiredSession(message: string) {
  return /(?:^|\D)401(?:\D|$)|unauthenticated|not authenticated|invalid token|token expired/i.test(message)
}

/** Member withdrawal-request card: balance → amount → submit → pending-queue confirmation. */
export function WithdrawalRequestCard({
  walletBalance,
  firstWithdrawal = true,
}: { walletBalance?: number; firstWithdrawal?: boolean } = {}) {
  const router = useRouter()
  const [sessionReady, setSessionReady] = useState(false)
  const [authenticated, setAuthenticated] = useState(false)
  const [amount, setAmount] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState<{ reference?: string; message?: string } | null>(null)
  const [liveBalance, setLiveBalance] = useState<number | null>(null)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [confirmed, setConfirmed] = useState(false)
  const [, setBookVersion] = useState(0)

  useEffect(() => {
    const session = getXanoSession()
    setAuthenticated(Boolean(session?.authenticated))
    setSessionReady(true)
    if (!session?.authenticated) router.replace('/login?next=/dashboard/wallet')
  }, [router])

  useEffect(() => {
    const refresh = () => setBookVersion((value) => value + 1)
    window.addEventListener('madallion-address-book-changed', refresh)
    return () => window.removeEventListener('madallion-address-book-changed', refresh)
  }, [])

  useSWR(sessionReady && authenticated ? 'withdrawal-request-wallet' : null, async () => {
    const accounts = await getMyWallet()
    const cash = (accounts ?? []).find((row: Record<string, any>) =>
      /cash|wallet|available/i.test(String(row.name ?? row.type ?? row.account_type ?? '')),
    )
    const source = (cash ?? accounts?.[0] ?? {}) as Record<string, any>
    setLiveBalance(toNumeric(source.balance ?? source.available_balance ?? source.amount ?? 0))
  })

  const { data: destination } = useSWR(
    sessionReady && authenticated ? PAYOUT_DESTINATION_SWR_KEY : null,
    loadPayoutDestination,
    { revalidateOnFocus: false },
  )

  const asset = destination?.asset ?? 'USDT'
  const { schedule } = useFeeSchedule(destination?.asset, destination?.network)
  const balance = liveBalance ?? walletBalance ?? 0
  const parsedAmount = useMemo(() => Number(amount), [amount])
  const minimum = schedule ? withdrawalMinimum(firstWithdrawal, schedule) : null
  const feeBps = schedule ? withdrawalFeeBps(firstWithdrawal, schedule) : null
  const quote = schedule && amount !== '' && parsedAmount > 0 ? calculateWithdrawal(parsedAmount, firstWithdrawal, schedule) : null
  const tooLow = minimum != null && amount !== '' && parsedAmount < minimum
  const tooHigh = amount !== '' && parsedAmount > balance
  const guard = destination ? addressBookGuard(destination) : null
  const canSubmit = Boolean(destination) && schedule != null && !busy && amount !== '' && !tooLow && !tooHigh && parsedAmount > 0 && (!guard || guard.allowed)

  async function submit(confirm = false) {
    if (!canSubmit || !destination) {
      setError(guard?.message ?? 'Save a crypto payout wallet before requesting a withdrawal.')
      return
    }
    if (!schedule) {
      setError('The live fee policy is unavailable. Withdrawals are paused.')
      return
    }
    if (guard && !guard.allowed) {
      setError(guard.message)
      return
    }
    if (!confirm) {
      setConfirmOpen(true)
      setConfirmed(false)
      return
    }
    setError('')
    setBusy(true)
    const submittedQuote = calculateWithdrawal(parsedAmount, firstWithdrawal, schedule)
    try {
      // Ledger amounts are minor units (cents), matching the workspace withdrawal flow.
      const result = await requestWithdrawal({
        amount: Math.round(parsedAmount * 100),
        currency: destination.asset,
        network: destination.network,
        withdrawal_type: firstWithdrawal ? 'first' : 'on_demand',
        is_first_withdrawal: firstWithdrawal,
      })
      const record = (result ?? {}) as Record<string, any>
      if (record.success === false) {
        setError(record.message ?? 'Your withdrawal request was not accepted. Please try again.')
        return
      }
      const netMinor = record.net_amount ?? record.net_payout
      const net = netMinor != null ? Number(netMinor) / 100 : submittedQuote.net
      setDone({
        reference: record.reference ?? record.id ?? undefined,
        message:
          record.message ??
          `${firstWithdrawal ? 'First withdrawal' : 'On-demand withdrawal'} requested. ${formatStable(Number.isFinite(net) ? net : submittedQuote.net, destination.asset)} will arrive on ${NETWORK_LABELS[destination.network]} after the ${formatFeePct(feeBps ?? 0)} fee. Our payout team reviews requests within 24 hours.`,
      })
      setAmount('')
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : String(cause ?? '')
      if (expiredSession(message)) {
        clearXanoSession()
        router.replace('/login?next=/dashboard/wallet')
        return
      }
      setError(memberSafeError(cause, 'Unable to send your withdrawal request.'))
    } finally {
      setBusy(false)
    }
  }

  if (!sessionReady || !authenticated) return null

  return (
    <section className="mt-3 rounded-3xl border border-[#dfe8e2] soft-3d p-5 shadow-sm">
      <div className="flex items-center gap-3">
        <span className="flex size-9 items-center justify-center rounded-full bg-[#fff4e5] text-[#b56b1f]" aria-hidden="true">
          <ArrowUpFromLine size={16} />
        </span>
        <div>
          <h3 className="text-sm font-semibold text-[#0b4537]">Request a withdrawal</h3>
          <p className="text-xs text-[#708079]">
            Available {formatStable(balance, asset)} · {firstWithdrawal ? 'First withdrawal' : 'On-demand withdrawal'} · {schedule ? `${formatFeePct(feeBps ?? 0)} fee` : 'fee unavailable'}
          </p>
          <p className="text-[11px] text-[#829088]">{schedule ? `Minimum ${formatStable(minimum ?? 0, asset)}` : 'Minimum unavailable until the live fee policy loads'}</p>
        </div>
      </div>

      {done ? (
        <div className="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
          <p className="flex items-center gap-2 font-semibold">
            <ShieldCheck size={15} /> Request submitted — awaiting admin approval
          </p>
          <p className="mt-1">{done.message}</p>
          {done.reference && <p className="mt-1 font-mono text-xs">Reference: {String(done.reference)}</p>}
          <button
            type="button"
            onClick={() => setDone(null)}
            className="mt-3 rounded-full border border-emerald-300 px-3 py-1 text-xs font-semibold text-emerald-800"
          >
            Make another request
          </button>
        </div>
      ) : (
        <>
          <label className="mt-4 block text-xs font-semibold text-[#41544c]" htmlFor="wd-amount">
            Amount ({asset})
          </label>
          <div className="relative mt-1">
            <input
              id="wd-amount"
              inputMode="decimal"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              placeholder="0.00"
              className="w-full rounded-xl border border-[#dfe8e2] bg-[#fbfdfb] px-3 py-2 pr-20 text-sm text-[#0b2a22] outline-none focus:border-[#0b4537]"
            />
            <button
              type="button"
              onClick={() => balance > 0 && setAmount(String(balance))}
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full bg-[#eef7eb] px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-[#2f7a4a]"
            >
              <Banknote size={11} className="mr-1 inline" />
              Max
            </button>
          </div>
          {(tooLow || tooHigh) && (
            <p className="mt-1 text-xs text-red-600">
              {tooLow
                ? `Minimum withdrawal is ${formatStable(minimum ?? 0, asset)}.`
                : 'Amount exceeds your available balance.'}
            </p>
          )}
          {quote && !tooLow && !tooHigh && (
            <div className="mt-2 rounded-xl bg-[#f4f8f3] px-3 py-2 text-[11px] text-[#41544c]">
              <div className="flex items-center justify-between gap-3">
                <span>{formatFeePct(feeBps ?? 0)} fee</span>
                <span className="font-semibold">{formatStable(quote.fee, asset)}</span>
              </div>
              <div className="mt-1 flex items-center justify-between gap-3">
                <span>You receive</span>
                <span className="font-semibold text-[#0b4537]">{formatStable(quote.net, asset)}</span>
              </div>
            </div>
          )}
          {error && (
            <p role="alert" className="mt-2 rounded-lg border border-red-200 bg-red-50 p-2 text-xs text-red-700">
              {error}
            </p>
          )}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <p className="flex items-center gap-1 text-[11px] text-[#829088]">
              <Clock3 size={12} />
              {destination
                ? `Payout to ${destination.asset} on ${NETWORK_LABELS[destination.network]} · ${destination.address_masked ?? 'saved wallet'}`
                : 'Save a crypto payout wallet below before withdrawing.'}
            </p>
            <button
              type="button"
              onClick={() => void submit()}
              disabled={!canSubmit}
              className="rounded-full bg-[#0b4537] px-4 py-2 text-xs font-semibold text-white disabled:opacity-40"
            >
              {busy ? 'Submitting…' : 'Request withdrawal'}
            </button>
          </div>
          {guard && !guard.allowed && <p className="mt-2 text-[11px] font-medium text-amber-700">{guard.message}</p>}
        </>
      )}

      {confirmOpen && destination && schedule && (
        <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/65 p-4 backdrop-blur-sm sm:items-center" role="dialog" aria-modal="true" aria-labelledby="withdraw-card-confirm-title">
          <div className="w-full max-w-md rounded-3xl border border-[#dfe8e2] bg-[#f4f8f3] p-5 text-[#0b4537] shadow-2xl">
            <p className="text-[10px] font-bold uppercase tracking-[.16em] text-[#65a85c]">Final check</p>
            <h2 id="withdraw-card-confirm-title" className="mt-1 text-xl font-semibold">Confirm network and fee</h2>
            <dl className="mt-4 space-y-2 rounded-2xl border border-[#dfe8e2] bg-white p-4 text-sm">
              <div className="flex justify-between gap-3"><dt className="text-[#60716b]">Amount</dt><dd className="font-semibold">{formatStable(parsedAmount, asset)}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-[#60716b]">Network</dt><dd className="text-right font-semibold">{NETWORK_LABELS[destination.network]}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-[#60716b]">Destination</dt><dd className="max-w-[60%] break-all text-right font-mono text-xs font-semibold">{destination.address_masked ?? 'saved wallet'}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-[#60716b]">Fee</dt><dd className="font-semibold">{formatFeePct(feeBps ?? 0)}</dd></div>
              <div className="flex justify-between gap-3 border-t border-[#e7eee8] pt-2"><dt className="font-semibold">You receive</dt><dd className="font-semibold text-[#2f7a4a]">{formatStable(quote?.net ?? 0, asset)}</dd></div>
            </dl>
            <label className="mt-4 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-900">
              <input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} className="mt-0.5 size-4 shrink-0 accent-[#0b4537]" />
              I checked the network, address, and fee. I understand this withdrawal cannot be reversed after broadcast.
            </label>
            <div className="mt-4 flex gap-2">
              <button type="button" onClick={() => setConfirmOpen(false)} className="flex-1 rounded-xl border border-[#dfe8e2] bg-white py-3 text-sm font-semibold text-[#0b4537]">
                Cancel
              </button>
              <button
                type="button"
                disabled={!confirmed || busy}
                onClick={() => {
                  setConfirmOpen(false)
                  void submit(true)
                }}
                className="flex-1 rounded-xl bg-[#0b4537] py-3 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-45"
              >
                {busy ? 'Submitting…' : 'Confirm withdrawal'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  )
}

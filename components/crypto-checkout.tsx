'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import QRCode from 'qrcode'
import { verifyCryptoOrder, verifyDeposit } from '@/lib/payment-operations-api'
import { getDepositAddress } from '@/lib/deposit-address'
import { automatedNetworksForAsset, networksForAsset, NETWORK_LABELS, STABLECOINS, supportsAutomatedCryptApi, type CryptoNetwork, type Stablecoin } from '@/lib/stablecoins'
import { DEPOSIT_PRESETS, DEPOSIT_RAIL_MINIMUMS, MAX_DEPOSIT_USDT, MIN_DEPOSIT_USDT } from '@/lib/program-limits'
import { Info } from 'lucide-react'
import { forgetPendingDeposit, rememberPendingDeposit, type PendingDepositOrder } from '@/lib/pending-wallet-activity'

type Payment = {
  order_id: string
  network: string
  currency: string
  address_in: string
  amount: number | null
  minimum?: string
  order_status?: string
  provider?: string
  instructions?: string | null
  confirmations?: number | null
  expires_at?: string | null
}

const ORDER_TTL_MS = 30 * 60 * 1000
const DEFAULT_CONFIRMATIONS = 3

const statusClass = (status: string) => {
  if (status === 'paid') return 'bg-emerald-400/10 text-emerald-300 border-emerald-400/30'
  if (status === 'pending') return 'bg-amber-400/10 text-amber-300 border-amber-400/30'
  if (status === 'expired' || status === 'failed') return 'bg-rose-400/10 text-rose-300 border-rose-400/30'
  return 'bg-slate-700/40 text-slate-300 border-slate-600/40'
}

function formatCountdown(ms: number) {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000))
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return `${minutes}:${String(seconds).padStart(2, '0')}`
}

/** TRC20's static rail has a 25 USDT floor; route smaller deposits to BEP20 or Polygon. */
function preferredDepositNetwork(asset: Stablecoin, amount: number): CryptoNetwork | null {
  if (!Number.isFinite(amount) || amount <= 0 || amount >= DEPOSIT_RAIL_MINIMUMS.TRC20) return null
  const allowed = networksForAsset(asset)
  if (allowed.includes('BEP20') && amount >= DEPOSIT_RAIL_MINIMUMS.BEP20) return 'BEP20'
  if (allowed.includes('POLYGON') && amount >= DEPOSIT_RAIL_MINIMUMS.POLYGON) return 'POLYGON'
  return null
}

export function CryptoCheckout({
  userId,
  asset = 'USDT',
  defaultNetwork = 'TRC20',
  onAssetChange,
  onNetworkChange,
  onVerified,
  onOrderCreated,
  onPaidChange,
  paidAction,
  initialAmount,
}: {
  userId: string
  asset?: Stablecoin
  defaultNetwork?: CryptoNetwork
  onAssetChange?: (asset: Stablecoin) => void
  onNetworkChange?: (network: CryptoNetwork) => void
  onVerified?: (amount: number | null) => void
  onOrderCreated?: (order: PendingDepositOrder) => void
  onPaidChange?: (paid: boolean) => void
  paidAction?: ReactNode
  initialAmount?: number
}) {
  const networks = networksForAsset(asset).map((value) => ({
    value,
    label: `${asset} · ${NETWORK_LABELS[value]}`,
    short: NETWORK_LABELS[value],
  }))
  const [network, setNetwork] = useState<CryptoNetwork>(() => {
    const allowed = networksForAsset(asset)
    const automated = automatedNetworksForAsset(asset)
    return automated.includes(defaultNetwork) ? defaultNetwork : automated[0] ?? allowed[0]
  })
  const [amount, setAmount] = useState(() => (initialAmount && initialAmount > 0 ? String(initialAmount) : ''))
  const [payment, setPayment] = useState<Payment | null>(null)
  const [qr, setQr] = useState('')
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  const [copiedAmount, setCopiedAmount] = useState(false)
  const [txHash, setTxHash] = useState('')
  const [verifying, setVerifying] = useState(false)
  const [verifyMessage, setVerifyMessage] = useState('')
  const [now, setNow] = useState(() => Date.now())
  const [expiresAt, setExpiresAt] = useState<number | null>(null)
  const notifiedRef = useRef(false)
  const appliedInitialRef = useRef<number | null>(null)

  function notifyVerified(amount: number | null) {
    if (notifiedRef.current) return
    notifiedRef.current = true
    if (payment?.order_id) forgetPendingDeposit(payment.order_id)
    onVerified?.(amount)
  }

  useEffect(() => {
    const allowed = networksForAsset(asset)
    const automated = automatedNetworksForAsset(asset)
    setNetwork((current) => {
      if (!allowed.includes(current)) {
        return automated.includes(defaultNetwork) ? defaultNetwork : automated[0] ?? allowed[0]
      }
      if (!automated.length) return current
      return automated.includes(current) ? current : automated.includes(defaultNetwork) ? defaultNetwork : automated[0]
    })
  }, [asset, defaultNetwork])

  useEffect(() => {
    onNetworkChange?.(network)
  }, [network, onNetworkChange])

  useEffect(() => {
    notifiedRef.current = false
    setPayment(null)
    setQr('')
    setStatus('')
    setError('')
    setVerifyMessage('')
    setExpiresAt(null)
  }, [asset, network])

  function changeAmount(value: string) {
    const numericAmount = Number(value.replace(/[^0-9.]/g, ''))
    const preferred = preferredDepositNetwork(asset, numericAmount)
    if (network === 'TRC20' && preferred) setNetwork(preferred)
    setAmount(value)
    setPayment(null)
    setQr('')
    setStatus('')
    setError('')
    setVerifyMessage('')
    setExpiresAt(null)
  }

  function changeNetwork(value: CryptoNetwork) {
    const numericAmount = Number(amount.replace(/[^0-9.]/g, ''))
    const preferred = preferredDepositNetwork(asset, numericAmount)
    setNetwork(value === 'TRC20' && preferred ? preferred : value)
  }

  async function createPayment() {
    const numericAmount = amount ? Number(amount) : null
    if (numericAmount != null && (!Number.isFinite(numericAmount) || numericAmount <= 0)) {
      setError('Enter a valid amount greater than zero.')
      return
    }
    if (numericAmount != null && numericAmount < MIN_DEPOSIT_USDT) {
      setError(`The minimum deposit is ${MIN_DEPOSIT_USDT} ${asset}.`)
      return
    }
    if (numericAmount != null && numericAmount > MAX_DEPOSIT_USDT) {
      setError(`The maximum deposit is ${MAX_DEPOSIT_USDT} ${asset}.`)
      return
    }
    setBusy(true)
    setError('')
    notifiedRef.current = false
    setPayment(null)
    setQr('')
    setStatus('')
    setTxHash('')
    setVerifyMessage('')
    setCopied(false)
    setCopiedAmount(false)
    setExpiresAt(null)
    setNow(Date.now())
    const depositNetwork =
      (network === 'TRC20' ? preferredDepositNetwork(asset, numericAmount ?? 0) : null) ?? network
    try {
      const automated = supportsAutomatedCryptApi(asset, depositNetwork)
      if (!automated) {
        const info = await getDepositAddress(asset, depositNetwork)
        if (!info.configured || !info.address) {
          throw new Error(`No active ${asset} deposit address is configured for ${NETWORK_LABELS[depositNetwork]}.`)
        }
        if (numericAmount != null && info.min_amount > 0 && numericAmount * 100 < info.min_amount) {
          throw new Error(`The minimum ${asset} deposit on ${NETWORK_LABELS[depositNetwork]} is ${(info.min_amount / 100).toLocaleString('en-US')} ${asset}.`)
        }
        const maxAmount = info.max_amount ?? 0
        if (numericAmount != null && maxAmount > 0 && numericAmount * 100 > maxAmount) {
          throw new Error(`The maximum ${asset} deposit on ${NETWORK_LABELS[depositNetwork]} is ${(maxAmount / 100).toLocaleString('en-US')} ${asset}.`)
        }
        const staticOrderId = `static_${depositNetwork}_${Date.now()}`
        setPayment({
          order_id: staticOrderId,
          network: depositNetwork,
          currency: asset,
          address_in: info.address,
          amount: numericAmount,
          minimum: info.min_amount > 0 ? String(info.min_amount / 100) : undefined,
          order_status: 'pending',
          provider: 'static',
          instructions: info.instructions,
          confirmations: info.confirmations,
          expires_at: null,
        })
        setStatus('pending')
        setQr(await QRCode.toDataURL(info.address, { margin: 1, width: 240 }))
        const pending = rememberPendingDeposit({
          order_id: staticOrderId,
          network: depositNetwork,
          asset,
          amount: numericAmount,
          status: 'pending_review',
          provider: 'static',
          user_id: userId,
        })
        onOrderCreated?.(pending)
        return
      }
      const res = await fetch('/api/crypto/create-payment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, asset, network: depositNetwork, amount: numericAmount ?? undefined }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Unable to create payment')
      const expiry = data.expires_at ? Date.parse(data.expires_at) : NaN
      setPayment(data)
      setStatus(data.order_status ?? 'pending')
      setExpiresAt(Number.isFinite(expiry) ? expiry : Date.now() + ORDER_TTL_MS)
      setNow(Date.now())
      setQr(await QRCode.toDataURL(data.address_in, { margin: 1, width: 240 }))
      if (data.order_id) {
        const pending = rememberPendingDeposit({
          order_id: String(data.order_id),
          network: depositNetwork,
          asset,
          amount: numericAmount,
          status: data.order_status ?? 'pending',
          provider: data.provider,
          user_id: userId,
        })
        onOrderCreated?.(pending)
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Something went wrong')
    } finally {
      setBusy(false)
    }
  }

  async function refreshStatus() {
    if (!payment) return
    try {
      const res = await fetch(`/api/crypto/status?orderId=${encodeURIComponent(payment.order_id)}`)
      const data = await res.json()
      if (res.ok && data.status === 'paid') {
        setStatus('paid')
        notifyVerified(payment.amount ?? null)
      } else if (res.ok && data.status) {
        setStatus(data.status)
      }
    } catch {
      // transient polling failure; the next tick retries
    }
  }

  useEffect(() => {
    if (!payment || status === 'paid' || payment.provider === 'static') return
    const id = setInterval(refreshStatus, 6000)
    return () => clearInterval(id)
  }, [payment, status])

  useEffect(() => {
    if (!payment || status === 'paid' || payment.provider === 'static') return
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [payment, status])

  useEffect(() => {
    onPaidChange?.(status === 'paid')
  }, [status, onPaidChange])

  useEffect(() => {
    if (!initialAmount || initialAmount <= 0) {
      appliedInitialRef.current = null
      return
    }
    if (appliedInitialRef.current === initialAmount) return
    appliedInitialRef.current = initialAmount
    setAmount(String(initialAmount))
    setPayment(null)
    setQr('')
    setStatus('')
    setError('')
    setVerifyMessage('')
    setExpiresAt(null)
    const preferred = preferredDepositNetwork(asset, initialAmount)
    if (preferred) setNetwork((current) => (current === 'TRC20' ? preferred : current))
  }, [initialAmount, asset])

  async function copyToClipboard(value: string, mark: (value: boolean) => void) {
    if (!value) return
    try {
      await navigator.clipboard.writeText(value)
      mark(true)
      setTimeout(() => mark(false), 1500)
    } catch {
      mark(false)
    }
  }

  async function verifyPayment() {
    if (!payment || !txHash.trim()) return
    setVerifying(true)
    setVerifyMessage('')
    try {
      if (payment.provider === 'static') {
        const result = await verifyDeposit({
          reference: txHash.trim(),
          orderId: payment.order_id,
          expectedAmount: payment.amount,
          network: payment.network,
          asset: payment.currency,
        })
        if (result.success || result.verified || result.auto_credit?.credited) {
          setStatus('paid')
          setVerifyMessage('Payment verified and credited to your wallet.')
          notifyVerified(payment.amount ?? null)
        } else {
          setVerifyMessage(result.reason || 'Payment is not confirmed yet. Try again after more confirmations.')
        }
      } else {
        const result = await verifyCryptoOrder(payment.order_id, txHash.trim(), {
          expectedAmount: payment.amount,
          network: payment.network,
          asset: payment.currency,
        })
        if (result.credited) {
          setStatus('paid')
          setVerifyMessage('Payment verified and credited to your wallet.')
          notifyVerified(payment.amount ?? null)
        } else {
          setVerifyMessage(result.reason || 'Payment is not confirmed yet. Try again after more confirmations.')
        }
      }
    } catch (cause) {
      setVerifyMessage(cause instanceof Error ? cause.message : 'Verification failed')
    } finally {
      setVerifying(false)
    }
  }

  const networkMeta = payment ? networks.find((item) => item.value === payment.network) : null
  const networkShort = networkMeta?.short ?? payment?.network ?? ''
  const confirmationCount = (() => {
    const value = Number(payment?.confirmations ?? DEFAULT_CONFIRMATIONS)
    return Number.isFinite(value) && value > 0 ? value : DEFAULT_CONFIRMATIONS
  })()
  const confirmationWindow = confirmationCount >= 20 ? '~2–5 min' : '~1–3 min'
  const remainingMs = expiresAt != null ? Math.max(0, expiresAt - now) : null
  const quoteExpired = remainingMs === 0 || status === 'expired'
  const amountLabel = payment
    ? payment.amount != null
      ? `${payment.amount} ${payment.currency}`
      : payment.minimum
        ? `at least ${payment.minimum} ${payment.currency}`
        : `— ${payment.currency}`
    : ''
  const copyAmountValue = payment?.amount != null ? String(payment.amount) : payment?.minimum ?? ''
  const numericDepositAmount = Number(amount.replace(/[^0-9.]/g, '')) || 0
  const routedNetwork = preferredDepositNetwork(asset, numericDepositAmount)
  const smallDeposit = numericDepositAmount > 0 && numericDepositAmount < DEPOSIT_RAIL_MINIMUMS.TRC20

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5 text-slate-100">
      <div className="mb-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">Deposit funds</h2>
          <span className="rounded-full border border-slate-700 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[.14em] text-slate-400">
            {payment ? 'Step 2 · Send & verify' : 'Step 1 · Choose asset'}
          </span>
        </div>
        <p className="mt-1 text-sm text-slate-400">
          USDT on TRC20 or BEP20 confirms automatically. USDC and other networks use the configured deposit address with one transaction-hash check.
        </p>
      </div>

      {!payment && (
        <>
        <div className="grid gap-3 sm:grid-cols-[1fr_1fr_140px_auto] sm:items-end">
          <label className="block text-sm">
            <span className="text-slate-400">Asset</span>
            <select
              value={asset}
              onChange={(event) => onAssetChange?.(event.target.value as Stablecoin)}
              disabled={!onAssetChange}
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white disabled:opacity-60"
            >
              {STABLECOINS.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm">
            <span className="text-slate-400">Deposit network</span>
            <select
              value={network}
              onChange={(event) => changeNetwork(event.target.value as CryptoNetwork)}
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white"
            >
              {networks.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm">
            <span className="text-slate-400">Amount ({asset})</span>
            <input
              value={amount}
              onChange={(event) => changeAmount(event.target.value)}
              inputMode="decimal"
              placeholder="100"
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white"
            />
          </label>
          <button
            onClick={createPayment}
            disabled={busy}
            className="h-10 rounded-lg bg-emerald-500 px-4 font-medium text-slate-950 disabled:opacity-50"
          >
            {busy ? 'Preparing…' : 'Continue'}
          </button>
        </div>
        <div className="mt-2 flex flex-wrap gap-2">
          {DEPOSIT_PRESETS.map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => changeAmount(String(preset))}
              className="rounded-full border border-slate-700 px-3 py-1 text-xs text-slate-300 hover:border-slate-500"
            >
              {preset} {asset}
            </button>
          ))}
        </div>
        {smallDeposit && (
          <p className="mt-3 inline-flex items-center gap-2 rounded-lg border border-amber-400/30 bg-amber-400/10 px-3 py-2 text-xs text-amber-100">
            <Info size={14} aria-hidden="true" />
            Amounts under {DEPOSIT_RAIL_MINIMUMS.TRC20} {asset} route via BEP20 or Polygon.
            {routedNetwork && network === routedNetwork ? ` ${NETWORK_LABELS[routedNetwork]} is selected.` : ''}
          </p>
        )}
        </>
      )}

      {error && (
        <p role="alert" className="mt-4 rounded-lg border border-red-400/20 bg-red-400/5 p-3 text-sm text-red-200">
          {error}
        </p>
      )}

      {payment && (
        <div className="mt-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[10px] font-semibold uppercase tracking-[.14em] text-slate-400">Step 2 · Send and verify</p>
            <button
              type="button"
              onClick={() => changeAmount(amount)}
              className="text-xs font-medium text-emerald-300 hover:text-emerald-200"
            >
              Change amount
            </button>
          </div>
          <div className="grid gap-5 rounded-xl border border-slate-800 bg-slate-950/60 p-4 sm:grid-cols-[240px_1fr]">
            <div className="space-y-2">
              <div className="rounded-lg border-2 border-rose-400/70 bg-rose-500/15 p-3 text-center text-xs font-bold leading-5 text-rose-100">
                <p>Send only {asset} on {networkShort}.</p>
                <p className="text-rose-200/90">Any other asset or network may be lost permanently.</p>
              </div>
              <div className="flex items-center justify-center rounded-lg bg-white p-2">
                {qr ? <img src={qr} alt="Deposit address QR code" width={224} height={224} /> : null}
              </div>
            </div>
            <div className="min-w-0">
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <span className={`rounded-full border px-2 py-0.5 text-xs font-medium ${statusClass(status)}`}>
                  {status || 'pending'}
                </span>
                <span className="text-xs text-slate-400">{networkShort}</span>
              </div>

              {status !== 'paid' && remainingMs != null && (
                <div className={`mb-3 flex flex-wrap items-center gap-2 text-xs ${quoteExpired ? 'text-rose-300' : 'text-slate-400'}`}>
                  <span
                    className={`rounded-full border px-2 py-0.5 font-semibold ${
                      quoteExpired ? 'border-rose-400/40 bg-rose-400/10' : 'border-slate-700 bg-slate-900'
                    }`}
                  >
                    {quoteExpired ? 'Quote expired' : `Quote expires in ${formatCountdown(remainingMs)}`}
                  </span>
                  {quoteExpired && (
                    <button
                      type="button"
                      onClick={createPayment}
                      disabled={busy}
                      className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-200 disabled:opacity-50"
                    >
                      Generate fresh address
                    </button>
                  )}
                </div>
              )}

              <p className="text-xs text-slate-400">
                {status === 'paid'
                  ? 'Payment confirmed.'
                  : `Estimated confirmation: ${confirmationWindow} · ${confirmationCount} confirmations`}
              </p>

              <p className="mt-3 text-xs uppercase tracking-wide text-slate-500">Exact amount</p>
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <p className="text-xl font-semibold">{amountLabel}</p>
                <button
                  type="button"
                  onClick={() => void copyToClipboard(copyAmountValue, (value) => setCopiedAmount(value))}
                  disabled={!copyAmountValue}
                  className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-200 disabled:opacity-50"
                >
                  {copiedAmount ? 'Copied' : 'Copy amount'}
                </button>
              </div>

              <p className="text-xs uppercase tracking-wide text-slate-500">Deposit address</p>
              <div className="mt-1 flex items-center gap-2">
                <code className="min-w-0 flex-1 truncate rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 font-mono text-sm">
                  {payment.address_in}
                </code>
                <button
                  type="button"
                  onClick={() => void copyToClipboard(payment.address_in, (value) => setCopied(value))}
                  className="rounded-lg border border-slate-700 px-3 py-2 text-sm"
                >
                  {copied ? 'Copied' : 'Copy'}
                </button>
              </div>
              <p className="mt-3 text-xs text-slate-500">Order {payment.order_id}</p>
            </div>
          </div>

          {payment.provider === 'static' && (
            <p className="rounded-xl border border-amber-400/20 bg-amber-400/5 p-3 text-sm text-amber-100">
              {payment.instructions || `This is a fixed deposit address. After sending ${asset}, paste the transaction hash below to verify and credit your wallet.`}
            </p>
          )}

          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
            <p className="text-sm font-medium text-slate-200">Already sent?</p>
            <p className="mt-1 text-xs text-slate-400">
              Paste the transaction hash to verify the payment and credit your wallet.
            </p>
            <div className="mt-3 flex flex-col gap-2 sm:flex-row">
              <input
                value={txHash}
                onChange={(event) => setTxHash(event.target.value)}
                placeholder="Transaction hash"
                className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 font-mono text-sm text-white"
              />
              <button
                onClick={verifyPayment}
                disabled={verifying || !txHash.trim()}
                className="rounded-lg bg-emerald-500 px-4 py-2 font-medium text-slate-950 disabled:opacity-50"
              >
                {verifying ? 'Verifying…' : 'Verify payment'}
              </button>
            </div>
            {verifyMessage && (
              <p className="mt-3 rounded-lg border border-slate-700 bg-slate-900 p-3 text-sm text-slate-200">{verifyMessage}</p>
            )}
            {status === 'paid' && paidAction ? <div className="mt-3">{paidAction}</div> : null}
          </div>
        </div>
      )}
    </div>
  )
}

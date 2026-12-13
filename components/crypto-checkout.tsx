'use client'

import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { verifyCryptoOrder } from '@/lib/payment-operations-api'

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
}

const NETWORKS = [
  { value: 'TRC20', label: 'USDT · Tron (TRC20)' },
  { value: 'BEP20', label: 'USDT · BNB Smart Chain (BEP20)' },
]

const statusClass = (status: string) => {
  if (status === 'paid') return 'bg-emerald-400/10 text-emerald-300 border-emerald-400/30'
  if (status === 'pending') return 'bg-amber-400/10 text-amber-300 border-amber-400/30'
  return 'bg-slate-700/40 text-slate-300 border-slate-600/40'
}

export function CryptoCheckout({ userId, defaultNetwork = 'TRC20' }: { userId: string; defaultNetwork?: string }) {
  const [network, setNetwork] = useState(defaultNetwork)
  const [amount, setAmount] = useState('')
  const [payment, setPayment] = useState<Payment | null>(null)
  const [qr, setQr] = useState('')
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  const [txHash, setTxHash] = useState('')
  const [verifying, setVerifying] = useState(false)
  const [verifyMessage, setVerifyMessage] = useState('')

  async function createPayment() {
    setBusy(true)
    setError('')
    setPayment(null)
    setQr('')
    setStatus('')
    setTxHash('')
    setVerifyMessage('')
    try {
      const res = await fetch('/api/crypto/create-payment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, network, amount: amount ? Number(amount) : undefined }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Unable to create payment')
      setPayment(data)
      setStatus(data.order_status ?? 'pending')
      setQr(await QRCode.toDataURL(data.address_in, { margin: 1, width: 240 }))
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
      if (res.ok && data.status) setStatus(data.status)
    } catch {
      // transient polling failure; the next tick retries
    }
  }

  useEffect(() => {
    if (!payment || status === 'paid') return
    const id = setInterval(refreshStatus, 6000)
    return () => clearInterval(id)
  }, [payment, status])

  async function copyAddress() {
    if (!payment) return
    await navigator.clipboard.writeText(payment.address_in)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  async function verifyPayment() {
    if (!payment || !txHash.trim()) return
    setVerifying(true)
    setVerifyMessage('')
    try {
      const result = await verifyCryptoOrder(payment.order_id, txHash.trim())
      if (result.credited) {
        setStatus('paid')
        setVerifyMessage('Payment verified and credited to your wallet.')
      } else {
        setVerifyMessage(result.reason || 'Payment is not confirmed yet. Try again after more confirmations.')
      }
    } catch (cause) {
      setVerifyMessage(cause instanceof Error ? cause.message : 'Verification failed')
    } finally {
      setVerifying(false)
    }
  }

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5 text-slate-100">
      <div className="mb-4">
        <h2 className="text-lg font-semibold">Pay with crypto</h2>
        <p className="text-sm text-slate-400">Send USDT to the address below. The order confirms automatically.</p>
      </div>

      <div className="grid gap-3 sm:grid-cols-[1fr_140px_auto] sm:items-end">
        <label className="block text-sm">
          <span className="text-slate-400">Network</span>
          <select
            value={network}
            onChange={(event) => setNetwork(event.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white"
          >
            {NETWORKS.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm">
          <span className="text-slate-400">Amount (USDT)</span>
          <input
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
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
          {busy ? 'Creating…' : 'Generate address'}
        </button>
      </div>

      {error && (
        <p role="alert" className="mt-4 rounded-lg border border-red-400/20 bg-red-400/5 p-3 text-sm text-red-200">
          {error}
        </p>
      )}

      {payment && (
        <div className="mt-5 space-y-4">
          <div className="grid gap-5 rounded-xl border border-slate-800 bg-slate-950/60 p-4 sm:grid-cols-[240px_1fr]">
            <div className="flex items-center justify-center rounded-lg bg-white p-2">
              {qr ? <img src={qr} alt="Deposit address QR code" width={224} height={224} /> : null}
            </div>
            <div className="min-w-0">
              <div className="mb-3 flex items-center gap-2">
                <span className={`rounded-full border px-2 py-0.5 text-xs font-medium ${statusClass(status)}`}>
                  {status || 'pending'}
                </span>
                <span className="text-xs text-slate-400">{payment.network}</span>
              </div>
              <p className="text-xs uppercase tracking-wide text-slate-500">Exact amount</p>
              <p className="mb-3 text-xl font-semibold">
                {payment.amount != null
                  ? `${payment.amount} ${payment.currency}`
                  : `at least ${payment.minimum ?? '—'} ${payment.currency}`}
              </p>
              <p className="text-xs uppercase tracking-wide text-slate-500">Deposit address</p>
              <div className="mt-1 flex items-center gap-2">
                <code className="min-w-0 flex-1 truncate rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 font-mono text-sm">
                  {payment.address_in}
                </code>
                <button onClick={copyAddress} className="rounded-lg border border-slate-700 px-3 py-2 text-sm">
                  {copied ? 'Copied' : 'Copy'}
                </button>
              </div>
              <p className="mt-3 text-xs text-slate-500">Order {payment.order_id}</p>
            </div>
          </div>

          {payment.provider === 'static' && (
            <p className="rounded-xl border border-amber-400/20 bg-amber-400/5 p-3 text-sm text-amber-100">
              {payment.instructions || 'This is a fixed deposit address. After sending USDT, paste the transaction hash below to verify and credit your wallet.'}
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
          </div>
        </div>
      )}
    </div>
  )
}

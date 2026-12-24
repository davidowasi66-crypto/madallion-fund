'use client'

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import QRCode from 'qrcode'
import { Check, Copy, ExternalLink, Info, Loader2, ShieldCheck } from 'lucide-react'
import { verifyCryptoOrder } from '@/lib/payment-operations-api'
import { explorerTxUrl, isCryptoNetwork, NETWORK_LABELS, type CryptoNetwork } from '@/lib/stablecoins'
import { DEPOSIT_PRESETS, DEPOSIT_RAIL_MINIMUMS, MAX_DEPOSIT_USDT, MIN_DEPOSIT_USDT } from '@/lib/program-limits'
import { forgetPendingDeposit, rememberPendingDeposit, type PendingDepositOrder } from '@/lib/pending-wallet-activity'
import { AssetIcon, CoinBadgeIcon } from '@/components/brand-mark'

type Lane = 'direct' | 'multi'
type MultiCoin = { coin: string; label: string; networks: Array<{ id: string; label: string }> }
type ProviderInfo = { cryptapiNetworks: Array<{ asset: string; network: string; ticker: string }>; nowpaymentsEnabled: boolean; multiCoins: MultiCoin[] }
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
  pay_currency?: string | null
  pay_currency_code?: string | null
  payin_extra_id?: string | null
  pay_amount?: number | null
  rate?: number | null
  coin_network?: string | null
  track_id?: string | null
}

const ORDER_TTL_MS = 30 * 60 * 1000
const DEFAULT_CONFIRMATIONS = 3
const DIRECT_ASSET = 'USDT'
const DIRECT_NETWORKS: CryptoNetwork[] = ['BEP20', 'POLYGON', 'TRC20']
const EXPLORER_LABELS: Record<CryptoNetwork, string> = {
  TRC20: 'TronScan',
  ERC20: 'Etherscan',
  BEP20: 'BscScan',
  SOLANA: 'Solscan',
  POLYGON: 'Polygonscan',
  BASE: 'Basescan',
}

const statusClass = (status: string) => {
  if (status === 'paid') return 'border-emerald-400/30 bg-emerald-400/10 text-emerald-300'
  if (status === 'pending' || status === 'pending_review') return 'border-amber-400/30 bg-amber-400/10 text-amber-300'
  if (status === 'expired' || status === 'failed') return 'border-rose-400/30 bg-rose-400/10 text-rose-300'
  return 'border-slate-600/40 bg-slate-700/40 text-slate-300'
}

const formatCountdown = (ms: number) => {
  const total = Math.max(0, Math.ceil(ms / 1000))
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}

const railMinimum = (network: CryptoNetwork) => (DEPOSIT_RAIL_MINIMUMS as Record<string, number>)[network] ?? 0

function preferredNetwork(amount: number, current: CryptoNetwork): CryptoNetwork | null {
  if (!Number.isFinite(amount) || amount <= 0) return null
  const minimum = railMinimum(current)
  if (!minimum || amount >= minimum) return null
  if (amount >= DEPOSIT_RAIL_MINIMUMS.BEP20) return 'BEP20'
  if (amount >= DEPOSIT_RAIL_MINIMUMS.POLYGON) return 'POLYGON'
  return null
}

const numeric = (value: string) => Number(value.replace(/[^0-9.]/g, '')) || 0

export function CryptoCheckout({
  userId,
  defaultNetwork = 'BEP20',
  onNetworkChange,
  onVerified,
  onCredited,
  onOrderCreated,
  onPaidChange,
  paidAction,
  initialAmount,
  planName,
}: {
  userId: string
  asset?: 'USDT' | 'USDC'
  defaultNetwork?: CryptoNetwork
  onAssetChange?: (asset: 'USDT' | 'USDC') => void
  onNetworkChange?: (network: CryptoNetwork) => void
  onVerified?: (amount: number | null) => void
  onCredited?: (amount: number | null) => void
  onOrderCreated?: (order: PendingDepositOrder) => void
  onPaidChange?: (paid: boolean) => void
  paidAction?: ReactNode
  initialAmount?: number
  planName?: string
}) {
  const [lane, setLane] = useState<Lane>('direct')
  const [providers, setProviders] = useState<ProviderInfo | null>(null)
  const [network, setNetwork] = useState<CryptoNetwork>(() => (DIRECT_NETWORKS.includes(defaultNetwork) ? defaultNetwork : 'BEP20'))
  const [amount, setAmount] = useState(() => (initialAmount && initialAmount > 0 ? String(initialAmount) : ''))
  const [multiCoin, setMultiCoin] = useState('USDC')
  const [multiNetwork, setMultiNetwork] = useState('ETH')
  const [multiAmount, setMultiAmount] = useState(() => (initialAmount && initialAmount > 0 ? String(initialAmount) : ''))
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

  const multiCoins = providers?.multiCoins ?? []
  const selectedCoin = useMemo(() => multiCoins.find((coin) => coin.coin === multiCoin) ?? multiCoins[0], [multiCoin, multiCoins])

  useEffect(() => {
    let active = true
    fetch('/api/crypto/providers', { cache: 'no-store' })
      .then((response) => (response.ok ? response.json() : null))
      .then((payload) => { if (active && payload) setProviders(payload as ProviderInfo) })
      .catch(() => undefined)
    return () => { active = false }
  }, [])

  useEffect(() => {
    if (!selectedCoin) return
    setMultiNetwork((current) =>
      selectedCoin.networks.some((item) => item.id === current) ? current : selectedCoin.networks[0]?.id ?? '',
    )
  }, [selectedCoin])

  useEffect(() => { onNetworkChange?.(network) }, [network, onNetworkChange])

  useEffect(() => {
    notifiedRef.current = false
    setPayment(null)
    setQr('')
    setStatus('')
    setError('')
    setVerifyMessage('')
    setExpiresAt(null)
  }, [lane, network])

  function notifyVerified(creditedAmount: number | null) {
    if (notifiedRef.current) return
    notifiedRef.current = true
    if (payment?.order_id) forgetPendingDeposit(payment.order_id)
    onVerified?.(creditedAmount)
    onCredited?.(creditedAmount)
  }

  function resetPayment() {
    setPayment(null)
    setQr('')
    setStatus('')
    setError('')
    setVerifyMessage('')
    setExpiresAt(null)
    setTxHash('')
    setCopied(false)
    setCopiedAmount(false)
  }

  function changeAmount(value: string) {
    const preferred = preferredNetwork(numeric(value), network)
    if (preferred) setNetwork(preferred)
    setAmount(value)
    resetPayment()
  }

  function changeNetwork(value: CryptoNetwork) {
    setNetwork(preferredNetwork(numeric(amount), value) ?? value)
  }

  async function createDirectPayment() {
    const value = numeric(amount)
    if (!(value > 0)) return setError('Enter a valid amount greater than zero.')
    if (value < MIN_DEPOSIT_USDT) return setError(`The minimum deposit is ${MIN_DEPOSIT_USDT} ${DIRECT_ASSET}.`)
    if (value > MAX_DEPOSIT_USDT) return setError(`The maximum deposit is ${MAX_DEPOSIT_USDT} ${DIRECT_ASSET}.`)
    setBusy(true)
    setError('')
    notifiedRef.current = false
    resetPayment()
    setNow(Date.now())
    const depositNetwork = preferredNetwork(value, network) ?? network
    try {
      const res = await fetch('/api/crypto/create-payment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, asset: DIRECT_ASSET, network: depositNetwork, amount: value }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Unable to create payment')
      const expiry = data.expires_at ? Date.parse(data.expires_at) : NaN
      const initialStatus = data.provider === 'static' ? 'pending_review' : data.order_status ?? 'pending'
      setPayment(data as Payment)
      setStatus(initialStatus)
      setExpiresAt(data.provider === 'static' ? null : Number.isFinite(expiry) ? expiry : Date.now() + ORDER_TTL_MS)
      setNow(Date.now())
      setQr(await QRCode.toDataURL(data.address_in, { margin: 1, width: 240 }))
      onOrderCreated?.(rememberPendingDeposit({ order_id: String(data.order_id), network: depositNetwork, asset: DIRECT_ASSET, amount: value, status: initialStatus, provider: data.provider, user_id: userId }))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Something went wrong')
    } finally {
      setBusy(false)
    }
  }

  async function createMultiPayment() {
    const value = numeric(multiAmount)
    if (!(value > 0)) return setError('Enter the USDT value you want to deposit.')
    if (value < MIN_DEPOSIT_USDT) return setError(`The minimum deposit is ${MIN_DEPOSIT_USDT} USDT.`)
    if (value > MAX_DEPOSIT_USDT) return setError(`The maximum deposit is ${MAX_DEPOSIT_USDT} USDT.`)
    if (!selectedCoin) return setError('Choose a coin to continue.')
    setBusy(true)
    setError('')
    notifiedRef.current = false
    resetPayment()
    setNow(Date.now())
    try {
      const res = await fetch('/api/crypto/create-payment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, provider: 'nowpayments', coin: selectedCoin.coin, coinNetwork: multiNetwork, amount: value }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Unable to create the multi-coin payment')
      const expiry = data.expires_at ? Date.parse(data.expires_at) : NaN
      const next: Payment = {
        order_id: data.order_id,
        network: data.coin_network ?? data.network ?? multiNetwork,
        coin_network: data.coin_network ?? data.network ?? multiNetwork,
        currency: 'USDT',
        address_in: data.address_in,
        amount: value,
        order_status: data.order_status ?? 'pending',
        provider: 'nowpayments',
        pay_currency: data.pay_currency ?? selectedCoin.coin,
        pay_currency_code: data.pay_currency_code ?? null,
        payin_extra_id: data.payin_extra_id ?? null,
        pay_amount: data.pay_amount ?? null,
        rate: data.rate ?? null,
        track_id: data.track_id ?? null,
        expires_at: data.expires_at ?? null,
      }
      setPayment(next)
      setStatus(next.order_status ?? 'pending')
      setExpiresAt(Number.isFinite(expiry) ? expiry : Date.now() + ORDER_TTL_MS)
      setQr(await QRCode.toDataURL(data.address_in, { margin: 1, width: 240 }))
      onOrderCreated?.(rememberPendingDeposit({ order_id: String(data.order_id), network: String(next.network), asset: 'USDT', amount: value, status: next.order_status ?? 'pending', provider: 'nowpayments', user_id: userId }))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Something went wrong')
    } finally {
      setBusy(false)
    }
  }

  async function refreshStatus() {
    if (!payment) return null
    try {
      const res = await fetch(`/api/crypto/status?orderId=${encodeURIComponent(payment.order_id)}`)
      const data = await res.json()
      if (res.ok && (data.status === 'paid' || data.ledger_status === 'credited')) {
        setStatus('paid')
        notifyVerified(payment.amount ?? null)
      } else if (res.ok && (data.status || data.ledger_status)) {
        setStatus(data.ledger_status === 'pending_review' ? 'pending_review' : data.status)
      }
      return data
    } catch {
      return null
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

  useEffect(() => { onPaidChange?.(status === 'paid') }, [status, onPaidChange])

  useEffect(() => {
    if (!initialAmount || initialAmount <= 0) { appliedInitialRef.current = null; return }
    if (appliedInitialRef.current === initialAmount) return
    appliedInitialRef.current = initialAmount
    setAmount(String(initialAmount))
    setMultiAmount(String(initialAmount))
    resetPayment()
    const preferred = preferredNetwork(initialAmount, network)
    if (preferred) setNetwork(preferred)
  }, [initialAmount, network])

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
    if (!payment) return
    if (payment.provider === 'nowpayments') {
      setVerifying(true)
      setVerifyMessage('Checking the server for payment confirmation…')
      const data = await refreshStatus()
      setVerifyMessage(data?.status === 'paid' ? 'Payment confirmed and credited to your wallet.' : 'The payment has not been confirmed yet. It will credit automatically when confirmed.')
      setVerifying(false)
      return
    }
    if (!txHash.trim()) return
    setVerifying(true)
    setVerifyMessage('')
    try {
      const result = await verifyCryptoOrder(payment.order_id, txHash.trim(), { expectedAmount: payment.amount, network: payment.network, asset: payment.currency })
      if (result.credited || result.already_processed) {
        setStatus('paid')
        setVerifyMessage('Payment verified and credited to your wallet.')
        notifyVerified(payment.amount ?? null)
      } else if (result.review_required || result.submitted) {
        setStatus('pending_review')
        setVerifyMessage(result.message || 'Static deposit claim submitted for admin review.')
      } else {
        setVerifyMessage(result.reason || 'Payment is not confirmed yet. Try again after more confirmations.')
      }
    } catch (cause) {
      setVerifyMessage(cause instanceof Error ? cause.message : 'Verification failed')
    } finally {
      setVerifying(false)
    }
  }

  const networkShort = payment
    ? payment.provider === 'nowpayments'
      ? `${payment.pay_currency ?? 'Coin'} · ${payment.network}`
      : NETWORK_LABELS[payment.network as CryptoNetwork] ?? payment.network
    : ''
  const explorerNetwork = payment && payment.provider !== 'nowpayments' && isCryptoNetwork(payment.network) ? payment.network : null
  const explorerUrl = explorerNetwork && txHash.trim() ? explorerTxUrl(explorerNetwork, txHash) : null
  const confirmations = (() => {
    const value = Number(payment?.confirmations ?? DEFAULT_CONFIRMATIONS)
    return Number.isFinite(value) && value > 0 ? value : DEFAULT_CONFIRMATIONS
  })()
  const remainingMs = expiresAt != null ? Math.max(0, expiresAt - now) : null
  const quoteExpired = remainingMs === 0 || status === 'expired'
  const amountLabel = payment
    ? payment.pay_amount != null
      ? `${payment.pay_amount} ${payment.pay_currency ?? 'coin'}`
      : payment.amount != null ? `${payment.amount} ${payment.currency}` : `— ${payment.currency}`
    : ''
  const copyAmountValue = payment?.pay_amount != null ? String(payment.pay_amount) : payment?.amount != null ? String(payment.amount) : ''
  const smallDeposit = Boolean(preferredNetwork(numeric(amount), network))

  return (
    <div className="wallet-panel-enter rounded-2xl border border-white/10 bg-[#081c17]/80 p-5 text-slate-100 shadow-[0_24px_70px_rgba(0,0,0,.24)]">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[.18em] text-[#C7A566]">Deposit</p>
          <h2 className="mt-1 text-lg font-semibold text-white">Fund your wallet</h2>
          {planName ? <p className="mt-1 text-xs text-[#9EB0A8]">Funding {planName}</p> : null}
        </div>
        <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[.14em] text-[#9EB0A8]">
          {payment ? 'Step 2 · Send & verify' : 'Step 1 · Choose a lane'}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-2 rounded-xl border border-white/10 bg-black/20 p-1">
        {(['direct', 'multi'] as Lane[]).map((value) => (
          <button key={value} type="button" onClick={() => setLane(value)} className={`rounded-lg px-3 py-2.5 text-left text-xs font-semibold transition ${lane === value ? 'bg-[#C7A566] text-[#171208]' : 'text-[#A8C7B8] hover:bg-white/5'}`}>
            <span className="block">{value === 'direct' ? 'Direct USDT' : 'Any coin → USDT'}</span>
            <span className={`mt-0.5 block text-[10px] font-medium ${lane === value ? 'text-[#4A3818]' : 'text-[#72857C]'}`}>{value === 'direct' ? '80/20 cold-hot vault' : '15+ assets auto-convert'}</span>
          </button>
        ))}
      </div>

      {!payment && lane === 'direct' && (
        <div className="mt-5 space-y-4">
          <div className="grid grid-cols-3 gap-2">
            {DIRECT_NETWORKS.map((value) => (
              <button key={value} type="button" onClick={() => changeNetwork(value)} className={`rounded-xl border px-2.5 py-3 text-left transition ${network === value ? 'border-[#C7A566] bg-[#C7A566]/15' : 'border-white/10 bg-white/[.03] hover:border-white/20'}`}>
                <AssetIcon symbol={value} size={20} />
                <span className="mt-2 block text-xs font-semibold text-white">{value === 'BEP20' ? 'BEP20' : value === 'POLYGON' ? 'Polygon' : 'TRC20'}</span>
                <span className="mt-0.5 block text-[10px] text-[#9EB0A8]">min {railMinimum(value)} USDT</span>
              </button>
            ))}
          </div>
          <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
            <label className="block text-sm">
              <span className="text-[#9EB0A8]">Amount (USDT)</span>
              <input value={amount} onChange={(event) => changeAmount(event.target.value)} inputMode="decimal" placeholder="100" className="mt-1 w-full rounded-lg border border-white/10 bg-[#06130f] px-3 py-2.5 text-white outline-none focus:border-[#C7A566]" />
            </label>
            <button onClick={createDirectPayment} disabled={busy} className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-[#C7A566] px-5 text-sm font-semibold text-[#171208] disabled:opacity-50">
              {busy ? <Loader2 size={16} className="animate-spin" /> : null}
              {busy ? 'Preparing…' : 'Continue'}
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            {DEPOSIT_PRESETS.map((preset) => (
              <button key={preset} type="button" onClick={() => changeAmount(String(preset))} className="rounded-full border border-white/10 bg-white/[.03] px-3 py-1 text-xs text-[#D9E2DE] hover:border-[#C7A566]/50">{preset} USDT</button>
            ))}
          </div>
          {smallDeposit && <p className="inline-flex items-center gap-2 rounded-lg border border-amber-400/30 bg-amber-400/10 px-3 py-2 text-xs text-amber-100"><Info size={14} />Amounts below {DEPOSIT_RAIL_MINIMUMS.TRC20} USDT route via BEP20 or Polygon.</p>}
        </div>
      )}

      {!payment && lane === 'multi' && (
        <div className="mt-5 space-y-4">
          {!providers ? (
            <p className="rounded-xl border border-white/10 bg-white/[.03] p-4 text-sm text-[#9EB0A8]">Loading multi-coin options…</p>
          ) : !providers.nowpaymentsEnabled ? (
            <p className="rounded-xl border border-amber-400/30 bg-amber-400/10 p-4 text-sm text-amber-100">Multi-coin checkout is not configured on this deployment yet. Direct USDT deposits are available.</p>
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-sm">
                  <span className="text-[#9EB0A8]">Coin</span>
                  <select value={selectedCoin?.coin ?? ''} onChange={(event) => setMultiCoin(event.target.value)} className="mt-1 w-full rounded-lg border border-white/10 bg-[#06130f] px-3 py-2.5 text-white">
                    {multiCoins.map((coin) => <option key={coin.coin} value={coin.coin}>{coin.coin} · {coin.label}</option>)}
                  </select>
                </label>
                <label className="block text-sm">
                  <span className="text-[#9EB0A8]">Network</span>
                  <select value={multiNetwork} onChange={(event) => setMultiNetwork(event.target.value)} className="mt-1 w-full rounded-lg border border-white/10 bg-[#06130f] px-3 py-2.5 text-white">
                    {(selectedCoin?.networks ?? []).map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
                  </select>
                </label>
              </div>
              <div className="flex flex-wrap gap-2">
                {multiCoins.slice(0, 8).map((coin) => (
                  <button key={coin.coin} type="button" onClick={() => setMultiCoin(coin.coin)} className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] ${selectedCoin?.coin === coin.coin ? 'border-[#C7A566] bg-[#C7A566]/15 text-white' : 'border-white/10 bg-white/[.03] text-[#A8C7B8]'}`}>
                    <CoinBadgeIcon coin={coin.coin} size={14} />{coin.coin}
                  </button>
                ))}
              </div>
              <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
                <label className="block text-sm">
                  <span className="text-[#9EB0A8]">USDT value</span>
                  <input value={multiAmount} onChange={(event) => { setMultiAmount(event.target.value); resetPayment() }} inputMode="decimal" placeholder="100" className="mt-1 w-full rounded-lg border border-white/10 bg-[#06130f] px-3 py-2.5 text-white outline-none focus:border-[#C7A566]" />
                </label>
                <button onClick={createMultiPayment} disabled={busy} className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-[#C7A566] px-5 text-sm font-semibold text-[#171208] disabled:opacity-50">
                  {busy ? <Loader2 size={16} className="animate-spin" /> : null}
                  {busy ? 'Preparing…' : 'Continue'}
                </button>
              </div>
              <p className="text-xs leading-5 text-[#9EB0A8]">The multi-coin checkout converts the coin you send into USDT and credits your Madallion wallet after confirmation.</p>
            </>
          )}
        </div>
      )}

      {error && <p role="alert" className="mt-4 rounded-lg border border-red-400/20 bg-red-400/5 p-3 text-sm text-red-200">{error}</p>}

      {payment && (
        <div className="wallet-panel-enter mt-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[10px] font-semibold uppercase tracking-[.14em] text-[#9EB0A8]">Step 2 · Send and verify</p>
            <button type="button" onClick={resetPayment} className="text-xs font-medium text-[#C7A566] hover:text-[#E7D3A1]">Change amount</button>
          </div>
          <div className="grid gap-5 rounded-xl border border-white/10 bg-black/20 p-4 sm:grid-cols-[240px_1fr]">
            <div className="space-y-2">
              <div className="rounded-lg border-2 border-rose-400/70 bg-rose-500/15 p-3 text-center text-xs font-bold leading-5 text-rose-100">
                <p>Send only {payment.pay_currency ?? payment.currency} on {networkShort}.</p>
                <p className="text-rose-200/90">Any other asset or network may be lost permanently.</p>
              </div>
              <div className="wallet-qr-scan flex items-center justify-center rounded-lg bg-white p-2">
                {qr ? <img referrerPolicy="no-referrer" src={qr} alt="Deposit address QR code" width={224} height={224} /> : null}
              </div>
            </div>
            <div className="min-w-0">
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <span className={`rounded-full border px-2 py-0.5 text-xs font-medium ${statusClass(status)}`}>{status === 'pending_review' ? 'Pending review' : status || 'pending'}</span>
                <span className="text-xs text-[#9EB0A8]">{networkShort}</span>
                {payment.provider === 'nowpayments' ? <span className="text-xs text-[#9EB0A8]">Auto-convert</span> : null}
                {status !== 'paid' ? (
                  <button type="button" onClick={() => void refreshStatus()} className="rounded-full border border-white/10 px-2 py-0.5 text-[10px] font-medium text-[#D9E2DE] hover:border-[#C7A566]/50">Refresh status</button>
                ) : null}
              </div>
              {payment.minimum ? <p className="mb-3 text-xs text-[#9EB0A8]">Minimum: {payment.minimum} {payment.provider === 'nowpayments' ? payment.pay_currency ?? payment.currency : payment.currency}.</p> : null}
              {status !== 'paid' && remainingMs != null && (
                <div className={`mb-3 flex flex-wrap items-center gap-2 text-xs ${quoteExpired ? 'text-rose-300' : 'text-[#9EB0A8]'}`}>
                  <span className={`rounded-full border px-2 py-0.5 font-semibold ${quoteExpired ? 'border-rose-400/40 bg-rose-400/10' : 'border-white/10 bg-white/5'}`}>
                    {quoteExpired ? 'Quote expired' : `Quote expires in ${formatCountdown(remainingMs)}`}
                  </span>
                  {quoteExpired && <button type="button" onClick={payment.provider === 'nowpayments' ? createMultiPayment : createDirectPayment} disabled={busy} className="rounded-lg border border-white/10 px-3 py-1.5 text-xs font-medium text-slate-200 disabled:opacity-50">Generate fresh address</button>}
                </div>
              )}
              <p className="text-xs text-[#9EB0A8]">{status === 'paid' ? 'Payment confirmed.' : `Estimated confirmation: ${confirmations >= 20 ? '~2–5 min' : '~1–3 min'} · ${confirmations} confirmations`}</p>
              <p className="mt-3 text-xs uppercase tracking-wide text-[#72857C]">Exact amount</p>
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <p className="text-xl font-semibold text-white">{amountLabel}</p>
                <button type="button" onClick={() => void copyToClipboard(copyAmountValue, setCopiedAmount)} disabled={!copyAmountValue} className={`inline-flex items-center gap-1 rounded-lg border border-white/10 px-3 py-1.5 text-xs font-medium text-slate-200 disabled:opacity-50 ${copiedAmount ? 'wallet-copy-pop' : ''}`}>
                  {copiedAmount ? <Check size={13} /> : <Copy size={13} />}{copiedAmount ? 'Copied' : 'Copy amount'}
                </button>
              </div>
              {payment.payin_extra_id ? <p className="mb-3 text-xs text-amber-200">Memo / destination tag: <code className="font-mono">{payment.payin_extra_id}</code></p> : null}

              {payment.provider === 'nowpayments' && payment.amount != null ? <p className="mb-3 text-xs text-[#9EB0A8]">Settles to {payment.amount} USDT in your Madallion wallet.</p> : null}
              <p className="text-xs uppercase tracking-wide text-[#72857C]">Deposit address</p>
              <div className="mt-1 flex items-center gap-2">
                <code className="min-w-0 flex-1 truncate rounded-lg border border-white/10 bg-[#06130f] px-3 py-2 font-mono text-sm">{payment.address_in}</code>
                <button type="button" onClick={() => void copyToClipboard(payment.address_in, setCopied)} className={`inline-flex items-center gap-1 rounded-lg border border-white/10 px-3 py-2 text-sm ${copied ? 'wallet-copy-pop' : ''}`}>
                  {copied ? <Check size={14} /> : <Copy size={14} />}{copied ? 'Copied' : 'Copy'}
                </button>
              </div>
              <p className="mt-3 text-xs text-[#72857C]">Order {payment.order_id}</p>
            </div>
          </div>

          {payment.provider === 'static' && <p className="rounded-xl border border-amber-400/20 bg-amber-400/5 p-3 text-sm text-amber-100">{payment.instructions || `This is a fixed deposit address. After sending ${payment.currency}, submit the transaction hash below. Static claims are reviewed by an administrator before credit.`}</p>}

          <div className="rounded-xl border border-white/10 bg-black/20 p-4">
            <p className="inline-flex items-center gap-2 text-sm font-medium text-slate-200"><ShieldCheck size={15} className="text-[#C7A566]" /> Already sent?</p>
            {payment.provider === 'nowpayments' ? (
              <>
                <p className="mt-1 text-xs text-[#9EB0A8]">The multi-coin checkout confirms and credits the wallet automatically. You can also check the server now.</p>
                <button onClick={() => void verifyPayment()} disabled={verifying} className="mt-3 rounded-lg bg-[#C7A566] px-4 py-2 text-sm font-semibold text-[#171208] disabled:opacity-50">{verifying ? 'Checking…' : 'Check status'}</button>
              </>
            ) : (
              <>
                <p className="mt-1 text-xs text-[#9EB0A8]">{payment.provider === 'static' ? 'Submit the transaction hash for admin review. We verify it on-chain before crediting your wallet.' : 'Paste the transaction hash to verify the payment and credit your wallet.'}</p>
                <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                  <input value={txHash} onChange={(event) => setTxHash(event.target.value)} placeholder="Transaction hash" className="min-w-0 flex-1 rounded-lg border border-white/10 bg-[#06130f] px-3 py-2 font-mono text-sm text-white" />
                  <button onClick={verifyPayment} disabled={verifying || !txHash.trim()} className="rounded-lg bg-[#C7A566] px-4 py-2 font-semibold text-[#171208] disabled:opacity-50">{verifying ? 'Verifying…' : 'Verify payment'}</button>
                </div>
              </>
            )}
            {verifyMessage && <p className="wallet-success-in mt-3 rounded-lg border border-white/10 bg-white/5 p-3 text-sm text-slate-200">{verifyMessage}</p>}
            {explorerUrl && explorerNetwork ? (
              <a href={explorerUrl} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-[#C7A566] underline-offset-4 transition hover:text-[#E7D3A1] hover:underline">
                View transaction on {EXPLORER_LABELS[explorerNetwork]}
                <ExternalLink size={12} aria-hidden="true" />
              </a>
            ) : null}
            {status === 'paid' && paidAction ? <div className="mt-3">{paidAction}</div> : null}
          </div>
        </div>
      )}
    </div>
  )
}

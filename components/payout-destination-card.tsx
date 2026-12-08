'use client'

import { useEffect, useState } from 'react'
import useSWR from 'swr'
import { CheckCircle2, ChevronRight, LockKeyhole, PencilLine } from 'lucide-react'
import { savePayoutDestination } from '@/lib/investment-api'
import { memberSafeError } from '@/lib/member-routes'
import {
  loadPayoutDestination,
  normalizePayoutDestination,
  PAYOUT_DESTINATION_SWR_KEY,
  type PayoutDestination,
} from '@/lib/payout-destination'
import {
  isNetworkAllowed,
  maskCryptoAddress,
  NETWORK_LABELS,
  networksForAsset,
  STABLECOINS,
  validateCryptoAddress,
  type CryptoNetwork,
  type Stablecoin,
} from '@/lib/stablecoins'

export function PayoutDestinationCard({
  onReady,
  onDestination,
}: {
  onReady: (ready: boolean) => void
  onDestination?: (destination: PayoutDestination | null) => void
}) {
  const { data, error, isLoading, mutate } = useSWR(PAYOUT_DESTINATION_SWR_KEY, loadPayoutDestination, {
    revalidateOnFocus: false,
  })
  const [editing, setEditing] = useState(false)
  const [asset, setAsset] = useState<Stablecoin>('USDT')
  const [network, setNetwork] = useState<CryptoNetwork | ''>('')
  const [address, setAddress] = useState('')
  const [memo, setMemo] = useState('')
  const [saveError, setSaveError] = useState('')
  const [saving, setSaving] = useState(false)
  const [savedMessage, setSavedMessage] = useState('')
  const destination = data ?? null

  useEffect(() => {
    onReady(Boolean(destination))
    onDestination?.(destination)
  }, [destination, onDestination, onReady])

  function startEditing() {
    if (!destination) return
    setAsset(destination.asset)
    setNetwork(destination.network)
    setAddress('')
    setMemo(destination.memo ?? '')
    setSaveError('')
    setSavedMessage('')
    setEditing(true)
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaveError('')
    setSavedMessage('')
    if (!network) {
      setSaveError('Choose the network for this wallet.')
      return
    }
    if (!isNetworkAllowed(asset, network)) {
      setSaveError(`${asset} is not supported on ${NETWORK_LABELS[network]}. Choose another network.`)
      return
    }
    const addressError = validateCryptoAddress(network, address)
    if (addressError) {
      setSaveError(addressError)
      return
    }
    setSaving(true)
    try {
      const response = await savePayoutDestination({
        asset,
        network,
        address: address.trim(),
        memo: memo.trim() || undefined,
      })
      const result =
        normalizePayoutDestination(response) ?? {
          asset,
          network,
          address_masked: maskCryptoAddress(address.trim()),
          address_last4: address.trim().slice(-4),
          memo: memo.trim() || null,
        }
      setAddress('')
      setEditing(false)
      setSavedMessage(`${asset} on ${NETWORK_LABELS[network]} saved securely.`)
      await mutate(result, { revalidate: false })
    } catch (cause) {
      setSaveError(memberSafeError(cause, 'Unable to save your crypto payout destination. Please try again.'))
    } finally {
      setSaving(false)
    }
  }

  const networkOptions = networksForAsset(asset)
  const addressError = network && address ? validateCryptoAddress(network, address) : null

  return (
    <section className="mt-4 rounded-3xl border border-[#dfe8e2] soft-3d p-4" aria-labelledby="payout-destination-title">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#65a85c]">Destination</p>
          <h2 id="payout-destination-title" className="mt-1 text-sm font-semibold text-[#173b30]">Crypto payout wallet</h2>
        </div>
        {!editing && destination && (
          <button type="button" onClick={startEditing} className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-[#286548] hover:bg-[#f1f7f1]">
            <PencilLine size={14} aria-hidden="true" /> Edit
          </button>
        )}
      </div>

      {isLoading ? (
        <p className="mt-3 text-sm text-[#60716b]" role="status">Checking saved payout destination…</p>
      ) : error ? (
        <p className="mt-3 rounded-xl bg-rose-50 p-3 text-sm text-rose-800" role="alert">{memberSafeError(error, 'Unable to load payout destination. Please try again.')}</p>
      ) : destination && !editing ? (
        <div className="mt-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3">
          <div className="flex items-start gap-2">
            <CheckCircle2 size={17} className="mt-0.5 text-emerald-700" aria-hidden="true" />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-emerald-950">
                {destination.asset} on {NETWORK_LABELS[destination.network]}
              </p>
              {destination.address_masked && <p className="mt-0.5 break-all text-xs text-emerald-900/80">{destination.address_masked}</p>}
              {destination.memo && <p className="mt-0.5 text-xs text-emerald-900/80">Memo: {destination.memo}</p>}
            </div>
          </div>
        </div>
      ) : (
        <form className="mt-3 flex flex-col gap-3" onSubmit={submit}>
          <p className="text-xs leading-5 text-[#60716b]">
            Save the crypto wallet that should receive withdrawals. The full address is never shown after saving.
          </p>
          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1 text-xs font-medium text-[#40544d]" htmlFor="payout-asset">
              Asset
              <select
                id="payout-asset"
                value={asset}
                onChange={(event) => {
                  const next = event.target.value as Stablecoin
                  setAsset(next)
                  if (network && !isNetworkAllowed(next, network)) setNetwork('')
                }}
                className="rounded-xl border border-[#dfe8e2] px-3 py-2.5 text-sm text-[#172d25] outline-none focus:border-[#65a85c] focus:ring-2 focus:ring-[#65a85c]/20"
              >
                {STABLECOINS.map((option) => <option key={option} value={option}>{option}</option>)}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs font-medium text-[#40544d]" htmlFor="payout-network">
              Network
              <select
                id="payout-network"
                required
                value={network}
                onChange={(event) => setNetwork(event.target.value as CryptoNetwork | '')}
                className="rounded-xl border border-[#dfe8e2] px-3 py-2.5 text-sm text-[#172d25] outline-none focus:border-[#65a85c] focus:ring-2 focus:ring-[#65a85c]/20"
              >
                <option value="">Select network</option>
                {networkOptions.map((option) => <option key={option} value={option}>{NETWORK_LABELS[option]}</option>)}
              </select>
            </label>
          </div>
          <label className="flex flex-col gap-1 text-xs font-medium text-[#40544d]" htmlFor="payout-address">
            Wallet address
            <input
              id="payout-address"
              required
              autoComplete="off"
              spellCheck={false}
              value={address}
              onChange={(event) => setAddress(event.target.value.trim())}
              placeholder={network === 'TRC20' ? 'T…' : network === 'SOLANA' ? 'Base58 address' : '0x…'}
              className="rounded-xl border border-[#dfe8e2] px-3 py-2.5 font-mono text-sm text-[#172d25] outline-none focus:border-[#65a85c] focus:ring-2 focus:ring-[#65a85c]/20"
              aria-describedby="payout-security-note"
            />
          </label>
          {addressError && <p className="text-xs text-rose-700" role="alert">{addressError}</p>}
          <label className="flex flex-col gap-1 text-xs font-medium text-[#40544d]" htmlFor="payout-memo">
            Memo / tag <span className="font-normal text-[#829088]">(only if your wallet or exchange requires it)</span>
            <input
              id="payout-memo"
              autoComplete="off"
              value={memo}
              onChange={(event) => setMemo(event.target.value)}
              className="rounded-xl border border-[#dfe8e2] px-3 py-2.5 text-sm text-[#172d25] outline-none focus:border-[#65a85c] focus:ring-2 focus:ring-[#65a85c]/20"
            />
          </label>
          <p id="payout-security-note" className="flex items-start gap-1.5 text-[11px] leading-4 text-[#60716b]">
            <LockKeyhole size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
            Double-check the asset and network. Sending USDT or USDC on the wrong network can lose funds.
          </p>
          {saveError && <p className="rounded-xl bg-rose-50 p-3 text-xs text-rose-800" role="alert">{saveError}</p>}
          <button type="submit" disabled={saving} className="inline-flex items-center justify-center gap-1 rounded-xl bg-[#1c674a] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[#15563d] disabled:opacity-60">
            {saving ? 'Saving…' : destination ? 'Update payout wallet' : 'Save payout wallet'}
            {!saving && <ChevronRight size={15} aria-hidden="true" />}
          </button>
        </form>
      )}
      {savedMessage && <p className="mt-3 text-xs font-medium text-emerald-800" role="status">{savedMessage}</p>}
    </section>
  )
}

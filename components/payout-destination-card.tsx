'use client'

import { useEffect, useState } from 'react'
import useSWR from 'swr'
import { BookUser, CheckCircle2, ChevronRight, Clock3, LockKeyhole, PencilLine, ShieldCheck, Trash2 } from 'lucide-react'
import { allowlistPayoutDestination, savePayoutDestination } from '@/lib/investment-api'
import {
  addressBookGuard,
  addressCooldownRemaining,
  allowlistAddressBookEntry,
  formatCooldown,
  loadAddressBook,
  removeAddressBookEntry,
  upsertAddressBookEntry,
  type AddressBookEntry,
  type AddressGuard,
} from '@/lib/address-book'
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
  NETWORK_SELECT_LABELS,
  networksForAsset,
  STABLECOINS,
  validateCryptoAddress,
  type CryptoNetwork,
  type Stablecoin,
} from '@/lib/stablecoins'

export function PayoutDestinationCard({
  onReady,
  onDestination,
  onGuard,
}: {
  onReady: (ready: boolean) => void
  onDestination?: (destination: PayoutDestination | null) => void
  onGuard?: (guard: AddressGuard | null) => void
}) {
  const { data, error, isLoading, mutate } = useSWR(PAYOUT_DESTINATION_SWR_KEY, loadPayoutDestination, {
    revalidateOnFocus: false,
  })
  const [editing, setEditing] = useState(false)
  const [asset, setAsset] = useState<Stablecoin>('USDT')
  const [network, setNetwork] = useState<CryptoNetwork | ''>('BEP20')
  const [address, setAddress] = useState('')
  const [memo, setMemo] = useState('')
  const [saveError, setSaveError] = useState('')
  const [saving, setSaving] = useState(false)
  const [savedMessage, setSavedMessage] = useState('')
  const [addressBook, setAddressBook] = useState<AddressBookEntry[]>([])
  const [bookMessage, setBookMessage] = useState('')
  const destination = data ?? null
  const destinationGuard = destination ? addressBookGuard(destination) : null

  useEffect(() => {
    setAddressBook(loadAddressBook())
    const refresh = () => setAddressBook(loadAddressBook())
    window.addEventListener('madallion-address-book-changed', refresh)
    return () => window.removeEventListener('madallion-address-book-changed', refresh)
  }, [])

  useEffect(() => {
    onReady(Boolean(destination))
    onDestination?.(destination)
    onGuard?.(destinationGuard)
  }, [destination, destinationGuard?.allowed, destinationGuard?.message, onDestination, onGuard, onReady])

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
      upsertAddressBookEntry({ asset, network, address: address.trim() })
      setAddressBook(loadAddressBook())
      setSavedMessage(`${asset} on ${NETWORK_LABELS[network]} saved securely. New addresses have a 24-hour withdrawal cooldown.`)
      await mutate(result, { revalidate: false })
    } catch (cause) {
      setSaveError(memberSafeError(cause, 'Unable to save your crypto payout destination. Please try again.'))
    } finally {
      setSaving(false)
    }
  }

  function useBookEntry(entry: AddressBookEntry) {
    setAsset(entry.asset)
    setNetwork(entry.network)
    setAddress(entry.address)
    setMemo('')
    setSaveError('')
    setSavedMessage('')
    setBookMessage('')
    setEditing(true)
  }

  async function allowlistEntry(entry: AddressBookEntry) {
    setBookMessage('')
    setSaveError('')
    try {
      const response = await allowlistPayoutDestination()
      allowlistAddressBookEntry(entry.id)
      setAddressBook(loadAddressBook())
      const result = normalizePayoutDestination(response)
      if (result) await mutate(result, { revalidate: false })
      else await mutate()
      setBookMessage(`${entry.address_masked} allowlisted for withdrawals.`)
    } catch (cause) {
      setBookMessage(memberSafeError(cause, 'Unable to allowlist this address. Try again after the cooldown.'))
    }
  }

  async function allowlistCurrentDestination() {
    if (!destination) return
    setSaving(true)
    setSaveError('')
    setSavedMessage('')
    try {
      const response = await allowlistPayoutDestination()
      const result = normalizePayoutDestination(response) ?? destination
      await mutate(result, { revalidate: false })
      setSavedMessage('Payout address allowlisted. Withdrawals can use this address.')
    } catch (cause) {
      setSaveError(memberSafeError(cause, 'Unable to allowlist this address. Try again after the cooldown.'))
    } finally {
      setSaving(false)
    }
  }

  function removeEntry(entry: AddressBookEntry) {
    removeAddressBookEntry(entry.id)
    setAddressBook(loadAddressBook())
    setBookMessage(`${entry.address_masked} removed from this device.`)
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
          {destinationGuard && (
            <p className={`mt-2 flex items-start gap-1.5 text-[11px] leading-4 ${destinationGuard.allowed ? 'text-emerald-800' : 'text-amber-800'}`}>
              {destinationGuard.allowed ? <ShieldCheck size={13} className="mt-0.5 shrink-0" aria-hidden="true" /> : <Clock3 size={13} className="mt-0.5 shrink-0" aria-hidden="true" />}
              {destinationGuard.allowed ? 'This address is allowlisted for withdrawals.' : destinationGuard.message}
            </p>
          )}
          {destinationGuard?.needsAllowlist && (
            <button
              type="button"
              disabled={saving}
              onClick={() => void allowlistCurrentDestination()}
              className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-[#0b4537] px-3 py-2 text-[11px] font-semibold text-white disabled:opacity-60"
            >
              <ShieldCheck size={12} aria-hidden="true" /> {saving ? 'Allowlisting…' : 'Allowlist this address'}
            </button>
          )}
        </div>
      ) : (
        <form className="mt-3 flex flex-col gap-3" onSubmit={submit}>
          <p className="text-xs leading-5 text-[#60716b]">
            Save the crypto wallet that should receive withdrawals. The full address is never shown after saving. Amounts under 50 USDT default to BEP20; Tron is available from 25 USDT.
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="flex min-w-0 flex-col gap-1 text-xs font-medium text-[#40544d]" htmlFor="payout-asset">
              Asset
              <select
                id="payout-asset"
                value={asset}
                onChange={(event) => {
                  const next = event.target.value as Stablecoin
                  setAsset(next)
                  if (network && !isNetworkAllowed(next, network)) setNetwork('')
                }}
                className="w-full min-w-0 rounded-xl border border-[#dfe8e2] px-3 py-2.5 text-sm text-[#172d25] outline-none focus:border-[#65a85c] focus:ring-2 focus:ring-[#65a85c]/20"
              >
                {STABLECOINS.map((option) => <option key={option} value={option}>{option}</option>)}
              </select>
            </label>
            <label className="flex min-w-0 flex-col gap-1 text-xs font-medium text-[#40544d]" htmlFor="payout-network">
              Network
              <select
                id="payout-network"
                required
                value={network}
                onChange={(event) => setNetwork(event.target.value as CryptoNetwork | '')}
                className="w-full min-w-0 rounded-xl border border-[#dfe8e2] px-3 py-2.5 text-sm text-[#172d25] outline-none focus:border-[#65a85c] focus:ring-2 focus:ring-[#65a85c]/20"
              >
                <option value="">Select network</option>
                {networkOptions.map((option) => <option key={option} value={option}>{NETWORK_SELECT_LABELS[option]}</option>)}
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

      <div className="mt-4 border-t border-[#e3ece6] pt-4">
        <div className="flex items-center justify-between gap-2">
          <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[.14em] text-[#60716b]">
            <BookUser size={13} aria-hidden="true" /> Address book
          </p>
          <span className="text-[10px] text-[#829088]">{addressBook.length} saved on this device</span>
        </div>
        {addressBook.length ? (
          <div className="mt-2 space-y-2">
            {addressBook.map((entry) => {
              const cooldown = addressCooldownRemaining(entry)
              const allowlisted = Boolean(entry.allowlisted_at)
              return (
                <div key={entry.id} className="rounded-xl border border-[#e3ece6] bg-[#f7faf8] p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="break-all font-mono text-[11px] font-semibold text-[#0b4537]">{entry.address_masked}</p>
                      <p className="mt-0.5 text-[10px] text-[#60716b]">{entry.asset} on {NETWORK_LABELS[entry.network]}</p>
                    </div>
                    <span className={`shrink-0 rounded-full px-2 py-0.5 text-[9px] font-bold uppercase tracking-[.1em] ${
                      cooldown > 0 ? 'bg-amber-100 text-amber-800' : allowlisted ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-700'
                    }`}>
                      {cooldown > 0 ? `Cooling ${formatCooldown(cooldown)}` : allowlisted ? 'Allowlisted' : 'Needs allowlist'}
                    </span>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <button type="button" onClick={() => useBookEntry(entry)} className="rounded-lg border border-[#dfe8e2] bg-white px-2.5 py-1 text-[10px] font-semibold text-[#0b4537]">
                      Use
                    </button>
                    {cooldown === 0 && !allowlisted && (
                      <button type="button" onClick={() => void allowlistEntry(entry)} className="inline-flex items-center gap-1 rounded-lg bg-[#0b4537] px-2.5 py-1 text-[10px] font-semibold text-white">
                        <ShieldCheck size={11} aria-hidden="true" /> Allowlist
                      </button>
                    )}
                    <button type="button" onClick={() => removeEntry(entry)} aria-label={`Remove ${entry.address_masked}`} className="ml-auto rounded-lg p-1 text-[#829088] hover:bg-rose-50 hover:text-rose-700">
                      <Trash2 size={13} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        ) : (
          <p className="mt-2 text-[11px] leading-4 text-[#829088]">
            Saved payout addresses appear here. New addresses cool down for 24 hours, then need allowlisting before a withdrawal can be sent.
          </p>
        )}
        {bookMessage && <p className="mt-2 text-[11px] font-medium text-[#2f7a4a]" role="status">{bookMessage}</p>}
      </div>
    </section>
  )
}

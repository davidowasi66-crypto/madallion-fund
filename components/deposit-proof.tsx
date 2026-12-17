'use client'

import { useEffect, useMemo, useState } from 'react'
import { Link2 } from 'lucide-react'
import { depositProofError, depositTxHashError, normalizeReceiptUrl, submitDepositProof } from '@/lib/deposit-proof-api'
import { memberSafeError } from '@/lib/member-routes'
import {
  explorerTxUrl,
  isNetworkAllowed,
  NETWORK_LABELS,
  networksForAsset,
  STABLECOINS,
  type CryptoNetwork,
  type Stablecoin,
} from '@/lib/stablecoins'

export function DepositProof({
  amount,
  amountMinor,
  reference: referenceProp = '',
  defaultAsset = 'USDT',
  defaultNetwork = '',
  expiresAt = '',
}: {
  amount: number
  amountMinor?: number
  reference?: string
  defaultAsset?: Stablecoin
  defaultNetwork?: CryptoNetwork | ''
  expiresAt?: string
}) {
  const [asset, setAsset] = useState<Stablecoin>(defaultAsset)
  const [network, setNetwork] = useState<CryptoNetwork | ''>(defaultNetwork)
  const [txHash, setTxHash] = useState('')
  const [reference, setReference] = useState(referenceProp)
  const [senderAddress, setSenderAddress] = useState('')
  const [proofUrl, setProofUrl] = useState('')
  const [narration, setNarration] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    if (referenceProp) setReference(referenceProp)
  }, [referenceProp])

  useEffect(() => {
    setAsset(defaultAsset)
    if (defaultNetwork && isNetworkAllowed(defaultAsset, defaultNetwork)) setNetwork(defaultNetwork)
  }, [defaultAsset, defaultNetwork])

  const expiryLabel = useMemo(() => {
    if (!expiresAt) return ''
    const date = new Date(expiresAt)
    return Number.isNaN(date.getTime()) ? '' : date.toLocaleString()
  }, [expiresAt])

  const hashError = txHash ? depositTxHashError(txHash) : ''
  const urlError = depositProofError(proofUrl)
  const networkError = !network
    ? 'Choose the network used for the transfer.'
    : !isNetworkAllowed(asset, network)
      ? `${asset} is not supported on ${NETWORK_LABELS[network]}.`
      : ''
  const resolvedProofUrl = useMemo(
    () => (proofUrl.trim() ? normalizeReceiptUrl(proofUrl) : network ? explorerTxUrl(network, txHash) : ''),
    [network, proofUrl, txHash],
  )

  async function submit() {
    setError('')
    setMessage('')
    if (!network) {
      setError('Choose the network used for the transfer.')
      return
    }
    if (networkError) {
      setError(networkError)
      return
    }
    if (!txHash.trim()) {
      setError('Enter the on-chain transaction hash from your wallet or explorer.')
      return
    }
    const hashValidation = depositTxHashError(txHash)
    if (hashValidation) {
      setError(hashValidation)
      return
    }
    const urlValidation = depositProofError(proofUrl)
    if (urlValidation) {
      setError(urlValidation)
      return
    }
    if (!resolvedProofUrl) {
      setError('Enter a valid explorer link or transaction hash.')
      return
    }
    setBusy(true)
    try {
      const result = await submitDepositProof({
        proof_url: resolvedProofUrl,
        tx_hash: txHash.trim(),
        network,
        asset,
        reference: reference.trim() || undefined,
        amount: amountMinor ?? (Number.isFinite(amount) && amount > 0 ? Math.round(amount * 100) : undefined),
        sender_address: senderAddress.trim() || undefined,
        narration: narration.trim() || undefined,
      })
      if (!result) {
        setError('Unable to submit this deposit proof right now.')
        return
      }
      if (result.success === false) {
        setError(result.message ?? 'The deposit proof was not accepted. Check the transaction hash and try again.')
        return
      }
      setMessage(
        result.message ??
          (result.reference
            ? `Deposit proof received (${result.reference}). Operations will verify the on-chain transfer.`
            : 'Deposit proof received. Operations will verify the on-chain transfer.'),
      )
      setTxHash('')
      setReference('')
      setSenderAddress('')
      setProofUrl('')
      setNarration('')
    } catch (cause) {
      setError(memberSafeError(cause, 'Unable to send your deposit proof.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="mt-4 rounded-3xl border border-[#dfe8e2] soft-3d p-4" aria-labelledby="deposit-proof-title">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#65a85c]">Already transferred?</p>
          <h2 id="deposit-proof-title" className="mt-1 text-sm font-semibold text-[#0b4537]">Submit the on-chain transaction</h2>
        </div>
        <Link2 size={18} className="shrink-0 text-[#65a85c]" aria-hidden="true" />
      </div>
      <p className="mt-2 text-xs leading-5 text-[#60716b]">
        Paste the transaction hash from your wallet or exchange. Operations will match it to your USDT or USDC deposit.
        Only public chain data is sent — never seed phrases, private keys, or exchange passwords.
      </p>
      {(reference || expiryLabel) && (
        <p className="mt-2 rounded-xl border border-[#d7e8c9] bg-[#f4f8f3] p-2.5 text-[11px] leading-5 text-[#40544d]">
          {reference && <span className="block">Deposit reference: <strong className="font-mono text-[#0b4537]">{reference}</strong></span>}
          {expiryLabel && <span className="block">Send before: <strong className="text-[#0b4537]">{expiryLabel}</strong></span>}
        </p>
      )}

      <div className="mt-3 space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-xs font-semibold text-[#60716b]">
            Asset
            <select
              value={asset}
              onChange={(event) => {
                const next = event.target.value as Stablecoin
                setAsset(next)
                if (network && !isNetworkAllowed(next, network)) setNetwork('')
              }}
              className="mt-1 w-full rounded-xl border border-[#dfe8e2] px-3 py-2.5 text-sm font-normal text-[#101d1a]"
            >
              {STABLECOINS.map((option) => <option key={option} value={option}>{option}</option>)}
            </select>
          </label>
          <label className="block text-xs font-semibold text-[#60716b]">
            Network
            <select
              value={network}
              onChange={(event) => setNetwork(event.target.value as CryptoNetwork | '')}
              className="mt-1 w-full rounded-xl border border-[#dfe8e2] px-3 py-2.5 text-sm font-normal text-[#101d1a]"
            >
              <option value="">Select network</option>
              {networksForAsset(asset).map((option) => <option key={option} value={option}>{NETWORK_LABELS[option]}</option>)}
            </select>
          </label>
        </div>
        {network && networkError && <p className="text-xs text-red-700">{networkError}</p>}

        <label className="block text-xs font-semibold text-[#60716b]">
          Transaction hash
          <input
            value={txHash}
            onChange={(event) => setTxHash(event.target.value.trim())}
            placeholder="0x… or chain transaction signature"
            autoComplete="off"
            spellCheck={false}
            className="mt-1 w-full rounded-xl border border-[#dfe8e2] px-3 py-2.5 font-mono text-sm font-normal text-[#101d1a]"
          />
        </label>
        {hashError && <p className="text-xs text-red-700">{hashError}</p>}

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-xs font-semibold text-[#60716b]">
            Deposit reference (optional)
            <input
              value={reference}
              onChange={(event) => setReference(event.target.value)}
              autoComplete="off"
              placeholder="Auto-filled from your deposit intent"
              className="mt-1 w-full rounded-xl border border-[#dfe8e2] px-3 py-2.5 font-mono text-sm font-normal text-[#101d1a]"
            />
          </label>
          <label className="block text-xs font-semibold text-[#60716b]">
            Sender wallet (optional)
            <input
              value={senderAddress}
              onChange={(event) => setSenderAddress(event.target.value.trim())}
              autoComplete="off"
              spellCheck={false}
              className="mt-1 w-full rounded-xl border border-[#dfe8e2] px-3 py-2.5 font-mono text-sm font-normal text-[#101d1a]"
            />
          </label>
        </div>

        <label className="block text-xs font-semibold text-[#60716b]">
          Explorer link (optional)
          <input
            type="url"
            value={proofUrl}
            onChange={(event) => setProofUrl(event.target.value)}
            placeholder={network ? explorerTxUrl(network, 'TRANSACTION_HASH') : 'Generated from the network and hash'}
            autoComplete="off"
            className="mt-1 w-full rounded-xl border border-[#dfe8e2] px-3 py-2.5 text-sm font-normal text-[#101d1a]"
          />
        </label>
        {urlError && <p className="text-xs text-red-700">{urlError}</p>}

        <label className="block text-xs font-semibold text-[#60716b]">
          Note for operations (optional)
          <textarea
            value={narration}
            onChange={(event) => setNarration(event.target.value)}
            rows={2}
            className="mt-1 w-full rounded-xl border border-[#dfe8e2] px-3 py-2.5 text-sm font-normal text-[#101d1a]"
          />
        </label>

        <button
          type="button"
          onClick={() => void submit()}
          disabled={busy}
          className="w-full rounded-xl bg-[#0b4537] py-3 text-sm font-semibold text-white disabled:opacity-50"
        >
          {busy ? 'Sending…' : 'Submit deposit proof'}
        </button>
      </div>

      {message && <p role="status" className="mt-3 text-xs text-[#2f7a4a]">{message}</p>}
      {error && <p role="alert" className="mt-3 text-xs text-red-700">{error}</p>}
    </section>
  )
}

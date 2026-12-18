'use client'

import { useEffect, useState } from 'react'
import useSWR from 'swr'
import { AlertTriangle, Check, Copy, Network, ShieldCheck } from 'lucide-react'
import { depositAddressKey, getDepositAddress } from '@/lib/deposit-address'
import { NETWORK_CONFIRMATIONS, NETWORK_LABELS, NETWORK_SEND_HINTS, type CryptoNetwork, type Stablecoin } from '@/lib/stablecoins'
import { AssetIcon } from '@/components/brand-mark'

export function DepositNetworkPanel({ asset, network }: { asset: Stablecoin; network: CryptoNetwork }) {
  const { data, error, isLoading } = useSWR(depositAddressKey(asset, network), () => getDepositAddress(asset, network), {
    revalidateOnFocus: false,
  })
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    setCopied(false)
  }, [data?.address])

  async function copyAddress() {
    if (!data?.address) return
    try {
      await navigator.clipboard.writeText(data.address)
      setCopied(true)
    } catch {
      setCopied(false)
    }
  }

  const confirmations = data?.confirmations ?? NETWORK_CONFIRMATIONS[network]

  return (
    <section className="mt-4 rounded-2xl border border-white/10 bg-[#071a18] p-4" aria-labelledby="deposit-network-title">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-[#b9f47f]">
            <Network size={12} aria-hidden="true" /> Deposit network
          </p>
          <h3 id="deposit-network-title" className="mt-1 flex items-center gap-2 text-sm font-semibold text-white">
            <AssetIcon symbol={network} size={18} />
            {asset} on {NETWORK_LABELS[network]}
          </h3>
        </div>
        <span className="rounded-full border border-[#b9f47f]/25 bg-[#b9f47f]/10 px-2.5 py-1 text-[9px] font-bold uppercase tracking-[.12em] text-[#d9ffb2]">
          {confirmations} confirmations
        </span>
      </div>

      <p className="mt-3 text-[11px] leading-5 text-[#a8c7b8]">{NETWORK_SEND_HINTS[network]}</p>

      {isLoading ? (
        <p className="mt-3 rounded-xl border border-white/10 bg-white/5 px-3 py-3 text-xs text-[#a8c7b8]" role="status">
          Loading the {NETWORK_LABELS[network]} deposit address…
        </p>
      ) : error ? (
        <p className="mt-3 rounded-xl border border-rose-300/25 bg-rose-500/10 px-3 py-3 text-xs text-rose-200" role="alert">
          Unable to load the deposit address. Do not send funds until it is available.
        </p>
      ) : data?.address ? (
        <div className="mt-3 rounded-xl border border-[#b9f47f]/20 bg-[#b9f47f]/5 p-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[10px] font-bold uppercase tracking-[.14em] text-[#8fbfa8]">Send only {asset} here</p>
            <button
              type="button"
              onClick={() => void copyAddress()}
              className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2 py-1 text-[10px] font-semibold text-[#dcebe4]"
            >
              {copied ? <Check size={12} aria-hidden="true" /> : <Copy size={12} aria-hidden="true" />}
              {copied ? 'Copied' : 'Copy'}
            </button>
          </div>
          <p className="mt-2 break-all font-mono text-xs leading-5 text-white">{data.address}</p>
          {data.memo && (
            <p className="mt-2 rounded-lg border border-white/10 bg-black/20 px-2.5 py-2 text-[10px] leading-4 text-[#dcebe4]">
              Memo / tag: <span className="font-mono text-white">{data.memo}</span>
            </p>
          )}
          {(data.min_amount || data.max_amount) && (
            <p className="mt-2 text-[10px] leading-4 text-[#a8c7b8]">
              {data.min_amount ? `Minimum ${data.min_amount / 100} ${asset}` : ''}
              {data.min_amount && data.max_amount ? ' · ' : ''}
              {data.max_amount ? `Maximum ${data.max_amount / 100} ${asset}` : ''}
            </p>
          )}
          {data.instructions && <p className="mt-2 text-[10px] leading-4 text-[#dcebe4]">{data.instructions}</p>}
          <p className="mt-2 flex items-start gap-1.5 text-[10px] leading-4 text-[#a8c7b8]">
            <ShieldCheck size={12} className="mt-0.5 shrink-0" aria-hidden="true" />
            Wait for {confirmations} confirmations before the balance is credited. Sending any other asset or using another network can lose funds.
          </p>
        </div>
      ) : (
        <div className="mt-3 rounded-xl border border-amber-300/30 bg-amber-400/10 p-3 text-amber-100" role="alert">
          <p className="flex items-center gap-1.5 text-xs font-semibold">
            <AlertTriangle size={13} aria-hidden="true" /> Deposit address not configured
          </p>
          <p className="mt-1 text-[11px] leading-5">
            Do not send funds to any address you have not received from Madallion. Contact support to enable {asset} on {NETWORK_LABELS[network]}.
          </p>
        </div>
      )}
    </section>
  )
}

'use client'

import { AlertTriangle, Check, Clock3, ExternalLink } from 'lucide-react'
import { transactionTracking } from '@/lib/transaction-tracking'

const STEPS = [
  { key: 'broadcast', label: 'Broadcast' },
  { key: 'confirming', label: 'Confirming' },
  { key: 'settled', label: 'Settled' },
] as const

export function OnChainStatus({ transaction, variant = 'light' }: { transaction: Record<string, any>; variant?: 'light' | 'dark' }) {
  const tracking = transactionTracking(transaction)
  if (tracking.kind === 'other') return null

  const dark = variant === 'dark'
  const activeIndex = tracking.stage === 'settled' ? 2 : tracking.stage === 'confirming' ? 1 : 0
  const accent =
    tracking.stage === 'failed'
      ? 'border-l-rose-500'
      : tracking.delayed
        ? 'border-l-amber-500'
        : tracking.stage === 'settled'
          ? 'border-l-emerald-500'
          : 'border-l-[#0b4537]'

  const badge =
    tracking.stage === 'settled'
      ? dark
        ? 'bg-emerald-400/15 text-emerald-200'
        : 'bg-emerald-200 text-emerald-950'
      : tracking.stage === 'failed'
        ? dark
          ? 'bg-rose-400/15 text-rose-200'
          : 'bg-rose-200 text-rose-950'
        : tracking.delayed
          ? dark
            ? 'bg-amber-400/15 text-amber-200'
            : 'bg-amber-200 text-amber-950'
          : dark
            ? 'bg-white/10 text-[#dcebe4]'
            : 'bg-white text-[#40544d]'

  return (
    <div
      className={`mt-3 rounded-2xl border border-l-4 p-3 ${accent} ${
        dark ? 'border-white/10 bg-white/5' : 'border-[#cfe3d5] bg-[#eef7eb]'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <p className={`flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[.14em] ${dark ? 'text-[#a8c7b8]' : 'text-[#071a18]'}`}>
          {tracking.delayed ? <AlertTriangle size={11} className={dark ? 'text-amber-300' : 'text-amber-600'} aria-hidden="true" /> : <Clock3 size={11} aria-hidden="true" />}
          On-chain status
        </p>
        <span className={`rounded-full px-2 py-0.5 text-[9px] font-bold uppercase tracking-[.12em] ${badge}`}>
          {tracking.statusLabel}
        </span>
      </div>

      <ol className="mt-3 grid grid-cols-3 gap-2">
        {STEPS.map((step, index) => {
          const done = index < activeIndex || tracking.stage === 'settled'
          const current = index === activeIndex && tracking.stage !== 'settled'
          return (
            <li key={step.key} className="flex min-w-0 flex-col items-center text-center">
              <span
                className={`flex size-6 items-center justify-center rounded-full border text-[9px] font-bold ${
                  done
                    ? 'border-emerald-600 bg-emerald-600 text-white'
                    : current
                      ? dark
                        ? 'border-[#b9f47f] bg-[#b9f47f] text-[#071a18]'
                        : 'border-[#0b4537] bg-white text-[#0b4537]'
                      : dark
                        ? 'border-white/15 bg-white/5 text-[#789589]'
                        : 'border-[#cbd8d0] bg-white text-[#9aaba3]'
                }`}
              >
                {done ? <Check size={11} aria-hidden="true" /> : index + 1}
              </span>
              <span
                className={`mt-1.5 text-[11px] font-bold uppercase tracking-[.06em] ${
                  done || current
                    ? dark
                      ? 'text-[#dcebe4]'
                      : 'text-[#071a18]'
                    : dark
                      ? 'text-[#789589]'
                      : 'text-[#40544d]'
                }`}
              >
                {step.label}
              </span>
            </li>
          )
        })}
      </ol>

      <div className={`mt-3 h-1 overflow-hidden rounded-full ${dark ? 'bg-white/10' : 'bg-[#d7e8c9]'}`} aria-hidden="true">
        <div
          className={`h-full rounded-full transition-all ${
            tracking.stage === 'failed' ? 'bg-rose-500' : tracking.delayed ? 'bg-amber-500' : 'bg-emerald-500'
          }`}
          style={{ width: `${tracking.stage === 'settled' ? 100 : tracking.stage === 'confirming' ? 66 : 33}%` }}
        />
      </div>

      <p className={`mt-2 text-[11px] leading-5 ${dark ? 'text-[#a8c7b8]' : 'text-[#40544d]'}`}>
        {tracking.stage === 'settled'
          ? 'Confirmed on-chain and recorded in your ledger.'
          : tracking.stage === 'failed'
            ? 'This transfer failed. Contact support with your reference.'
            : tracking.delayed
              ? 'Taking longer than usual. Network congestion can delay confirmations; your funds are not lost.'
              : tracking.txHash
                ? `Waiting for confirmations${tracking.confirmations ? ` (${tracking.confirmations} required)` : ''}.`
                : 'Transaction hash appears after broadcast.'}
      </p>

      {tracking.explorerUrl && (
        <a
          href={tracking.explorerUrl}
          target="_blank"
          rel="noreferrer"
          className={`mt-2 inline-flex items-center gap-1 text-[10px] font-semibold underline underline-offset-2 ${dark ? 'text-[#b9f47f]' : 'text-[#1c674a]'}`}
        >
          View transaction <ExternalLink size={10} aria-hidden="true" />
        </a>
      )}
    </div>
  )
}

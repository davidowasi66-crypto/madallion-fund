'use client'

import { AlertTriangle, Check, Clock3, ExternalLink } from 'lucide-react'
import { transactionTracking } from '@/lib/transaction-tracking'

const STEPS = [
  { key: 'broadcast', label: 'Broadcast' },
  { key: 'confirming', label: 'Confirming' },
  { key: 'settled', label: 'Settled' },
] as const

export function OnChainStatus({ transaction }: { transaction: Record<string, any> }) {
  const tracking = transactionTracking(transaction)
  if (tracking.kind === 'other') return null

  const activeIndex = tracking.stage === 'settled' ? 2 : tracking.stage === 'confirming' ? 1 : 0

  return (
    <div className="mt-2 rounded-xl border border-[#e3ece6] bg-[#f7faf8] px-3 py-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-[9px] font-bold uppercase tracking-[.14em] text-[#60716b]">
          {tracking.delayed ? <AlertTriangle size={11} className="text-amber-600" aria-hidden="true" /> : <Clock3 size={11} aria-hidden="true" />}
          On-chain status
        </p>
        <span
          className={`rounded-full px-2 py-0.5 text-[9px] font-bold uppercase tracking-[.12em] ${
            tracking.stage === 'settled'
              ? 'bg-emerald-100 text-emerald-800'
              : tracking.stage === 'failed'
                ? 'bg-rose-100 text-rose-800'
                : tracking.delayed
                  ? 'bg-amber-100 text-amber-800'
                  : 'bg-slate-100 text-slate-700'
          }`}
        >
          {tracking.statusLabel}
        </span>
      </div>

      <div className="mt-2 flex items-center gap-1.5">
        {STEPS.map((step, index) => {
          const done = index < activeIndex || tracking.stage === 'settled'
          const current = index === activeIndex && tracking.stage !== 'settled'
          return (
            <div key={step.key} className="flex flex-1 items-center gap-1.5">
              <span
                className={`flex size-4 shrink-0 items-center justify-center rounded-full border text-[8px] font-bold ${
                  done
                    ? 'border-emerald-600 bg-emerald-600 text-white'
                    : current
                      ? 'border-[#0b4537] bg-white text-[#0b4537]'
                      : 'border-[#cbd8d0] bg-white text-[#9aaba3]'
                }`}
              >
                {done ? <Check size={9} aria-hidden="true" /> : index + 1}
              </span>
              <span className={`text-[9px] font-medium ${done || current ? 'text-[#315b3d]' : 'text-[#9aaba3]'}`}>{step.label}</span>
              {index < STEPS.length - 1 && <span className={`h-px flex-1 ${done ? 'bg-emerald-400' : 'bg-[#dbe6df]'}`} />}
            </div>
          )
        })}
      </div>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <p className="text-[10px] text-[#60716b]">
          {tracking.stage === 'settled'
            ? 'Confirmed on-chain and recorded in your ledger.'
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
            className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#2f7a4a] underline underline-offset-2"
          >
            View transaction <ExternalLink size={10} aria-hidden="true" />
          </a>
        )}
      </div>
      {tracking.stage === 'failed' && (
        <p className="mt-1 text-[10px] font-medium text-rose-700">This transfer failed. Contact support with your reference.</p>
      )}
    </div>
  )
}

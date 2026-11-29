'use client'

import Link from 'next/link'
import { InvestmentCertificate } from '@/components/investment-certificate'
import type { Investment } from '@/lib/investment-api'

export function InvestmentShareDialog({ investment, onClose }: { investment: Investment | null; onClose: () => void }) {
  if (!investment) return null
  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/70 p-3 backdrop-blur-sm sm:items-center">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="investment-share-title"
        className="max-h-[94vh] w-full max-w-lg overflow-y-auto rounded-3xl border border-[#C7A566]/35 bg-[#06130F] p-4 shadow-2xl sm:p-5"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[.18em] text-[#C7A566]">Investment created</p>
            <h2 id="investment-share-title" className="mt-1 text-xl font-semibold text-[#F3F6F2]">Share your certificate</h2>
            <p className="mt-1 text-xs leading-5 text-[#A8C7B8]">
              Your position is live. Post the card to your status, timeline, or group and bring your network to Madallion.
            </p>
          </div>
          <button type="button" onClick={onClose} className="rounded-full border border-white/10 px-3 py-2 text-xs font-semibold text-[#F3F6F2]">
            Not now
          </button>
        </div>
        <div className="mt-4">
          <InvestmentCertificate investment={investment} />
        </div>
        <div className="mt-4 flex flex-col gap-2 sm:flex-row">
          <Link href="/dashboard/investments" className="soft-3d-gold flex flex-1 items-center justify-center rounded-xl px-4 py-3 text-sm font-semibold text-[#171208]">
            View my portfolio
          </Link>
          <button type="button" onClick={onClose} className="flex-1 rounded-xl border border-white/15 px-4 py-3 text-sm font-semibold text-[#F3F6F2]">
            Share later
          </button>
        </div>
      </div>
    </div>
  )
}

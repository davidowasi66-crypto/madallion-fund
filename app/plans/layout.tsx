import type { Metadata } from 'next'
import type { ReactNode } from 'react'

export const metadata: Metadata = {
  title: 'Plans — Structured USDT & Crypto Yield | Madallion Fund',
  description:
    'Compare live structured USDT yield plans, daily rates, terms, minimums, payout cadence, referral rewards, and partial early-exit rules before you commit.',
  alternates: { canonical: '/plans' },
  openGraph: {
    title: 'Plans — Structured USDT & Crypto Yield | Madallion Fund',
    description: 'Compare live structured USDT yield plans, rates, terms, minimums, and payout cadence.',
    url: '/plans',
  },
}

export default function PlansLayout({ children }: { children: ReactNode }) {
  return children
}

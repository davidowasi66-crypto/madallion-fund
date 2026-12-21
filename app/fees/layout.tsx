import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Fees, in full — Madallion Fund',
  description: 'Complete Madallion fee schedule for deposits, scheduled settlement, maturity, on-demand withdrawals, and early exit.',
  alternates: { canonical: '/fees' },
}

export default function FeesLayout({ children }: { children: React.ReactNode }) {
  return children
}

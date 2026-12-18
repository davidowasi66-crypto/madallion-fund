import type { Metadata } from 'next'
import type { ReactNode } from 'react'

export const metadata: Metadata = {
  title: 'FAQ — Deposits, Withdrawals & Fees | Madallion Fund',
  description:
    'Answers on USDT deposits, BEP20, Polygon and TRC20 rail minimums, withdrawal fees, partial early exits, referrals, custody, and account security.',
  alternates: { canonical: '/faq' },
  openGraph: {
    title: 'FAQ — Deposits, Withdrawals & Fees | Madallion Fund',
    description: 'Answers on deposits, withdrawal rails, fees, early exits, referrals, and custody.',
    url: '/faq',
  },
}

export default function FaqLayout({ children }: { children: ReactNode }) {
  return children
}

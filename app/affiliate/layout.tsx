import type { Metadata } from 'next'
import type { ReactNode } from 'react'

export const metadata: Metadata = {
  title: 'Referral Program — Invite & Earn | Madallion Fund',
  description:
    'Invite investors to Madallion Fund and earn plan-based referral rewards. Review live tier rewards, clawback terms, and anti-abuse caps.',
  alternates: { canonical: '/affiliate' },
  openGraph: {
    title: 'Referral Program — Invite & Earn | Madallion Fund',
    description: 'Earn plan-based referral rewards with live tier terms and clear anti-abuse rules.',
    url: '/affiliate',
  },
}

export default function AffiliateLayout({ children }: { children: ReactNode }) {
  return children
}

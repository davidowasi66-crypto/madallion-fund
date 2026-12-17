import { Analytics } from '@vercel/analytics/next'
import { Fraunces, Manrope } from 'next/font/google'
import { ReferralCapture } from '@/components/referral-capture'
import { SessionTokenCleanup } from '@/components/session-token-cleanup'
import { TelegramCommunity } from '@/components/telegram-community'
import type { Metadata, Viewport } from 'next'
import './globals.css'

const displayFont = Fraunces({
  subsets: ['latin'],
  variable: '--font-display',
  display: 'swap',
})

const bodyFont = Manrope({
  subsets: ['latin'],
  variable: '--font-body',
  display: 'swap',
})

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? 'https://madallion-fund.vercel.app'),
  title: 'Madallion Fund — Structured USDT & USDC Yield',
  description:
    'Structured USDT and USDC yield backed by a double-entry ledger and verifiable payouts. Compare rates, terms, minimums, and maturity dates before you commit.',
  openGraph: {
    title: 'Madallion Fund — Structured USDT & USDC Yield',
    description:
      'Backed by a double-entry ledger and verifiable payouts. Compare plan terms before you commit and track every account movement in one place.',
    type: 'website',
    siteName: 'Madallion Fund',
    images: [{ url: '/images/madallion-og-share.jpg', width: 1200, height: 675, alt: 'Madallion Fund structured USDT and USDC yield' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Madallion Fund — Structured USDT & USDC Yield',
    description: 'Structured stablecoin yield with ledger-backed account activity and verified crypto payouts.',
    images: ['/images/madallion-og-share.jpg'],
  },
  icons: {
    icon: [{ url: '/icon.svg', type: 'image/svg+xml' }],
    apple: '/icon.svg',
  },
}

export const viewport: Viewport = {
  colorScheme: 'dark',
  themeColor: '#06130f',
  width: 'device-width',
  initialScale: 1,
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="en" className={`${displayFont.variable} ${bodyFont.variable}`}>
      <body className={`${bodyFont.className} antialiased`}>
        <ReferralCapture />
        <SessionTokenCleanup />
        {children}
        <TelegramCommunity />
        {process.env.NODE_ENV === 'production' && <Analytics />}
      </body>
    </html>
  )
}

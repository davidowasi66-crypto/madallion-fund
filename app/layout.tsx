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
  title: 'Madallion Fund — Structured USDT & Crypto Yield',
  description:
    'Structured USDT and crypto yield with direct USDT deposits on BEP20, Polygon, and TRC20, multi-coin auto-conversion, 80/20 cold-hot custody, and double-entry ledger tracking. Compare rates, terms, minimums, and maturity dates before you commit.',
  openGraph: {
    title: 'Madallion Fund — Structured USDT & Crypto Yield',
    description:
      'Direct USDT on BEP20, Polygon, and TRC20, multi-coin auto-conversion, 80/20 cold-hot custody, and a double-entry ledger for every movement. Compare plan terms before you commit.',
    type: 'website',
    siteName: 'Madallion Fund',
    images: [{ url: '/images/madallion-og-share.jpg', width: 1200, height: 675, alt: 'Madallion Fund structured USDT and crypto yield' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Madallion Fund — Structured USDT & Crypto Yield',
    description: 'Structured USDT and crypto yield with direct USDT rails, multi-coin auto-conversion, 80/20 cold-hot custody, and ledger-backed account activity.',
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

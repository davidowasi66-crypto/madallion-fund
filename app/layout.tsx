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
  title: 'Madallion Fund — USDT Investment Plans with Clear Terms',
  description:
    'Compare daily rates, terms, minimums, and maturity dates before you invest. Track deposits, accruals, and payouts in a ledger-backed account.',
  openGraph: {
    title: 'Madallion Fund — USDT Investment Plans with Clear Terms',
    description:
      'Compare plan terms before you commit and track every deposit, accrual, and payout in one account.',
    type: 'website',
  },
  generator: 'v0.app',
  icons: {
    icon: [
      {
        url: '/icon-light-32x32.png',
        media: '(prefers-color-scheme: light)',
      },
      {
        url: '/icon-dark-32x32.png',
        media: '(prefers-color-scheme: dark)',
      },
      {
        url: '/icon.svg',
        type: 'image/svg+xml',
      },
    ],
    apple: '/apple-icon.png',
  },
}

export const viewport: Viewport = {
  colorScheme: 'light',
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

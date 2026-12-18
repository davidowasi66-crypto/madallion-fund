import { Analytics } from '@vercel/analytics/next'
import { Fraunces, Manrope } from 'next/font/google'
import { ReferralCapture } from '@/components/referral-capture'
import { SessionTokenCleanup } from '@/components/session-token-cleanup'
import { TelegramCommunity } from '@/components/telegram-community'
import { SITE_NAME, SITE_URL, absoluteUrl } from '@/lib/site-url'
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
  metadataBase: new URL(SITE_URL),
  title: 'Madallion Fund — Structured USDT & Crypto Yield',
  description:
    'Structured USDT and crypto yield with direct USDT deposits on BEP20, Polygon, and TRC20, multi-coin auto-conversion, 80/20 cold-hot custody, and double-entry ledger tracking. Compare rates, terms, minimums, and maturity dates before you commit.',
  alternates: { canonical: '/' },
  robots: { index: true, follow: true },
  openGraph: {
    title: 'Madallion Fund — Structured USDT & Crypto Yield',
    description:
      'Direct USDT on BEP20, Polygon, and TRC20, multi-coin auto-conversion, 80/20 cold-hot custody, and a double-entry ledger for every movement. Compare plan terms before you commit.',
    type: 'website',
    url: SITE_URL,
    siteName: SITE_NAME,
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

const structuredData = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'Organization',
      '@id': absoluteUrl('/#organization'),
      name: SITE_NAME,
      url: SITE_URL,
      logo: absoluteUrl('/icon.svg'),
      description:
        'Madallion Fund provides structured USDT and crypto yield with direct USDT deposits, multi-coin auto-conversion, and ledger-backed account activity.',
    },
    {
      '@type': 'WebApplication',
      '@id': absoluteUrl('/#webapplication'),
      name: 'Madallion Fund',
      url: SITE_URL,
      applicationCategory: 'FinanceApplication',
      operatingSystem: 'Web',
      description:
        'Compare structured USDT and crypto yield plans, review illustrative returns, and track deposits, accruals, and payouts in one ledger-backed account.',
      provider: { '@id': absoluteUrl('/#organization') },
    },
  ],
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
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData).replace(/</g, '\\u003c') }}
        />
        <ReferralCapture />
        <SessionTokenCleanup />
        {children}
        <TelegramCommunity />
        {process.env.NODE_ENV === 'production' && <Analytics />}
      </body>
    </html>
  )
}

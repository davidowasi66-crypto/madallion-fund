import type { MetadataRoute } from 'next'

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Madallion Fund — Structured USDT & Crypto Yield',
    short_name: 'Madallion',
    description:
      'Structured USDT and crypto yield with direct USDT rails, multi-coin auto-conversion, 80/20 cold-hot custody, and ledger-backed account activity.',
    start_url: '/',
    display: 'standalone',
    background_color: '#06130F',
    theme_color: '#06130F',
    icons: [
      {
        src: '/icon.svg',
        sizes: 'any',
        type: 'image/svg+xml',
        purpose: 'any',
      },
    ],
  }
}

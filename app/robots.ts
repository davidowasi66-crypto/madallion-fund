import type { MetadataRoute } from 'next'
import { SITE_URL, siteUrl } from '@/lib/site-url'

const PRIVATE_PATHS = [
  '/admin',
  '/dashboard',
  '/api',
  '/login',
  '/register',
  '/forgot-password',
  '/reset-password',
  '/certificates',
  '/preview/certificates',
]

const AGGRESSIVE_BOTS = ['GPTBot', 'CCBot', 'Bytespider', 'ClaudeBot']

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: ['/', '/api/og/'],
        disallow: PRIVATE_PATHS,
      },
      ...AGGRESSIVE_BOTS.map((userAgent) => ({ userAgent, disallow: '/' })),
    ],
    sitemap: siteUrl('/sitemap.xml'),
    host: SITE_URL,
  }
}

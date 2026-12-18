export const FALLBACK_SITE_URL = 'https://madallion-fund.vercel.app'

function normalizeSiteUrl(value: string): string {
  const trimmed = value.trim()
  if (!trimmed) return FALLBACK_SITE_URL
  const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`
  return withProtocol.replace(/\/+$/, '')
}

export const SITE_NAME = 'Madallion Fund'

export const SITE_URL = normalizeSiteUrl(
  process.env.APP_URL ??
    process.env.NEXT_PUBLIC_APP_URL ??
    process.env.VERCEL_PROJECT_PRODUCTION_URL ??
    process.env.NEXT_PUBLIC_SITE_URL ??
    FALLBACK_SITE_URL,
)

export function siteUrl(path = '/'): string {
  return `${SITE_URL}${path.startsWith('/') ? path : `/${path}`}`
}

export function absoluteUrl(path = '/'): string {
  return siteUrl(path)
}

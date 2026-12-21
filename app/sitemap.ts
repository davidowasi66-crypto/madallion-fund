import type { MetadataRoute } from 'next'
import { siteUrl } from '@/lib/site-url'

const PUBLIC_PAGES: Array<{
  path: string
  changeFrequency: MetadataRoute.Sitemap[number]['changeFrequency']
  priority: number
}> = [
  { path: '/', changeFrequency: 'daily', priority: 1 },
  { path: '/plans', changeFrequency: 'daily', priority: 0.9 },
  { path: '/engine', changeFrequency: 'weekly', priority: 0.8 },
  { path: '/fees', changeFrequency: 'weekly', priority: 0.8 },
  { path: '/proof', changeFrequency: 'daily', priority: 0.8 },
  { path: '/affiliate', changeFrequency: 'weekly', priority: 0.7 },
  { path: '/faq', changeFrequency: 'weekly', priority: 0.7 },
  { path: '/terms', changeFrequency: 'monthly', priority: 0.4 },
  { path: '/privacy', changeFrequency: 'monthly', priority: 0.4 },
  { path: '/risk', changeFrequency: 'monthly', priority: 0.5 },
]

export default function sitemap(): MetadataRoute.Sitemap {
  const lastModified = new Date()
  return PUBLIC_PAGES.map(({ path, changeFrequency, priority }) => ({
    url: siteUrl(path),
    lastModified,
    changeFrequency,
    priority,
  }))
}

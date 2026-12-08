import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import { getPublicInvestmentCertificate } from '@/lib/public-certificates-api'

const SITE = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://madallion-fund.vercel.app'

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params
  const certificate = await getPublicInvestmentCertificate(id).catch(() => null)
  if (!certificate) {
    return { title: 'Investment certificate — Madallion Fund' }
  }
  const currency = String(certificate.currency ?? 'USDT').toUpperCase() === 'USDC' ? 'USDC' : 'USDT'
  const title = `${certificate.plan_name ?? 'Investment'} certificate — Madallion Fund`
  const description = `${certificate.masked_member_name ?? certificate.member_alias ?? 'A Madallion member'} holds ${certificate.display_principal ?? '—'} ${currency} in ${certificate.plan_name ?? 'a Madallion plan'}.`
  const image = `${SITE}/api/og/certificate?id=${encodeURIComponent(id)}`
  return {
    title,
    description,
    openGraph: { title, description, images: [image], type: 'website', siteName: 'Madallion Fund' },
    twitter: { card: 'summary_large_image', title, description, images: [image] },
  }
}

export default function InvestmentCertificateLayout({ children }: { children: ReactNode }) {
  return children
}

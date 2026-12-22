import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import { getPublicInvestmentCertificate } from '@/lib/public-certificates-api'
import { SITE_URL } from '@/lib/site-url'
import { maskMemberName } from '@/lib/shareable-image'

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params
  const certificate = await getPublicInvestmentCertificate(id).catch(() => null)
  if (!certificate) {
    return { title: 'Investment certificate — Madallion Fund', alternates: { canonical: `/certificates/${encodeURIComponent(id)}` } }
  }
  const currency = String(certificate.currency ?? 'USDT').toUpperCase() === 'USDC' ? 'USDC' : 'USDT'
  const title = `${certificate.plan_name ?? 'Investment'} certificate — Madallion Fund`
  const description = `${maskMemberName(certificate.masked_member_name ?? certificate.member_alias)} holds ${certificate.display_principal ?? '—'} ${currency} in ${certificate.plan_name ?? 'a Madallion plan'}.`
  const image = `${SITE_URL}/api/og/certificate?id=${encodeURIComponent(id)}`
  return {
    title,
    description,
    alternates: { canonical: `/certificates/${encodeURIComponent(id)}` },
    openGraph: { title, description, url: `/certificates/${encodeURIComponent(id)}`, images: [image], type: 'website', siteName: 'Madallion Fund' },
    twitter: { card: 'summary_large_image', title, description, images: [image] },
  }
}

export default function InvestmentCertificateLayout({ children }: { children: ReactNode }) {
  return children
}

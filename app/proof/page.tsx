import Link from 'next/link'
import type { Metadata } from 'next'
import { Suspense } from 'react'
import { ArrowRight, FileCheck2 } from 'lucide-react'
import { ActivityTicker } from '@/components/activity-ticker'
import { PaymentProofGallery } from '@/components/payment-proof-gallery'
import { PublicProofVerification } from '@/components/public-proof-verification'
import { PublicSettlementLedger } from '@/components/public-settlement-ledger'
import { PublicStats } from '@/components/public-stats'
import { SiteHeader } from '@/components/site-header'
import { SiteFooter } from '@/components/site-footer'
import { getPublicWithdrawalCertificate } from '@/lib/withdrawal-certificate-api'
import { maskMemberName } from '@/lib/shareable-image'
import { SITE_URL } from '@/lib/site-url'

export async function generateMetadata({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }): Promise<Metadata> {
  const params = await searchParams
  const raw = params.withdrawal_id ?? params.id ?? params.ref
  const id = Array.isArray(raw) ? raw[0] : raw
  const certificate = id ? await getPublicWithdrawalCertificate(id).catch(() => null) : null
  if (!certificate) return { title: 'Public ledger proof — Madallion Fund', alternates: { canonical: '/proof' } }
  const asset = String(certificate.payout_asset ?? certificate.currency ?? 'USDT').toUpperCase() === 'USDC' ? 'USDC' : 'USDT'
  const amount = certificate.display_amount ?? certificate.amount
  const title = `Withdrawal certificate — Madallion Fund`
  const description = `${maskMemberName(certificate.masked_member_name ?? certificate.member_alias)} withdrew ${amount != null ? Number(amount).toLocaleString('en-US', { maximumFractionDigits: 2 }) : '—'} ${asset}${certificate.payout_network ? ` on ${certificate.payout_network}` : ''}.`
  const image = `${SITE_URL}/api/og/certificate?type=withdrawal&id=${encodeURIComponent(id!)}`
  return {
    title,
    description,
    alternates: { canonical: `/proof?withdrawal_id=${encodeURIComponent(id!)}` },
    openGraph: { title, description, url: `/proof?withdrawal_id=${encodeURIComponent(id!)}`, images: [image], type: 'website', siteName: 'Madallion Fund' },
    twitter: { card: 'summary_large_image', title, description, images: [image] },
  }
}

export default function ProofPage() {
  return (
    <>
      <SiteHeader />
      <main className="cinematic-page film-grain min-h-screen bg-[#06130F] px-5 py-8 text-[#F3F6F2] sm:px-8">
      <div className="mx-auto max-w-5xl">
        <header className="mt-20 max-w-2xl">
          <p className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[.18em] text-[#C7A566]"><FileCheck2 size={14} aria-hidden="true" /> Public ledger activity</p>
          <h1 className="mt-3 text-4xl font-semibold tracking-[-.06em] text-[#F3F6F2] sm:text-5xl">Proof, in public.</h1>
          <p className="mt-5 text-base leading-7 text-[#9EB0A8] sm:text-lg">
            Live deposits, withdrawals, and payouts appear here when returned by the ledger. No sample activity is shown. Investor names are masked.
          </p>
        </header>
        <PublicStats variant="proof" />
        <section className="mt-10 overflow-hidden rounded-[2rem] border border-white/10 bg-[#081c17]/70 p-4 shadow-[0_24px_70px_rgba(0,0,0,.24)] sm:p-6" aria-label="Recent ledger activity">
          <ActivityTicker variant="landing" />
        </section>
        <PublicSettlementLedger />
        <Suspense fallback={null}><PublicProofVerification /></Suspense>
        <PaymentProofGallery />
        <Link href="/register" className="mt-8 inline-flex items-center gap-2 rounded-xl bg-[#C7A566] px-5 py-3 text-sm font-semibold text-[#171208] transition hover:brightness-105">
          <ArrowRight size={16} aria-hidden="true" />
          Create your account
        </Link>
      </div>
      </main>
      <SiteFooter />
    </>
  )
}

import type { Metadata } from 'next'
import Link from 'next/link'
import { ArrowLeft, FileText } from 'lucide-react'
import { SiteHeader } from '@/components/site-header'
import { SiteFooter } from '@/components/site-footer'

export const metadata: Metadata = {
  title: 'Engine reports — Madallion Fund',
  description: 'Monthly engine reports and weekly treasury statements for the Madallion yield engine.',
  alternates: { canonical: '/reports' },
}

export default function ReportsPage() {
  return (
    <>
      <SiteHeader />
      <main className="cinematic-page film-grain min-h-screen bg-[#06130F] px-5 py-10 pb-24 text-[#F3F6F2] sm:px-8">
        <div className="mx-auto max-w-[700px] pt-8 sm:pt-12">
          <p className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[.18em] text-[#C7A566]">
            <FileText size={14} aria-hidden="true" /> Verification
          </p>
          <h1 className="cinematic-display mt-4 text-4xl font-semibold tracking-[-.06em] sm:text-5xl">Engine reports.</h1>
          <p className="mt-5 text-base leading-8 text-[#9EB0A8]">
            Monthly engine reports are being prepared. Weekly treasury statements and the reserve ratio are available on
            request while the report archive is built.
          </p>
          <Link href="/engine" className="mt-6 inline-flex items-center gap-1.5 text-sm font-semibold text-[#B9F47F] underline underline-offset-4">
            <ArrowLeft size={14} aria-hidden="true" /> Back to the yield engine
          </Link>
        </div>
      </main>
      <SiteFooter />
    </>
  )
}

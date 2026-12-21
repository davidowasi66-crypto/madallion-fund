import type { Metadata } from 'next'
import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import { CertificatePreviewGallery } from '@/components/certificate-preview-gallery'

export const metadata: Metadata = {
  title: 'Certificate preview — Madallion Fund',
  description: 'Preview the shareable deposit, withdrawal, and investment certificates.',
  robots: { index: false, follow: false },
}

export default function CertificatePreviewPage() {
  return (
    <main className="cinematic-page min-h-screen bg-[#06130F] px-5 py-10 text-[#EAF2ED] sm:px-8">
      <div className="mx-auto max-w-5xl">
        <Link href="/" className="inline-flex items-center gap-2 text-xs font-semibold text-[#B9F47F]">
          <ArrowLeft size={14} aria-hidden="true" /> Back to Madallion
        </Link>
        <div className="mt-8 max-w-2xl">
          <p className="text-[10px] font-bold uppercase tracking-[.22em] text-[#C7A566]">Certificate preview</p>
          <h1 className="mt-3 text-3xl font-semibold tracking-[-.04em] text-[#F3F6F2] sm:text-4xl">Shareable deposit, withdrawal, and investment certificates</h1>
          <p className="mt-3 text-sm leading-6 text-[#91A39B]">
            These are sample posters rendered with the production certificate layout. The live cards use ledger data and only expose masked member and payout details.
          </p>
        </div>
        <div className="mt-8">
          <CertificatePreviewGallery />
        </div>
      </div>
    </main>
  )
}

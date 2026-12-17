import { ScrollText } from 'lucide-react'
import { SiteHeader } from '@/components/site-header'
import { SiteFooter } from '@/components/site-footer'

export default function LegalPage({ title, label, sections }: { title: string; label: string; sections: string[] }) {
  return (
    <>
      <SiteHeader />
      <main className="cinematic-page film-grain min-h-screen bg-[#06130F] px-5 py-10 text-[#F3F6F2] sm:px-8">
        <div className="mx-auto max-w-3xl">
          <div>
            <p className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[.18em] text-[#C7A566]">
              <ScrollText size={14} aria-hidden="true" /> {label}
            </p>
            <h1 className="mt-3 text-4xl font-semibold tracking-[-.06em] sm:text-5xl">{title}</h1>
            <p className="mt-4 text-sm leading-6 text-[#9EB0A8]">
              These terms describe how the Madallion Fund platform and ledger operate. Plan-specific terms are shown in the live catalogue before you commit.
            </p>
          </div>

          <div className="mt-10 space-y-4">
            {sections.map((section, index) => (
              <section key={index} className="rounded-2xl border border-white/10 bg-[#081c17]/70 p-6 text-sm leading-7 text-[#9EB0A8]">
                <p>{section}</p>
              </section>
            ))}
          </div>

          <p className="mt-10 text-xs leading-5 text-[#72857C]">
            Questions? Contact the Madallion Fund team through the support channel in the footer. This page is general information and does not replace professional advice.
          </p>
          <p className="mt-6 border-t border-white/10 pt-5 text-[11px] leading-5 text-[#72857C]">
            Investing involves risk; review the risk disclosure before committing funds. Returns are illustrative and not guaranteed.
          </p>
        </div>
      </main>
      <SiteFooter />
    </>
  )
}

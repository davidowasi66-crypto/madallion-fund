import Link from 'next/link'
import { MadallionMark, SupportedRailsStrip } from '@/components/brand-mark'

function telegramHref() {
  return process.env.NEXT_PUBLIC_TELEGRAM_SUPPORT_URL || process.env.NEXT_PUBLIC_TELEGRAM_GROUP_URL || 'https://t.me/madallionfund'
}

export function SiteFooter() {
  return (
    <footer className="border-t border-white/10 bg-[#040D0A] px-5 py-12 text-[#91A39B] lg:px-8">
      <div className="mx-auto max-w-7xl">
        <div className="grid gap-10 lg:grid-cols-[1.2fr_.8fr_.8fr]">
          <div>
            <Link href="/" className="flex items-center gap-2.5" aria-label="Madallion Fund home">
              <MadallionMark size={34} />
              <span className="cinematic-display text-lg font-semibold text-[#F3F6F2]">Madallion Fund</span>
            </Link>
            <p className="mt-3 max-w-sm text-xs leading-5 text-[#72857C]">
              Structured USDT and USDC yield with transparent terms, ledger-backed account activity, and verified crypto payouts.
            </p>
            <SupportedRailsStrip compact className="mt-4" />
          </div>

          <div>
            <p className="text-[10px] font-bold uppercase tracking-[.18em] text-[#C7A566]">Platform</p>
            <nav className="mt-3 grid gap-2 text-xs font-medium" aria-label="Platform links">
              <Link href="/plans" className="hover:text-[#E7D3A1]">Plans</Link>
              <Link href="/engine" className="hover:text-[#E7D3A1]">Yield engine</Link>
              <Link href="/fees" className="hover:text-[#E7D3A1]">Fees</Link>
              <Link href="/#calculator" className="hover:text-[#E7D3A1]">Calculator</Link>
              <Link href="/proof" className="hover:text-[#E7D3A1]">Proof</Link>
              <Link href="/affiliate" className="hover:text-[#E7D3A1]">Referrals</Link>
            </nav>
          </div>

          <div>
            <p className="text-[10px] font-bold uppercase tracking-[.18em] text-[#C7A566]">Legal &amp; support</p>
            <nav className="mt-3 grid gap-2 text-xs font-medium" aria-label="Legal and support links">
              <Link href="/terms" className="hover:text-[#E7D3A1]">Terms</Link>
              <Link href="/privacy" className="hover:text-[#E7D3A1]">Privacy</Link>
              <Link href="/risk" className="hover:text-[#E7D3A1]">Risk disclosure</Link>
              <Link href="/faq" className="hover:text-[#E7D3A1]">FAQ</Link>
              <a href={telegramHref()} target="_blank" rel="noreferrer" className="hover:text-[#E7D3A1]">Telegram</a>
            </nav>
          </div>
        </div>

        <div className="mt-10 flex flex-col justify-between gap-3 border-t border-white/10 pt-5 text-[10px] leading-5 text-[#72857C] sm:flex-row sm:items-center">
          <p>© {new Date().getFullYear()} Madallion Fund. Investments carry risk; returns are not guaranteed.</p>
          <p>USDT / USDC · Direct vault rails + multi-coin auto-convert</p>
        </div>
      </div>
    </footer>
  )
}

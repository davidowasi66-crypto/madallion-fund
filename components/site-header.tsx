'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { LayoutDashboard, LogIn, Menu, UserPlus, X } from 'lucide-react'
import { getXanoSession } from '@/lib/xano-auth'
import { MadallionMark } from '@/components/brand-mark'
import { ActivityTicker } from '@/components/activity-ticker'

const links = [
  ['/plans', 'Plans'],
  ['/engine', 'Yield engine'],
  ['/#calculator', 'Calculator'],
  ['/proof', 'Proof'],
  ['/affiliate', 'Referrals'],
  ['/faq', 'FAQ'],
] as const

export function SiteHeader() {
  const [authenticated, setAuthenticated] = useState(false)
  const [open, setOpen] = useState(false)

  useEffect(() => {
    setAuthenticated(Boolean(getXanoSession()?.authenticated))
  }, [])

  return (
    <header className="sticky top-0 z-50 border-b border-white/10 bg-[#06130F]/92 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-5 lg:px-8">
        <Link href="/" className="flex items-center gap-2.5" aria-label="Madallion Fund home">
          <MadallionMark size={34} />
          <span className="cinematic-display text-lg font-semibold tracking-[-.04em] text-[#F3F6F2]">
            Madallion <span className="text-[#C7A566]">Fund</span>
          </span>
        </Link>

        <nav className="hidden items-center gap-6 text-[11px] font-bold uppercase tracking-[.14em] text-[#AABBB3] lg:flex" aria-label="Main navigation">
          {links.map(([href, label]) => (
            <Link key={href} href={href} className="transition hover:text-[#E7D3A1]">{label}</Link>
          ))}
        </nav>

        <div className="hidden items-center gap-2 lg:flex">
          {authenticated ? (
            <Link href="/dashboard" className="inline-flex items-center gap-2 rounded-xl border border-[#C7A566]/30 bg-[#C7A566]/10 px-3.5 py-2 text-xs font-semibold text-[#E7D3A1] transition hover:bg-[#C7A566]/15">
              <LayoutDashboard size={15} aria-hidden="true" /> Dashboard
            </Link>
          ) : (
            <>
              <Link href="/login" className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#D9E2DE] transition hover:text-[#E7D3A1]">
                <LogIn size={15} aria-hidden="true" /> Log in
              </Link>
              <Link href="/register" className="soft-3d-gold inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-[#171208] transition hover:brightness-105">
                <UserPlus size={15} aria-hidden="true" /> Create account
              </Link>
            </>
          )}
        </div>

        <button
          type="button"
          className="flex size-10 items-center justify-center rounded-xl border border-white/15 bg-white/5 text-[#E7D3A1] lg:hidden"
          aria-label={open ? 'Close menu' : 'Open menu'}
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
        >
          {open ? <X size={20} /> : <Menu size={20} />}
        </button>
      </div>

      <ActivityTicker variant="header" />

      {open && (
        <div className="border-t border-white/10 bg-[#071711] px-5 pb-5 pt-2 lg:hidden">
          <nav className="divide-y divide-white/10" aria-label="Mobile navigation">
            {links.map(([href, label]) => (
              <Link key={href} href={href} onClick={() => setOpen(false)} className="flex items-center justify-between py-3.5 text-sm font-semibold text-[#D9E2DE]">
                {label}
              </Link>
            ))}
          </nav>
          <div className={`mt-4 grid gap-2 ${authenticated ? 'grid-cols-1' : 'grid-cols-2'}`}>
            {authenticated ? (
              <Link href="/dashboard" onClick={() => setOpen(false)} className="rounded-xl border border-white/15 px-3 py-3 text-center text-sm font-semibold text-[#E7D3A1]">
                Dashboard
              </Link>
            ) : (
              <>
                <Link href="/login" onClick={() => setOpen(false)} className="rounded-xl border border-white/15 px-3 py-3 text-center text-sm font-semibold text-[#E7D3A1]">
                  Log in
                </Link>
                <Link href="/register" onClick={() => setOpen(false)} className="soft-3d-gold rounded-xl px-3 py-3 text-center text-sm font-semibold text-[#171208]">
                  Create account
                </Link>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  )
}

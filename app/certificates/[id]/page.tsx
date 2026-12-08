'use client'

import Link from 'next/link'
import { useParams } from 'next/navigation'
import useSWR from 'swr'
import { ArrowRight, BadgeCheck, FileCheck2, ShieldAlert } from 'lucide-react'
import { investmentCertificateIsVerified } from '@/lib/certificate-verification'
import { getPublicInvestmentCertificate } from '@/lib/public-certificates-api'
import { dateLabel } from '@/lib/shareable-image'

export default function PublicInvestmentCertificatePage() {
  const params = useParams<{ id: string }>()
  const id = Array.isArray(params.id) ? params.id[0] : params.id
  const { data: certificate, isLoading, error } = useSWR(
    id ? ['public-investment-certificate', id] : null,
    () => getPublicInvestmentCertificate(id!),
  )

  const verified = certificate ? investmentCertificateIsVerified(certificate.is_verified, certificate.status) : false
  const rate = certificate?.daily_rate_bps != null ? `${(Number(certificate.daily_rate_bps) / 100).toFixed(2)}% daily` : 'Per plan terms'
  const term = certificate?.duration_days != null ? `${certificate.duration_days} days` : 'Per plan terms'
  const principal = certificate?.display_principal != null
    ? Number(certificate.display_principal).toLocaleString('en-US', { maximumFractionDigits: 2 })
    : certificate?.principal != null
      ? Number(certificate.principal).toLocaleString('en-US')
      : '—'
  const expected = certificate?.expected_return_display ?? certificate?.expected_return
  const expectedLabel = expected != null ? `${Number(expected).toLocaleString('en-US', { maximumFractionDigits: 2 })} ${certificate?.currency ?? 'USDT'}` : '—'

  return (
    <main className="cinematic-page film-grain min-h-screen bg-[#06130F] px-5 py-8 text-[#eaf2ed] sm:px-8">
      <div className="mx-auto max-w-3xl">
        <Link href="/" className="font-bold text-[#E7D3A1]">Madallion fund</Link>

        <header className="mt-16">
          <p className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[.18em] text-[#C7A566]">
            <FileCheck2 size={14} aria-hidden="true" /> Public certificate
          </p>
          <h1 className="mt-3 text-4xl font-semibold tracking-[-.04em] sm:text-5xl">Investment record.</h1>
          <p className="mt-4 max-w-xl text-sm leading-6 text-[#A8C7B8]">
            This page reads the certificate directly from the Madallion ledger. Verification is never taken from the URL.
          </p>
        </header>

        <section className="mt-8 rounded-[2rem] border border-[#C7A566]/35 bg-[#0b2420] p-5 shadow-sm sm:p-7" aria-label="Investment certificate">
          {isLoading && <p className="text-sm text-[#A8C7B8]">Checking the ledger record…</p>}
          {error && <p className="text-sm text-amber-200">This certificate could not be loaded from the ledger.</p>}
          {!isLoading && !error && !certificate && <p className="text-sm text-[#A8C7B8]">No certificate exists for this investment.</p>}

          {certificate && (
            <>
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[.18em] text-[#C7A566]">{certificate.certificate_id}</p>
                  <h2 className="mt-2 text-2xl font-semibold text-white">{certificate.plan_name ?? 'Madallion plan'}</h2>
                  <p className="mt-1 text-sm text-[#A8C7B8]">
                    {String(certificate.masked_member_name ?? certificate.member_alias ?? 'Madallion investor')}
                  </p>
                </div>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${
                    verified
                      ? 'border-emerald-400/25 bg-emerald-400/10 text-emerald-200'
                      : 'border-amber-400/25 bg-amber-400/10 text-amber-200'
                  }`}
                >
                  {verified ? <BadgeCheck size={14} aria-hidden="true" /> : <ShieldAlert size={14} aria-hidden="true" />}
                  {verified ? 'Verified by Madallion Fund' : 'Verification pending'}
                </span>
              </div>

              <dl className="mt-6 grid gap-4 text-sm sm:grid-cols-2">
                <div className="rounded-xl border border-white/10 bg-white/[.04] p-4">
                  <dt className="text-[10px] font-bold uppercase tracking-[.14em] text-[#789589]">Principal</dt>
                  <dd className="mt-1 text-lg font-semibold text-white">{principal} {certificate.currency ?? 'USDT'}</dd>
                </div>
                <div className="rounded-xl border border-white/10 bg-white/[.04] p-4">
                  <dt className="text-[10px] font-bold uppercase tracking-[.14em] text-[#789589]">Expected return</dt>
                  <dd className="mt-1 text-lg font-semibold text-white">{expectedLabel}</dd>
                </div>
                <div className="rounded-xl border border-white/10 bg-white/[.04] p-4">
                  <dt className="text-[10px] font-bold uppercase tracking-[.14em] text-[#789589]">Daily rate</dt>
                  <dd className="mt-1 text-lg font-semibold text-white">{rate}</dd>
                </div>
                <div className="rounded-xl border border-white/10 bg-white/[.04] p-4">
                  <dt className="text-[10px] font-bold uppercase tracking-[.14em] text-[#789589]">Term</dt>
                  <dd className="mt-1 text-lg font-semibold text-white">{term}</dd>
                </div>
                <div className="rounded-xl border border-white/10 bg-white/[.04] p-4">
                  <dt className="text-[10px] font-bold uppercase tracking-[.14em] text-[#789589]">Status</dt>
                  <dd className="mt-1 text-lg font-semibold capitalize text-white">{String(certificate.status ?? 'Unknown')}</dd>
                </div>
                <div>
                  <dt className="text-[10px] font-bold uppercase tracking-[.14em] text-[#789589]">Issued</dt>
                  <dd className="mt-1 text-[#eaf2ed]">{dateLabel(certificate.created_at ?? certificate.issued_at, '—')}</dd>
                </div>
                <div>
                  <dt className="text-[10px] font-bold uppercase tracking-[.14em] text-[#789589]">Maturity</dt>
                  <dd className="mt-1 text-[#eaf2ed]">{dateLabel(certificate.maturity_date ?? certificate.ends_at, 'Per plan terms')}</dd>
                </div>
              </dl>

              <p className="mt-6 text-xs leading-5 text-[#8eaea0]">
                {verified
                  ? 'The ledger confirms this investment is active or completed. This page does not expose account access or full member details.'
                  : 'The ledger does not mark this investment as active or completed, so it is not presented as a verified certificate.'}
              </p>
            </>
          )}
        </section>

        <Link href="/plans" className="mt-8 inline-flex items-center gap-2 rounded-xl bg-[#C7A566] px-5 py-3 text-sm font-semibold text-[#06130F]">
          <ArrowRight size={16} aria-hidden="true" />
          Explore live plans
        </Link>
      </div>
    </main>
  )
}

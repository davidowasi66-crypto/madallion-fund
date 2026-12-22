'use client'

import { useEffect, useState } from 'react'
import { BadgeCheck, Clock3, Copy, Link2, Loader2, RefreshCw, Search, Send, Share2, ShieldAlert, ShieldCheck, X } from 'lucide-react'
import { AdminShell, SectionCard } from '@/components/admin-shell'
import { DepositCertificateCard } from '@/components/deposit-certificate-card'
import { InvestmentCertificatePreview } from '@/components/investment-certificate-preview'
import { SocialShareButtons } from '@/components/social-share-buttons'
import { WithdrawalShareDialog, type WithdrawalShareDetails } from '@/components/withdrawal-share-dialog'
import type { Investment } from '@/lib/investment-api'
import {
  createAdminCertificateShare,
  loadAdminCertificate,
  loadRecentAdminCertificates,
  type AdminCertificateKind,
  type AdminCertificateRecord,
} from '@/lib/admin-certificates-api'

const KIND_LABEL: Record<AdminCertificateKind, string> = {
  withdrawal: 'Withdrawal certificate',
  investment: 'Investment certificate',
  deposit: 'Deposit certificate',
}

function maskHolder(value: string | undefined): string {
  const parts = String(value ?? '').trim().split(/\s+/).filter(Boolean)
  if (!parts.length) return 'Madallion member'
  return `${parts[0].slice(0, 1)}***${parts.length > 1 ? ` ${parts[parts.length - 1].slice(0, 1)}.` : ''}`
}

function certificateCaption(record: AdminCertificateRecord): string {
  return `${record.verified ? 'Verified' : 'Pending'} ${KIND_LABEL[record.kind].toLowerCase()} · ${maskHolder(record.holder)} · ${money(record)}`
}

function money(record: AdminCertificateRecord): string {
  if (record.amount == null) return '—'
  return `${record.amount.toLocaleString('en-US', { maximumFractionDigits: 2 })} ${record.currency ?? 'USDT'}`
}

function withdrawalShareFrom(record: AdminCertificateRecord): WithdrawalShareDetails {
  const raw = record.raw
  return {
    id: record.id,
    amount: record.amount ?? 0,
    currency: record.currency,
    network: String(raw.payout_network ?? raw.network ?? raw.channel ?? '') || undefined,
    addressMasked: String(raw.payout_address_masked ?? raw.address_masked ?? '') || undefined,
    status: record.status,
    reference: record.reference,
    createdAt: record.issuedAt,
    txHash: String(raw.txid ?? raw.tx_hash ?? raw.transaction_hash ?? raw.payout_txid ?? '') || undefined,
  }
}

function investmentFrom(record: AdminCertificateRecord): Investment {
  const raw = record.raw
  const planName = String(raw.plan_name ?? record.reference ?? 'Madallion plan')
  const dailyRateBps = Number(raw.daily_rate_bps ?? 0)
  const durationDays = Number(raw.duration_days ?? raw.term_days ?? 0)
  return {
    id: record.id,
    plan: {
      name: planName,
      daily_rate_bps: Number.isFinite(dailyRateBps) && dailyRateBps > 0 ? dailyRateBps : undefined,
      duration_days: Number.isFinite(durationDays) ? durationDays : 0,
    },
    plan_name: planName,
    principal: record.amount ?? 0,
    currency: record.currency ?? 'USDT',
    status: record.status,
    created_at: record.issuedAt,
    ends_at: raw.maturity_at as string | number | undefined,
    maturity_at: raw.maturity_at as string | number | undefined,
    maturity_date: raw.maturity_date as string | number | undefined,
    matures_at: raw.matures_at as string | number | undefined,
    metadata: (raw.metadata ?? {}) as Record<string, unknown>,
  }
}

export default function AdminCertificatesPage() {
  const [kind, setKind] = useState<AdminCertificateKind>('withdrawal')
  const [id, setId] = useState('')
  const [record, setRecord] = useState<AdminCertificateRecord | null>(null)
  const [shareUrl, setShareUrl] = useState('')
  const [expiresAt, setExpiresAt] = useState('')
  const [loading, setLoading] = useState(false)
  const [sharing, setSharing] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [recent, setRecent] = useState<AdminCertificateRecord[]>([])
  const [recentLoading, setRecentLoading] = useState(true)
  const [recentError, setRecentError] = useState('')
  const [broadcasting, setBroadcasting] = useState('')
  const [broadcastMessage, setBroadcastMessage] = useState('')
  const [broadcastError, setBroadcastError] = useState('')
  const [sharePreview, setSharePreview] = useState<WithdrawalShareDetails | null>(null)
  const [investmentPreview, setInvestmentPreview] = useState<AdminCertificateRecord | null>(null)

  async function loadRecent() {
    setRecentLoading(true)
    setRecentError('')
    try {
      setRecent(await loadRecentAdminCertificates(8))
    } catch (cause) {
      setRecentError(cause instanceof Error ? cause.message : 'Unable to load recent certificates.')
    } finally {
      setRecentLoading(false)
    }
  }

  useEffect(() => {
    void loadRecent()
  }, [])

  function selectRecord(next: AdminCertificateRecord) {
    setKind(next.kind)
    setId(next.id)
    setRecord(next)
    setShareUrl(next.signedShareUrl ?? '')
    setExpiresAt(next.expiresAt ?? '')
    setError('')
    setMessage('')
  }

  async function broadcastCertificate(next: AdminCertificateRecord) {
    if (next.kind === 'deposit') {
      setBroadcastError('Deposit certificates are shared as images. Load the record and use the preview card below.')
      return
    }
    const key = `${next.kind}:${next.id}`
    setBroadcasting(key)
    setBroadcastMessage('')
    setBroadcastError('')
    try {
      let url = next.signedShareUrl ?? ''
      if (!url) {
        const share = await createAdminCertificateShare(next.kind, next.id)
        if (!share) throw new Error('The ledger did not return a public certificate link.')
        url = share.url
        setRecent((current) => current.map((item) => item.kind === next.kind && item.id === next.id ? { ...item, signedShareUrl: share.url, expiresAt: share.expiresAt } : item))
        setRecord((current) => current && current.kind === next.kind && current.id === next.id ? { ...current, signedShareUrl: share.url, expiresAt: share.expiresAt } : current)
        if (kind === next.kind && id === next.id) {
          setShareUrl(share.url)
          setExpiresAt(share.expiresAt ?? '')
        }
      }
      const caption = certificateCaption(next)
      const response = await fetch('/api/admin/certificates/broadcast', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url, caption, kind: next.kind, certificateId: next.certificateId, verified: next.verified }),
      })
      const payload = await response.json().catch(() => null) as { ok?: boolean; mode?: string; shareUrl?: string; error?: string } | null
      if (!response.ok) throw new Error(payload?.error ?? 'Unable to broadcast this certificate.')
      if (payload?.mode === 'unconfigured' && payload.shareUrl) {
        await navigator.clipboard.writeText(payload.shareUrl).catch(() => {})
        setBroadcastMessage('Telegram bot is not configured. The share link was copied to your clipboard.')
      } else {
        setBroadcastMessage('Certificate broadcast to Telegram.')
      }
    } catch (cause) {
      setBroadcastError(cause instanceof Error ? cause.message : 'Unable to broadcast this certificate.')
    } finally {
      setBroadcasting('')
    }
  }

  async function lookup() {
    setLoading(true)
    setError('')
    setMessage('')
    setRecord(null)
    setShareUrl('')
    setExpiresAt('')
    try {
      const found = await loadAdminCertificate(kind, id.trim())
      if (!found) {
        setError(`No ${KIND_LABEL[kind].toLowerCase()} found for record #${id}.`)
        return
      }
      setRecord(found)
      setShareUrl(found.signedShareUrl ?? '')
      setExpiresAt(found.expiresAt ?? '')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to load this certificate.')
    } finally {
      setLoading(false)
    }
  }

  async function createShare() {
    if (!record) return
    if (record.kind === 'deposit') {
      setMessage('Deposit certificates are shared as images. Use the preview card below.')
      return
    }
    setSharing(true)
    setError('')
    setMessage('')
    try {
      const share = await createAdminCertificateShare(record.kind, record.id)
      if (!share) {
        setError('The ledger did not return a public link.')
        return
      }
      setShareUrl(share.url)
      setExpiresAt(share.expiresAt ?? '')
      setRecord((current) => current ? { ...current, signedShareUrl: share.url, expiresAt: share.expiresAt } : current)
      setMessage('Admin public link created. It can be opened without the member session.')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to create a public link.')
    } finally {
      setSharing(false)
    }
  }

  async function copy() {
    if (!shareUrl) return
    try {
      await navigator.clipboard.writeText(shareUrl)
      setMessage('Public link copied.')
    } catch {
      setError('Copy is unavailable in this browser — select the link and copy it manually.')
    }
  }

  return (
    <AdminShell eyebrow="Admin" title="Certificates">
      <div className="mb-6">
        <SectionCard title="Recent certificates" action={recentLoading ? 'Loading' : `${recent.length} records`} icon={Clock3}>
          <div className="mb-3 flex flex-col gap-2 text-xs text-slate-400 sm:flex-row sm:items-center sm:justify-between">
            <p>
              Latest withdrawal, deposit, and investment records. Verified records can be broadcast to Telegram or shared to social.
              <a href="/preview/certificates" target="_blank" rel="noopener noreferrer" className="ml-1 font-semibold text-emerald-300 underline underline-offset-2">
                Preview certificate layouts
              </a>
            </p>
            <button
              type="button"
              onClick={() => void loadRecent()}
              disabled={recentLoading}
              className="inline-flex w-fit items-center gap-1.5 rounded-lg border border-slate-700 px-2.5 py-1.5 font-semibold text-slate-200 disabled:opacity-50"
            >
              <RefreshCw size={12} className={recentLoading ? 'animate-spin' : ''} aria-hidden="true" /> Refresh
            </button>
          </div>
          {recentError && <p role="alert" className="mb-3 rounded-lg border border-red-400/20 bg-red-400/5 p-3 text-sm text-red-200">{recentError}</p>}
          {broadcastMessage && <p role="status" className="mb-3 rounded-lg border border-emerald-400/20 bg-emerald-400/5 p-3 text-sm text-emerald-200">{broadcastMessage}</p>}
          {broadcastError && <p role="alert" className="mb-3 rounded-lg border border-red-400/20 bg-red-400/5 p-3 text-sm text-red-200">{broadcastError}</p>}
          <div className="overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead>
                <tr className="text-slate-400">
                  <th className="pb-3 pr-4">Type</th>
                  <th className="pb-3 pr-4">Record</th>
                  <th className="pb-3 pr-4">Holder</th>
                  <th className="pb-3 pr-4">Amount</th>
                  <th className="pb-3 pr-4">Status</th>
                  <th className="pb-3 pr-4">Verified</th>
                  <th className="pb-3">Actions</th>
                </tr>
              </thead>
              <tbody>
                {recent.map((item) => {
                  const key = `${item.kind}:${item.id}`
                  return (
                    <tr key={key} className="border-t border-slate-800 text-slate-200">
                      <td className="py-3 pr-4">{KIND_LABEL[item.kind].replace(' certificate', '')}</td>
                      <td className="py-3 pr-4 font-mono text-xs">{item.certificateId || item.id}</td>
                      <td className="py-3 pr-4">{item.holder ?? '—'}</td>
                      <td className="py-3 pr-4 font-medium">{money(item)}</td>
                      <td className="py-3 pr-4">{item.status || '—'}</td>
                      <td className="py-3 pr-4">
                        <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${item.verified ? 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200' : 'border-amber-400/30 bg-amber-400/10 text-amber-200'}`}>
                          {item.verified ? <ShieldCheck size={11} aria-hidden="true" /> : <ShieldAlert size={11} aria-hidden="true" />}
                          {item.verified ? 'Verified' : 'Pending'}
                        </span>
                      </td>
                      <td className="py-3">
                        <div className="flex flex-wrap gap-2">
                          <button type="button" onClick={() => selectRecord(item)} className="rounded-lg border border-slate-700 px-2.5 py-1 text-xs font-semibold text-slate-200 hover:bg-slate-800">
                            Load
                          </button>
                          {item.kind === 'withdrawal' && item.verified && (
                            <button
                              type="button"
                              onClick={() => {
                                selectRecord(item)
                                setSharePreview(withdrawalShareFrom(item))
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-[#C7A566]/40 bg-[#C7A566]/10 px-2.5 py-1 text-xs font-semibold text-[#E7D3A1]"
                            >
                              <Share2 size={11} aria-hidden="true" /> Preview
                            </button>
                          )}
                          {item.kind === 'investment' && (
                            <button
                              type="button"
                              onClick={() => {
                                selectRecord(item)
                                setInvestmentPreview(item)
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-[#C7A566]/40 bg-[#C7A566]/10 px-2.5 py-1 text-xs font-semibold text-[#E7D3A1]"
                            >
                              <Share2 size={11} aria-hidden="true" /> Preview
                            </button>
                          )}
                          {item.kind !== 'deposit' && item.verified && (
                            <button
                              type="button"
                              onClick={() => void broadcastCertificate(item)}
                              disabled={broadcasting === key}
                              className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/30 bg-emerald-400/10 px-2.5 py-1 text-xs font-semibold text-emerald-200 disabled:opacity-50"
                            >
                              {broadcasting === key ? <Loader2 size={11} className="animate-spin" aria-hidden="true" /> : <Send size={11} aria-hidden="true" />}
                              {broadcasting === key ? 'Sending…' : 'Telegram'}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
                {!recentLoading && recent.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-500">No recent certificates returned by the ledger.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </SectionCard>
      </div>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <SectionCard title="Look up a certificate" action="Read-only ledger view" icon={Search}>
          <form
            className="flex flex-col gap-3 sm:flex-row sm:items-end"
            onSubmit={(event) => {
              event.preventDefault()
              void lookup()
            }}
          >
            <label className="flex-1 text-sm text-slate-300">
              <span className="mb-1 block text-xs uppercase tracking-wide text-slate-500">Certificate type</span>
              <select
                value={kind}
                onChange={(event) => setKind(event.target.value as AdminCertificateKind)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100"
              >
                <option value="withdrawal">Withdrawal</option>
                <option value="investment">Investment</option>
                <option value="deposit">Deposit</option>
              </select>
            </label>
            <label className="flex-1 text-sm text-slate-300">
              <span className="mb-1 block text-xs uppercase tracking-wide text-slate-500">Record ID</span>
              <input
                value={id}
                onChange={(event) => setId(event.target.value.replace(/[^\d]/g, ''))}
                inputMode="numeric"
                placeholder="e.g. 1284"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100 placeholder:text-slate-600"
              />
            </label>
            <button
              type="submit"
              disabled={loading || !id}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-500 px-4 py-2 text-sm font-semibold text-emerald-950 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {loading ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> : <Search size={15} aria-hidden="true" />}
              {loading ? 'Loading…' : 'Load'}
            </button>
          </form>

          {error && (
            <p role="alert" className="mt-4 rounded-lg border border-red-400/20 bg-red-400/5 p-3 text-sm text-red-200">
              {error}
            </p>
          )}
          {message && <p role="status" className="mt-4 text-sm text-emerald-200">{message}</p>}

          {record && (
            <div id="certificate-detail" className="mt-5 rounded-xl border border-slate-800 bg-slate-950/60 p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-xs uppercase tracking-wide text-slate-500">{KIND_LABEL[record.kind]} · record #{record.id}</p>
                  <p className="mt-1 font-mono text-sm text-slate-200">{record.certificateId}</p>
                </div>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${
                    record.verified
                      ? 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200'
                      : 'border-amber-400/30 bg-amber-400/10 text-amber-200'
                  }`}
                >
                  {record.verified ? <ShieldCheck size={13} aria-hidden="true" /> : <ShieldAlert size={13} aria-hidden="true" />}
                  {record.verified ? 'Verified by Madallion Fund' : 'Verification pending'}
                </span>
              </div>

              <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-xs uppercase tracking-wide text-slate-500">Ledger status</dt>
                  <dd className="mt-1 text-slate-200">{record.status || 'Not returned'}</dd>
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-wide text-slate-500">Amount</dt>
                  <dd className="mt-1 text-slate-200">{money(record)}</dd>
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-wide text-slate-500">Holder</dt>
                  <dd className="mt-1 text-slate-200">{record.holder ?? '—'}</dd>
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-wide text-slate-500">Reference</dt>
                  <dd className="mt-1 break-all text-slate-200">{record.reference ?? '—'}</dd>
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-wide text-slate-500">Issued</dt>
                  <dd className="mt-1 text-slate-200">{record.issuedAt ?? '—'}</dd>
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-wide text-slate-500">Existing public link</dt>
                  <dd className="mt-1 text-slate-200">
                    {record.signedShareUrl ? (
                      <a href={record.signedShareUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-emerald-300 underline">
                        <Link2 size={12} aria-hidden="true" /> Open
                      </a>
                    ) : (
                      'None'
                    )}
                  </dd>
                </div>
              </dl>

              {record.kind === 'deposit' ? (
                <div className="mt-4">
                  <DepositCertificateCard
                    deposit={{
                      id: record.id,
                      amount: record.amount ?? 0,
                      currency: record.currency,
                      network: String(record.raw?.network ?? record.raw?.channel ?? record.reference ?? ''),
                      status: record.status,
                      reference: record.reference,
                      createdAt: record.issuedAt,
                      addressMasked: String(record.raw?.payout_address_masked ?? record.raw?.address_masked ?? '') || undefined,
                      txHash: String(record.raw?.tx_hash ?? record.raw?.txid ?? record.raw?.transaction_hash ?? '') || undefined,
                    }}
                    memberName={maskHolder(record.holder)}
                  />
                  <p className="mt-2 text-[11px] leading-5 text-slate-400">
                    Deposit certificates are shared as images. Use Preview &amp; share to download the poster or send it to Telegram, WhatsApp, or X.
                  </p>
                </div>
              ) : (
                <>
                  <div className="mt-4 flex flex-wrap items-center gap-2">
                    {record.kind === 'withdrawal' && record.verified && (
                      <button
                        type="button"
                        onClick={() => setSharePreview(withdrawalShareFrom(record))}
                        className="inline-flex items-center gap-2 rounded-lg border border-[#C7A566]/40 bg-[#C7A566]/10 px-3 py-2 text-sm font-semibold text-[#E7D3A1]"
                      >
                        <Share2 size={14} aria-hidden="true" /> Preview &amp; share receipt
                      </button>
                    )}
                    {record.kind === 'investment' && (
                      <button
                        type="button"
                        onClick={() => setInvestmentPreview(record)}
                        className="inline-flex items-center gap-2 rounded-lg border border-[#C7A566]/40 bg-[#C7A566]/10 px-3 py-2 text-sm font-semibold text-[#E7D3A1]"
                      >
                        <Share2 size={14} aria-hidden="true" /> Preview certificate
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void createShare()}
                      disabled={sharing}
                      className="inline-flex items-center gap-2 rounded-lg border border-emerald-400/30 bg-emerald-400/10 px-3 py-2 text-sm font-semibold text-emerald-200 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      {sharing ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : <BadgeCheck size={14} aria-hidden="true" />}
                      {sharing ? 'Creating…' : 'Create public link'}
                    </button>
                    {shareUrl && (
                      <button
                        type="button"
                        onClick={() => void copy()}
                        className="inline-flex items-center gap-2 rounded-lg border border-slate-700 px-3 py-2 text-sm font-semibold text-slate-200"
                      >
                        <Copy size={14} aria-hidden="true" /> Copy link
                      </button>
                    )}
                    {record.verified && (
                    <button
                      type="button"
                      onClick={() => void broadcastCertificate({ ...record, signedShareUrl: shareUrl || record.signedShareUrl })}
                      disabled={broadcasting === `${record.kind}:${record.id}`}
                      className="inline-flex items-center gap-2 rounded-lg border border-[#C7A566]/40 bg-[#C7A566]/10 px-3 py-2 text-sm font-semibold text-[#E7D3A1] disabled:cursor-wait disabled:opacity-50"
                    >
                      {broadcasting === `${record.kind}:${record.id}` ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : <Send size={14} aria-hidden="true" />}
                      {broadcasting === `${record.kind}:${record.id}` ? 'Broadcasting…' : 'Broadcast to Telegram'}
                    </button>
                    )}
                  </div>

                  {shareUrl && (
                    <div className="mt-3 rounded-lg border border-slate-800 bg-slate-900 p-3">
                      <p className="break-all text-xs text-emerald-200">{shareUrl}</p>
                      {expiresAt && <p className="mt-1 text-[11px] text-slate-500">Expires {expiresAt}</p>}
                    </div>
                  )}

                  {shareUrl && (
                    <div className="mt-3">
                      <p className="mb-2 text-[10px] font-bold uppercase tracking-[.14em] text-slate-500">Share publicly</p>
                      <SocialShareButtons url={shareUrl} text={certificateCaption(record)} />
                    </div>
                  )}
                </>
              )}

              <details className="mt-4">
                <summary className="cursor-pointer text-xs font-semibold text-slate-400">Raw ledger response</summary>
                <pre className="mt-2 max-h-64 overflow-auto rounded-lg bg-black/40 p-3 text-[11px] text-slate-400">
                  {JSON.stringify(record.raw, null, 2)}
                </pre>
              </details>
            </div>
          )}
        </SectionCard>

        <SectionCard title="Verification rules" action="Applied to every card" icon={ShieldCheck}>
          <ul className="space-y-3 text-sm leading-6 text-slate-300">
            <li>The ledger must return <code className="text-emerald-300">is_verified</code> as true.</li>
            <li>The record status must be settled: paid, completed, matured, success, credited, or approved.</li>
            <li>Pending records render as an unverified record and hide the public proof card.</li>
            <li>Signed links are created server-side and expire. The browser never invents a verified state.</li>
          </ul>
        </SectionCard>
      </div>
      {sharePreview && (
        <WithdrawalShareDialog
          withdrawal={sharePreview}
          memberName={record?.holder ?? ''}
          onClose={() => setSharePreview(null)}
        />
      )}
      {investmentPreview && (
        <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/80 backdrop-blur-sm sm:items-center sm:p-4" onClick={() => setInvestmentPreview(null)}>
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="admin-investment-preview-title"
            onClick={(event) => event.stopPropagation()}
            className="max-h-[96svh] w-full max-w-2xl overflow-y-auto rounded-t-3xl border border-slate-700 bg-slate-950 p-4 text-slate-100 shadow-2xl sm:rounded-3xl sm:p-5"
          >
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-xs uppercase tracking-wide text-slate-500">Admin preview</p>
                <h2 id="admin-investment-preview-title" className="mt-1 text-base font-semibold text-white">Investment certificate</h2>
              </div>
              <button
                type="button"
                onClick={() => setInvestmentPreview(null)}
                aria-label="Close preview"
                className="inline-flex size-9 items-center justify-center rounded-full border border-slate-700 text-slate-300 hover:bg-slate-800"
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>
            <InvestmentCertificatePreview
              investment={investmentFrom(investmentPreview)}
              memberName={maskHolder(investmentPreview.holder)}
              certificate={investmentPreview.raw}
              signedShareUrl={investmentPreview.signedShareUrl}
            />
          </div>
        </div>
      )}
    </AdminShell>
  )
}

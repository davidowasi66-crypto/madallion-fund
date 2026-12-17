'use client'

import { useEffect, useState } from 'react'
import { Copy, Link2, Trash2 } from 'lucide-react'
import { createPublicShare, revokePublicShare, safeShareUrl, shareExpiry } from '@/lib/share-api'
import { memberSafeError } from '@/lib/member-routes'
import { formatTimestamp } from '@/lib/pending-route'
import { useMemberReferralCode } from '@/lib/member-referral-code'
import { withReferralCode } from '@/lib/referral-invite'

const EXPIRY_OPTIONS = [
  { days: 7, label: '7 days' },
  { days: 30, label: '30 days' },
  { days: 90, label: '90 days' },
]

export function ShareLinkManager({
  investmentId,
  existingUrl,
}: {
  investmentId: string | number
  existingUrl?: string
}) {
  const referralCode = useMemberReferralCode()
  const [link, setLink] = useState(() => safeShareUrl(existingUrl))
  const [shareId, setShareId] = useState('')
  const [expiresAt, setExpiresAt] = useState('')
  const [days, setDays] = useState(30)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    const safe = safeShareUrl(existingUrl)
    if (safe) setLink(safe)
  }, [existingUrl])

  async function create() {
    setBusy(true)
    setError('')
    setMessage('')
    try {
      const share = await createPublicShare(investmentId, days)
      if (!share) {
        setError('Unable to create a public share link right now.')
        return
      }
      setLink(share.url)
      setShareId(share.share_id)
      setExpiresAt(share.expires_at ?? shareExpiry(days))
      setMessage('Public link created. Anyone with the link can open it until it expires.')
    } catch (cause) {
      setError(memberSafeError(cause, 'Unable to create a share link.'))
    } finally {
      setBusy(false)
    }
  }

  const displayLink = link ? withReferralCode(link, referralCode) : ''

  async function copy() {
    if (!displayLink) return
    try {
      await navigator.clipboard.writeText(displayLink)
      setMessage('Link copied.')
    } catch {
      setError('Copy is unavailable in this browser — select the link and copy it manually.')
    }
  }

  async function revoke() {
    if (!shareId) return
    setBusy(true)
    setError('')
    setMessage('')
    try {
      const revoked = await revokePublicShare(shareId)
      if (!revoked) {
        setError('Unable to revoke this link right now. It may still be active.')
        return
      }
      setLink('')
      setShareId('')
      setExpiresAt('')
      setMessage('Link revoked. It can no longer be opened.')
    } catch (cause) {
      setError(memberSafeError(cause, 'Unable to revoke the share link.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mt-3 rounded-xl border border-[#dfe8e2] bg-[#f4f8f3] p-3 lg:border-white/10 lg:bg-white/[.045]">
      <p className="text-[10px] font-bold uppercase tracking-[.14em] text-[#829088] lg:text-[#C7A566]">Public share</p>

      {link ? (
        <>
          <p className="mt-2 break-all font-mono text-[11px] leading-4 text-[#0b4537] lg:text-[#F3F6F2]">{displayLink}</p>
          {expiresAt && <p className="mt-1 text-[11px] text-[#829088] lg:text-[#A8C7B8]">Expires {formatTimestamp(expiresAt)}</p>}
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void copy()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#dfe8e2] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#0b4537] lg:border-white/10 lg:bg-white/[.08] lg:text-[#F3F6F2]"
            >
              <Copy size={12} aria-hidden="true" /> Copy
            </button>
            {shareId ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => void revoke()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#f0d7d0] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#a3402a] disabled:opacity-50 lg:border-rose-300/20 lg:bg-rose-400/10 lg:text-rose-200"
              >
                <Trash2 size={12} aria-hidden="true" /> Revoke
              </button>
            ) : (
              <span className="text-[11px] text-[#829088] lg:text-[#94A69D]">Issued by the ledger — revoke it from support.</span>
            )}
          </div>
        </>
      ) : (
        <>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <label className="text-[11px] text-[#829088] lg:text-[#94A69D]">
              Expires in
              <select
                value={days}
                onChange={(event) => setDays(Number(event.target.value))}
                className="ml-2 rounded-lg border border-[#dfe8e2] bg-white px-2 py-1.5 text-[11px] text-[#0b4537] lg:border-white/10 lg:bg-[#0b2420] lg:text-[#F3F6F2]"
              >
                {EXPIRY_OPTIONS.map((option) => (
                  <option key={option.days} value={option.days}>{option.label}</option>
                ))}
              </select>
            </label>
            <button
              type="button"
              disabled={busy}
              onClick={() => void create()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0b4537] px-3 py-1.5 text-[11px] font-semibold text-white disabled:opacity-50 lg:bg-[#C7A566] lg:text-[#171208]"
            >
              <Link2 size={12} aria-hidden="true" /> {busy ? 'Creating…' : 'Create link'}
            </button>
          </div>
          <p className="mt-2 text-[11px] leading-4 text-[#829088] lg:text-[#94A69D]">
            A public link shows this investment snapshot only — no account access. Treat the link as shareable.
          </p>
        </>
      )}

      {message && <p role="status" className="mt-2 text-[11px] text-[#2f7a4a] lg:text-[#E7D3A1]">{message}</p>}
      {error && <p role="alert" className="mt-2 text-[11px] text-red-700 lg:text-rose-300">{error}</p>}
    </div>
  )
}

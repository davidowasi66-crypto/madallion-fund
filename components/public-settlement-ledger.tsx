'use client'

import { useEffect, useMemo, useState } from 'react'
import { ExternalLink, Loader2, Search, ShieldCheck } from 'lucide-react'

type Settlement = {
  id: string
  amount: number
  currency: string
  status: string
  member: string
  reference: string
  network: string | null
  tx_hash: string | null
  explorer_url: string | null
  created_at: number | null
  settled_at: number | null
}

type SettlementPage = {
  items: Settlement[]
  page: number
  per_page: number
  total_count: number
  has_more: boolean
  error?: string
}

const PER_PAGE = 50
const MAX_PAGES = 20

function money(value: number, currency: string): string {
  return `${(Number.isFinite(value) ? value : 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currency}`
}

function dateLabel(value: number | null): string {
  if (!value) return 'Date unavailable'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return 'Date unavailable'
  return date.toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })
}

function shortHash(value: string): string {
  return value.length <= 16 ? value : `${value.slice(0, 8)}…${value.slice(-6)}`
}

async function fetchPage(page: number): Promise<SettlementPage> {
  const response = await fetch(`/api/public/settlements?page=${page}&per_page=${PER_PAGE}`, { cache: 'no-store' })
  const payload = await response.json().catch(() => null) as SettlementPage | null
  if (!response.ok) throw new Error(payload?.error || 'The settlement ledger is unavailable right now.')
  return payload ?? { items: [], page, per_page: PER_PAGE, total_count: 0, has_more: false }
}

export function PublicSettlementLedger() {
  const [items, setItems] = useState<Settlement[]>([])
  const [total, setTotal] = useState(0)
  const [loadedPages, setLoadedPages] = useState(0)
  const [hasMore, setHasMore] = useState(false)
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    fetchPage(1)
      .then((page) => {
        if (!active) return
        setItems(page.items)
        setTotal(page.total_count)
        setLoadedPages(1)
        setHasMore(page.has_more)
      })
      .catch((cause) => {
        if (!active) return
        setError(cause instanceof Error ? cause.message : 'The settlement ledger is unavailable right now.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [])

  async function loadAll() {
    if (loadingMore || !hasMore) return
    setLoadingMore(true)
    setError('')
    try {
      const collected = [...items]
      let page = loadedPages
      let more: boolean = hasMore
      while (more && page < MAX_PAGES) {
        page += 1
        const next = await fetchPage(page)
        collected.push(...next.items)
        more = next.has_more
        setItems([...collected])
        setLoadedPages(page)
        setHasMore(more && page < MAX_PAGES)
        setTotal(next.total_count)
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Older settlements could not be loaded.')
    } finally {
      setLoadingMore(false)
    }
  }

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase()
    if (!needle) return items
    return items.filter((item) =>
      [item.member, item.reference, item.network, item.tx_hash, item.currency, item.id]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(needle),
    )
  }, [items, query])

  return (
    <section className="mt-8 overflow-hidden rounded-[2rem] border border-white/10 bg-[#081c17]/70 p-4 shadow-[0_24px_70px_rgba(0,0,0,.24)] sm:p-6" aria-labelledby="settlement-ledger-title">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="inline-flex items-center gap-2 text-[10px] font-bold uppercase tracking-[.18em] text-[#C7A566]"><ShieldCheck size={13} aria-hidden="true" /> Settlement ledger</p>
          <h2 id="settlement-ledger-title" className="mt-1 text-xl font-semibold text-[#F3F6F2]">Every settled withdrawal</h2>
          <p className="mt-1 max-w-2xl text-xs leading-5 text-[#9EB0A8]">
            Settled payouts only, timestamped and linked to the on-chain transaction when a txid is recorded. Names and internal references are masked.
          </p>
        </div>
        <span className="inline-flex w-fit items-center gap-1.5 rounded-full border border-[#B9F47F]/25 bg-[#B9F47F]/10 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[.12em] text-[#D9FFB2]">
          {loading ? 'Loading' : `${total.toLocaleString('en-US')} settled`}
        </span>
      </div>

      <label className="mt-5 flex items-center gap-2 rounded-xl border border-white/10 bg-black/20 px-3 py-2">
        <Search size={15} className="text-[#9EB0A8]" aria-hidden="true" />
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search holder, reference, network, or txid"
          className="min-w-0 flex-1 bg-transparent text-sm text-[#F3F6F2] outline-none placeholder:text-[#6E8A7E]"
        />
      </label>

      {error ? <p role="alert" className="mt-4 rounded-xl border border-amber-400/20 bg-amber-400/5 p-3 text-sm text-amber-100">{error}</p> : null}

      {error && items.length === 0 ? null : loading ? (
        <p className="mt-4 rounded-xl border border-white/10 bg-black/20 p-4 text-sm text-[#9EB0A8]">Loading settled payouts…</p>
      ) : filtered.length === 0 ? (
        <p className="mt-4 rounded-xl border border-dashed border-white/15 bg-black/20 p-4 text-sm text-[#9EB0A8]">
          {items.length === 0
            ? 'No settled payouts yet. This ledger only lists completed withdrawals from the live database.'
            : 'No settlement matches that search. Load older settlements to search further back.'}
        </p>
      ) : (
        <>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[760px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-white/10 text-[10px] uppercase tracking-[.14em] text-[#9EB0A8]">
                  <th className="px-2 py-2 font-semibold">Settled</th>
                  <th className="px-2 py-2 font-semibold">Holder</th>
                  <th className="px-2 py-2 text-right font-semibold">Amount</th>
                  <th className="px-2 py-2 font-semibold">Network</th>
                  <th className="px-2 py-2 font-semibold">Reference</th>
                  <th className="px-2 py-2 font-semibold">Proof</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((item) => (
                  <tr key={item.id} className="border-b border-white/5 align-top text-[#DCE9E1]">
                    <td className="whitespace-nowrap px-2 py-3 text-xs text-[#9EB0A8]">{dateLabel(item.settled_at ?? item.created_at)}</td>
                    <td className="px-2 py-3 text-xs font-semibold text-[#F3F6F2]">{item.member}</td>
                    <td className="whitespace-nowrap px-2 py-3 text-right font-semibold tabular-nums text-[#D9FFB2]">{money(item.amount, item.currency)}</td>
                    <td className="px-2 py-3 text-xs text-[#9EB0A8]">{item.network ?? '—'}</td>
                    <td className="whitespace-nowrap px-2 py-3 font-mono text-xs text-[#9EB0A8]">{item.reference || '—'}</td>
                    <td className="px-2 py-3 text-xs">
                      {item.explorer_url && item.tx_hash ? (
                        <a href={item.explorer_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-mono text-[#B9F47F] transition hover:text-[#D9FFB2]">
                          {shortHash(item.tx_hash)} <ExternalLink size={11} aria-hidden="true" />
                        </a>
                      ) : (
                        <span className="text-[#6E8A7E]">Txid pending</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="mt-4 flex flex-col gap-2 border-t border-white/10 pt-3 text-xs text-[#9EB0A8] sm:flex-row sm:items-center sm:justify-between">
            <span>Showing {filtered.length.toLocaleString('en-US')} of {total.toLocaleString('en-US')} settled payouts loaded.</span>
            {hasMore ? (
              <button type="button" onClick={() => void loadAll()} disabled={loadingMore} className="inline-flex items-center gap-2 rounded-lg border border-[#C7A566]/30 px-3 py-2 font-semibold text-[#E7D3A1] transition hover:border-[#C7A566]/60 disabled:opacity-60">
                {loadingMore ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : null}
                {loadingMore ? 'Loading older settlements…' : 'Load all settlements'}
              </button>
            ) : null}
          </div>
        </>
      )}
    </section>
  )
}

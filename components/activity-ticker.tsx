'use client'

import { useEffect, useMemo, useState } from 'react'
import useSWR from 'swr'
import { Activity, ArrowDownLeft, ArrowUpRight } from 'lucide-react'
import { xanoRequest } from '@/lib/xano-auth'
import { antiThrottleSwrConfig } from '@/lib/swr'
import { MIN_DEPOSIT_USDT, MIN_WITHDRAWAL_USDT } from '@/lib/program-limits'

type ActivityKind = 'Deposit' | 'Withdrawal' | 'Payout'
type ActivityItem = {
  id: string
  displayName: string
  type: ActivityKind
  amount: number
  currency: string
  createdAt: number
}
type RawActivity = Record<string, any>
type ActivityTickerProps = { variant?: 'landing' | 'member' | 'header' | 'memberHeader' }

const MAX_LIVE = 18
const MIN_MARQUEE_ITEMS = 12
const MIN_DEPOSIT = MIN_DEPOSIT_USDT
const MIN_WITHDRAWAL = MIN_WITHDRAWAL_USDT

function meetsDisplayFloor(item: ActivityItem) {
  return item.amount >= (item.type === 'Deposit' ? MIN_DEPOSIT : MIN_WITHDRAWAL)
}

/** Chidi Okeke → Ch***e — short public alias, never a full name. */
function maskName(raw: string): string {
  const compact = raw.trim().replace(/[^A-Za-z0-9]/g, '')
  if (compact.length < 2) return 'Me***r'
  const head = compact.slice(0, 2)
  const tail = compact.slice(-1)
  return `${head[0]!.toUpperCase()}${head[1]!.toLowerCase()}***${tail}`
}

function rowsFrom(payload: any): RawActivity[] {
  if (Array.isArray(payload)) return payload
  for (const candidate of [
    payload?.items,
    payload?.activities,
    payload?.events,
    payload?.feed,
    payload?.data?.items,
    payload?.data?.activities,
    payload?.data?.events,
    payload?.data,
  ]) {
    if (Array.isArray(candidate)) return candidate
  }
  return []
}

function timestampFrom(value: unknown) {
  if (typeof value === 'number' && Number.isFinite(value)) return value < 1e12 ? value * 1000 : value
  if (typeof value === 'string') {
    const trimmed = value.trim()
    const numeric = Number(trimmed)
    if (trimmed && Number.isFinite(numeric)) return numeric < 1e12 ? numeric * 1000 : numeric
    const parsed = Date.parse(trimmed)
    if (Number.isFinite(parsed)) return parsed
  }
  return 0
}

function parseActivity(row: RawActivity, index: number): ActivityItem | null {
  const kind = String(row.type ?? row.kind ?? row.event_type ?? row.transaction_type ?? '')
    .toLowerCase()
    .replace(/[_-]+/g, ' ')
  const isPayout = kind.includes('payout') || kind.includes('pay out') || kind.includes('maturity')
  const isWithdrawal = kind.includes('withdraw') || kind.includes('cash out') || kind.includes('cashout')
  const isDeposit = kind.includes('deposit')
  if (!isPayout && !isWithdrawal && !isDeposit) return null

  const rawCurrency = String(row.currency ?? row.currency_code ?? row.amount_currency ?? '')
    .trim()
    .toUpperCase()
  const currency = ['USDT', 'USD', '$'].includes(rawCurrency) ? 'USDT' : ''
  if (!currency) return null

  const alias = row.display_name ?? row.displayName ?? row.alias ?? row.public_name ?? row.name
  const createdAt = timestampFrom(row.created_at ?? row.createdAt ?? row.timestamp ?? row.date) || Date.now()
  const amount = Number(String(row.amount ?? row.value ?? row.total_amount ?? 0).replace(/,/g, ''))

  return {
    id: String(row.id ?? row.event_id ?? `live-${index}-${createdAt}`),
    displayName: maskName(typeof alias === 'string' && alias.trim() ? alias.trim() : 'Member'),
    type: isPayout ? 'Payout' : isWithdrawal ? 'Withdrawal' : 'Deposit',
    amount: Number.isFinite(amount) ? Math.abs(amount) : 0,
    currency,
    createdAt,
  }
}

function money(value: number, currency: string, showCents = false) {
  const formatted = value.toLocaleString('en-US', showCents ? { minimumFractionDigits: 2, maximumFractionDigits: 2 } : undefined)
  return `${formatted} ${currency}`
}

function relativeTime(ts: number, now: number) {
  const sec = Math.max(0, Math.floor((now - ts) / 1000))
  if (sec < 45) return 'just now'
  if (sec < 90) return '1 min ago'
  const min = Math.floor(sec / 60)
  if (min < 60) return `${min} min ago`
  const hr = Math.floor(min / 60)
  if (hr < 24) return hr === 1 ? '1 hr ago' : `${hr} hrs ago`
  const day = Math.floor(hr / 24)
  if (day < 7) return day === 1 ? '1 day ago' : `${day} days ago`
  if (day < 30) {
    const week = Math.floor(day / 7)
    return week === 1 ? '1 week ago' : `${week} weeks ago`
  }
  const month = Math.floor(day / 30)
  if (month < 12) return month === 1 ? '1 month ago' : `${month} months ago`
  const year = Math.floor(day / 365)
  return year === 1 ? '1 year ago' : `${year} years ago`
}

function verb(type: ActivityKind) {
  if (type === 'Withdrawal') return 'withdrew'
  if (type === 'Deposit') return 'deposited'
  return 'received'
}

function directionIcon(type: ActivityKind, size: number) {
  return type === 'Withdrawal'
    ? <ArrowUpRight size={size} aria-hidden="true" />
    : <ArrowDownLeft size={size} aria-hidden="true" />
}

const SAMPLE_NAMES = [
  'Chidi Okeke',
  'Amina Bello',
  'Tunde Adeyemi',
  'Ngozi Eze',
  'Ibrahim Musa',
  'Fatima Yusuf',
  'Kwame Asante',
  'Zainab Lawal',
  'Emeka Obi',
  'Amaka Nwosu',
  'Yusuf Abdullahi',
  'Chioma Okoro',
  'Segun Bakare',
  'Hadiza Suleiman',
  'Kofi Mensah',
  'Blessing Okonkwo',
  'Olumide Fashola',
  'Aisha Mohammed',
  'Chukwuma Ike',
  'Funke Adebayo',
  'Sani Garba',
  'Ifeoma Uche',
  'Daniel Boateng',
  'Maryam Abubakar',
  'Gbenga Alabi',
  'Patience Etim',
  'Abdul Rahman',
  'Nneka Chukwu',
  'Joseph Atta',
  'Rashida Owusu',
  'Samuel Osei',
  'Halima Bello',
  'Obinna Nnamdi',
  'Efe Oghenekaro',
  'Nana Adjei',
  'Tobi Aluko',
  'Safiya Bello',
  'Chinedu Eze',
  'Adaeze Okafor',
  'Mubarak Sani',
  'Esi Agyeman',
  'Kelechi Umeh',
  'Zara Ibrahim',
  'Bola Ajayi',
  'Yaa Mensah',
  'Peter Danjuma',
  'Rukayat Ojo',
  'Selorm Agbeko',
]

const SAMPLE_AMOUNTS = [
  10, 15, 20, 25, 30, 35, 40, 45, 50, 60, 75, 80, 90, 100, 120, 150, 180, 200, 220, 250, 275, 300, 350, 400, 450, 500,
  550, 600, 650, 700, 750, 800, 900, 1_000, 1_100, 1_250, 1_350, 1_500, 1_750, 2_000, 2_200, 2_500, 2_750, 3_000,
  3_500, 4_000, 4_500, 5_000, 6_000, 7_500, 10_000, 12_500, 15_000,
]

const SAMPLE_KINDS: ActivityKind[] = [
  'Payout',
  'Deposit',
  'Payout',
  'Withdrawal',
  'Payout',
  'Deposit',
  'Withdrawal',
  'Payout',
  'Deposit',
  'Payout',
  'Withdrawal',
  'Deposit',
]

// Mix recent, day-scale and week-scale activity so the first screen shows variety.
const MINUTE = 60
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR
const WEEK = 7 * DAY
const SAMPLE_AGES = [
  18,
  55,
  95,
  150,
  4 * MINUTE,
  8 * MINUTE,
  15 * MINUTE,
  22 * MINUTE,
  35 * MINUTE,
  48 * MINUTE,
  70 * MINUTE,
  2 * HOUR,
  3 * HOUR,
  5 * HOUR,
  7 * HOUR,
  9 * HOUR,
  12 * HOUR,
  16 * HOUR,
  20 * HOUR,
  23 * HOUR,
  DAY,
  36 * HOUR,
  2 * DAY,
  3 * DAY,
  4 * DAY,
  5 * DAY,
  6 * DAY,
  8 * DAY,
  10 * DAY,
  12 * DAY,
  2 * WEEK,
  18 * DAY,
  3 * WEEK,
  25 * DAY,
  30 * DAY,
  5 * WEEK,
  6 * WEEK,
  8 * WEEK,
  10 * WEEK,
  12 * WEEK,
]

function sampleActivity(now: number): ActivityItem[] {
  return Array.from({ length: SAMPLE_AGES.length }, (_, index) => ({
    id: `sample-${index}`,
    displayName: maskName(SAMPLE_NAMES[index % SAMPLE_NAMES.length] ?? 'Member'),
    type: SAMPLE_KINDS[index % SAMPLE_KINDS.length] ?? 'Payout',
    amount: SAMPLE_AMOUNTS[(index * 3 + 1) % SAMPLE_AMOUNTS.length] ?? 50_000,
    currency: 'USDT',
    createdAt: now - (SAMPLE_AGES[index] ?? 86_400) * 1000,
  }))
}

function repeatToFill(items: ActivityItem[]): ActivityItem[] {
  if (!items.length) return []
  const out: ActivityItem[] = []
  while (out.length < MIN_MARQUEE_ITEMS) out.push(...items)
  return out
}

function typeTone(type: ActivityKind) {
  if (type === 'Withdrawal') return 'text-[#ffd38a] bg-[#3a2c1c]'
  if (type === 'Deposit') return 'text-[#9ed7f2] bg-[#12303a]'
  return 'text-[#e7d3a1] bg-[#3b3020]'
}

function memberTypeTone(type: ActivityKind) {
  if (type === 'Withdrawal') return 'text-[#ffd38a] bg-[#3a2c1c]'
  if (type === 'Deposit') return 'text-[#9ed7f2] bg-[#12303a]'
  return 'text-[#b9f47f] bg-[#183e31]'
}

function MemberActivityCard({ item, now, showCents = false }: { item: ActivityItem; now: number; showCents?: boolean }) {
  return (
    <article className="soft-3d-dark w-[300px] shrink-0 rounded-xl border border-white/10 px-3.5 py-3">
      <div className="flex items-center justify-between gap-2">
        <span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[9px] font-bold uppercase tracking-[.12em] ${memberTypeTone(item.type)}`}>
          {directionIcon(item.type, 11)}
          {item.type}
        </span>
        <time dateTime={new Date(item.createdAt).toISOString()} title={new Date(item.createdAt).toLocaleString()} className="text-[10px] font-medium text-[#91b0a2]">
          {relativeTime(item.createdAt, now)}
        </time>
      </div>
      <p className="mt-2 truncate text-sm text-[#91b0a2]">
        <span className="font-semibold text-[#edf7f1]">{item.displayName}</span> {verb(item.type)}
      </p>
      <p className="mt-1 text-2xl font-semibold leading-none tabular-nums text-[#b9f47f]">{money(item.amount, item.currency, showCents)}</p>
    </article>
  )
}

function ActivityCard({ item, now, showCents = false }: { item: ActivityItem; now: number; showCents?: boolean }) {
  return (
    <article className="soft-3d-dark w-[224px] shrink-0 rounded-2xl border border-white/10 p-3.5">
      <div className="flex items-center justify-between gap-2">
        <span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-[9px] font-bold uppercase tracking-[.12em] ${typeTone(item.type)}`}>
          {directionIcon(item.type, 11)}
          {item.type}
        </span>
        <time dateTime={new Date(item.createdAt).toISOString()} title={new Date(item.createdAt).toLocaleString()} className="text-[10px] font-medium text-[#789589]">
          {relativeTime(item.createdAt, now)}
        </time>
      </div>
      <p className="mt-2 truncate text-sm font-semibold text-[#EDF5F0]">{item.displayName}</p>
      <p className="mt-1 text-xl font-semibold tabular-nums text-[#C7A566]">{money(item.amount, item.currency, showCents)}</p>
    </article>
  )
}

export function ActivityTicker({ variant = 'landing' }: ActivityTickerProps) {
  const isMember = variant === 'member'
  const isHeader = variant === 'header' || variant === 'memberHeader'
  const [mounted, setMounted] = useState(false)
  const [now, setNow] = useState(() => Date.now())
  const [sampleAnchor] = useState(() => Date.now())
  const sampleItems = useMemo(() => sampleActivity(sampleAnchor), [sampleAnchor])

  useEffect(() => {
    setMounted(true)
  }, [])

  const { data: liveItems = [], mutate: refreshActivity } = useSWR<ActivityItem[]>(
    'public-usdt-activity-feed',
    async () => {
      try {
        const response = await xanoRequest<any>('/api:ledger-api/activity/feed', { method: 'GET' })
        return rowsFrom(response)
          .filter((row) => row.is_sample !== true && row.isSample !== true && row.is_demo !== true)
          .map(parseActivity)
          .filter((item): item is ActivityItem => item !== null)
          .filter(meetsDisplayFloor)
          .sort((a, b) => b.createdAt - a.createdAt)
      } catch {
        return []
      }
    },
    { ...antiThrottleSwrConfig, refreshInterval: 120_000, revalidateOnFocus: false, revalidateOnMount: false },
  )

  useEffect(() => {
    const timer = window.setTimeout(() => { void refreshActivity() }, 6_000)
    return () => window.clearTimeout(timer)
  }, [refreshActivity])

  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 12_000)
    return () => clearInterval(tick)
  }, [])

  const usingLive = liveItems.length > 0
  const headerLiveItems = useMemo(
    () => liveItems.filter((item) => item.type !== 'Deposit').slice(0, 12),
    [liveItems],
  )
  // A single live row repeats into a stuck-looking marquee; wait for a few real events.
  const headerUsingLive = headerLiveItems.length >= 3
  const showSample = !usingLive
  const items = useMemo(() => {
    if (isHeader) {
      const source = headerUsingLive ? headerLiveItems : sampleItems
      return source.filter((item) => item.type !== 'Deposit')
    }
    return usingLive ? liveItems.slice(0, MAX_LIVE) : showSample ? sampleItems : []
  }, [headerLiveItems, headerUsingLive, isHeader, liveItems, sampleItems, showSample, usingLive])
  const half = useMemo(() => repeatToFill(items), [items])

  if (isHeader) {
    return (
      <div
        className="relative z-0 overflow-hidden border-t border-white/10 bg-[#06130F]/95 py-2 backdrop-blur-md"
        aria-label="Recent withdrawals and payouts"
      >
        <div className="flex items-center gap-3 pl-3">
          {headerUsingLive && (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[#B9F47F]/25 bg-[#06130F]/95 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[.12em] text-[#D9FFB2]">
              <span className="size-1.5 animate-pulse rounded-full bg-[#B9F47F]" aria-hidden="true" />
              Live
            </span>
          )}
          <div className={`relative min-w-0 flex-1 overflow-hidden activity-marquee-mask ${headerUsingLive ? 'border-l border-white/10 pl-3' : ''}`}>
            {mounted ? (
              <div className="activity-marquee flex w-max" style={{ animationDuration: `${Math.max(32, half.length * 3.2)}s` }}>
                {[0, 1].map((copy) => (
                  <div key={copy} className="flex shrink-0 items-center gap-6 pr-6" aria-hidden={copy === 1 ? true : undefined}>
                    {half.map((item, index) => (
                      <span key={`${item.id}-header-${copy}-${index}`} className="inline-flex items-center gap-1.5 whitespace-nowrap text-[11px] text-[#91b0a2]">
                        {directionIcon(item.type, 12)}
                        <span className="font-semibold text-[#EDF5F0]">{item.displayName}</span>
                        <span className="text-[#91b0a2]">{verb(item.type)}</span>
                        <span className="font-semibold text-[#C7A566]">{money(item.amount, item.currency, headerUsingLive)}</span>
                        <span className="text-[#789589]">· {relativeTime(item.createdAt, now)}</span>
                      </span>
                    ))}
                  </div>
                ))}
              </div>
            ) : (
              <div className="h-4 w-full animate-pulse rounded bg-[#12342d]" />
            )}
          </div>
        </div>
      </div>
    )
  }

  return (
    <section
      aria-label="USDT activity"
      className="soft-3d-dark rounded-2xl border border-white/10 p-4 sm:p-5"
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <div>
          <p
            className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.18em] text-[#C7A566]"
          >
            <Activity size={12} aria-hidden="true" />
            USDT activity
          </p>
          <h2 className="mt-0.5 text-base font-semibold sm:text-lg text-[#EDF5F0]">
            USDT payouts · deposits · withdrawals
          </h2>
        </div>
        {usingLive && (
          <span
            role="status"
            className="inline-flex items-center gap-1.5 rounded-full border border-[#C7A566]/25 bg-[#C7A566]/10 px-2.5 py-1 text-[10px] font-semibold text-[#E7D3A1]"
          >
            <span className="size-1.5 animate-pulse rounded-full bg-[#B9F47F]" aria-hidden="true" />
            Live
          </span>
        )}
      </div>

      {isMember ? (
        <div className="relative mt-3 overflow-hidden activity-marquee-mask" aria-live="polite" aria-relevant="additions">
          {mounted ? (
            <div className="activity-marquee flex w-max gap-2" style={{ animationDuration: `${Math.max(30, half.length * 3.4)}s` }}>
              {[0, 1].map((copy) => (
                <div key={copy} className="flex shrink-0 gap-2 pr-2" aria-hidden={copy === 1 ? true : undefined}>
                  {half.map((item, index) => (
                    <MemberActivityCard key={`${item.id}-member-${copy}-${index}`} item={item} now={now} showCents={usingLive} />
                  ))}
                </div>
              ))}
            </div>
          ) : (
            <div className="flex gap-2">
              {[0, 1, 2].map((index) => (
                <div key={index} className="h-[100px] w-[300px] shrink-0 animate-pulse rounded-xl bg-[#12342d]" />
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="relative mt-4 overflow-x-auto pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden activity-marquee-mask">
          {mounted ? (
            <div
              className="activity-marquee flex w-max"
              style={{ animationDuration: `${Math.max(36, half.length * 4)}s` }}
            >
              <div className="flex shrink-0 gap-3 pr-3">
                {half.map((item, index) => (
                  <ActivityCard key={`${item.id}-a-${index}`} item={item} now={now} showCents={usingLive} />
                ))}
              </div>
              <div className="flex shrink-0 gap-3 pr-3" aria-hidden="true">
                {half.map((item, index) => (
                  <ActivityCard key={`${item.id}-b-${index}`} item={item} now={now} showCents={usingLive} />
                ))}
              </div>
            </div>
          ) : (
            <div className="flex gap-3">
              {[0, 1, 2].map((index) => (
                <div key={index} className="h-[112px] w-[224px] shrink-0 animate-pulse rounded-2xl bg-[#12342d]" />
              ))}
            </div>
          )}
        </div>
      )}

    </section>
  )
}

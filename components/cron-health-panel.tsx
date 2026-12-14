'use client'

import useSWR from 'swr'
import { Clock3, RefreshCw } from 'lucide-react'
import { getCronHealth, type CronHealthResponse } from '@/lib/cron-health-api'

const statusClass = (status?: string) => {
  if (status === 'success') return 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200'
  if (status === 'error') return 'border-red-400/30 bg-red-400/10 text-red-200'
  if (status === 'skipped') return 'border-amber-400/30 bg-amber-400/10 text-amber-200'
  return 'border-slate-700 bg-slate-800/60 text-slate-300'
}

const dateTime = (value?: string | null) => {
  if (!value) return '—'
  const parsed = Date.parse(value)
  return Number.isFinite(parsed) ? new Date(parsed).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' }) : value
}

const relative = (value?: string | null) => {
  if (!value) return ''
  const parsed = Date.parse(value)
  if (!Number.isFinite(parsed)) return ''
  const minutes = Math.max(0, Math.round((Date.now() - parsed) / 60_000))
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours} hr ago`
  return `${Math.round(hours / 24)} days ago`
}

export function CronHealthPanel({
  job,
  title,
  schedule,
}: {
  job: string
  title: string
  schedule: string
}) {
  const { data, error, isLoading, mutate } = useSWR<CronHealthResponse>('admin-cron-health', getCronHealth, {
    refreshInterval: 60_000,
    revalidateOnFocus: false,
  })
  const heartbeat = data?.jobs?.[job] ?? null

  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900/50 p-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-[9px] font-bold uppercase tracking-[.18em] text-emerald-300">Scheduled run</p>
          <h3 className="mt-1 text-sm font-semibold text-white">{title}</h3>
          <p className="mt-1 text-xs text-slate-500">{schedule}</p>
        </div>
        <div className="flex items-center gap-2">
          <span className={`rounded-full border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[.08em] ${statusClass(heartbeat?.status)}`}>
            {heartbeat?.status ?? (isLoading ? 'Loading' : 'No run recorded')}
          </span>
          <button
            type="button"
            onClick={() => void mutate()}
            aria-label={`Refresh ${title} heartbeat`}
            className="rounded-lg border border-slate-700 p-2 text-slate-300"
          >
            <RefreshCw size={13} aria-hidden="true" />
          </button>
        </div>
      </div>

      {error && <p role="alert" className="mt-3 text-xs text-red-300">{error.message}</p>}
      {heartbeat ? (
        <div className="mt-3 grid gap-2 sm:grid-cols-3">
          <div className="rounded-xl border border-slate-800 bg-slate-950/50 px-3 py-2">
            <p className="text-[9px] font-bold uppercase tracking-[.12em] text-slate-500">Last run</p>
            <p className="mt-1 text-xs font-semibold text-slate-200">{dateTime(heartbeat.finished_at)}</p>
            <p className="mt-0.5 text-[10px] text-slate-500">{relative(heartbeat.finished_at)}</p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/50 px-3 py-2">
            <p className="text-[9px] font-bold uppercase tracking-[.12em] text-slate-500">Processed</p>
            <p className="mt-1 text-xs font-semibold text-slate-200">{heartbeat.processed.toLocaleString('en-US')}</p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/50 px-3 py-2">
            <p className="text-[9px] font-bold uppercase tracking-[.12em] text-slate-500">Duration</p>
            <p className="mt-1 text-xs font-semibold text-slate-200">{Math.max(0, heartbeat.duration_ms / 1000).toFixed(1)}s</p>
          </div>
        </div>
      ) : (
        <p className="mt-3 flex items-center gap-2 text-xs text-slate-500">
          <Clock3 size={14} aria-hidden="true" />
          {isLoading ? 'Loading the latest heartbeat…' : 'The next scheduled run will record a heartbeat here.'}
        </p>
      )}
      {heartbeat?.message && <p className="mt-3 rounded-lg border border-slate-800 bg-slate-950/50 px-3 py-2 text-[11px] leading-5 text-slate-400">{heartbeat.message}</p>}
    </section>
  )
}

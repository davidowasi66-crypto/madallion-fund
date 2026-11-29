import Link from 'next/link'
import { LockKeyhole } from 'lucide-react'
import { planDailyRate, planIsPaused, type Plan } from '@/lib/investment-api'
import { PlanSubscribe } from '@/components/plan-subscribe'
import { planTheme, planThemeStyle } from '@/lib/plan-theme'

const money = (value: number) => `₦${value.toLocaleString('en-NG')}`

export function PlanCard({ plan }: { plan: Plan }) {
  const soldOut = plan.sold_out === true || plan.availability_status === 'sold_out'
  const paused = planIsPaused(plan)
  const unavailable = soldOut || paused
  const limits = plan.soft_limits ?? []
  const theme = planTheme(plan)

  return (
    <article
      className={`plan-card group motion-safe-lift relative overflow-hidden rounded-3xl border p-6 sm:p-7 ${soldOut ? 'opacity-55' : ''}`}
      style={planThemeStyle(theme)}
    >
      <div className="plan-glow pointer-events-none absolute -right-14 -top-16 size-44 rounded-full blur-3xl" aria-hidden="true" />
      {soldOut && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute left-1/2 top-1/2 z-10 -translate-x-1/2 -translate-y-1/2 rotate-[-14deg] whitespace-nowrap border-[3px] border-[#e26f5f] px-5 py-2 text-4xl font-black tracking-[.18em] text-[#d75e4f] opacity-[.12] sm:text-5xl"
        >
          CLOSED
        </span>
      )}

      <div className="relative z-0">
        <div className="flex items-center justify-between gap-3">
          <p className="plan-accent text-sm font-semibold">{plan.name}</p>
          {unavailable && (
            <span className="plan-inset plan-muted inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[.12em]">
              <LockKeyhole size={12} aria-hidden="true" /> {soldOut ? 'Closed' : 'Paused'}
            </span>
          )}
          {plan.featured && !unavailable && (
            <span className="plan-accent rounded-full border px-2.5 py-1 text-[9px] font-bold uppercase tracking-[.14em]" style={{ borderColor: 'var(--plan-accent)' }}>
              Featured
            </span>
          )}
        </div>

        <h2 className="cinematic-display mt-8 text-4xl font-semibold tracking-[-.05em]">
          {planDailyRate(plan).toFixed(2)}% <span className="plan-muted text-base font-medium tracking-normal">daily</span>
        </h2>
        <p className="plan-muted mt-3 min-h-12 text-sm leading-6">
          {plan.description ?? 'A transparent plan for intentional growth.'}
        </p>

        <dl className="plan-rule mt-8 space-y-4 border-t pt-6 text-sm">
          <div className="flex justify-between gap-4">
            <dt className="plan-muted">Duration</dt>
            <dd className="font-semibold">{plan.duration_days} days</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="plan-muted">Investment range</dt>
            <dd className="text-right font-semibold">
              {plan.min_amount ? money(Number(plan.min_amount)) : 'Minimum not specified'}
              {plan.max_amount ? ` – ${money(Number(plan.max_amount))}` : ' · no maximum specified'}
            </dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="plan-muted">Lock period</dt>
            <dd className="font-semibold">{plan.lock_period_days ?? plan.duration_days} days</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="plan-muted">Payout cadence</dt>
            <dd className="font-semibold capitalize">
              {plan.payout_cadence?.replaceAll('_', ' ') ?? 'Plan terms not provided'}
            </dd>
          </div>
        </dl>
        {plan.max_amount ? (
          <p className="plan-muted mt-3 text-[10px] leading-4">
            Positions that grow past {money(Number(plan.max_amount))} are reviewed for the next active tier automatically.
          </p>
        ) : null}

        {(() => {
          const capacityPercent = plan.capacity_percent != null
            ? Math.min(100, Math.max(0, Number(plan.capacity_percent)))
            : plan.capacity && plan.capacity_used != null
              ? Math.min(100, Math.max(0, (Number(plan.capacity_used) / Number(plan.capacity)) * 100))
              : null
          if (capacityPercent == null || !Number.isFinite(capacityPercent)) return null
          return (
            <section className="plan-rule mt-6 border-t pt-5" aria-label={`${plan.name} capacity`}>
              <div className="flex justify-between text-xs">
                <span className="font-semibold">Plan capacity</span>
                <span className="plan-muted">{Math.round(capacityPercent)}% allocated</span>
              </div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-label={`${plan.name} capacity allocated`} aria-valuenow={Math.round(capacityPercent)} aria-valuemin={0} aria-valuemax={100}>
                <div className="h-full rounded-full bg-[var(--plan-accent)] transition-[width]" style={{ width: `${capacityPercent}%` }} />
              </div>
            </section>
          )
        })()}

        {limits.length > 0 && (
          <section className="plan-rule mt-6 border-t pt-5" aria-label={`${plan.name} usage limits`}>
            <p className="plan-muted text-[10px] font-bold uppercase tracking-[.16em]">Included limits</p>
            <ul className="mt-3 flex flex-col gap-3">
              {limits.map((limit) => {
                const usage = typeof limit.used === 'number' ? Math.max(0, limit.used) : null
                const percent = usage === null || limit.limit <= 0 ? null : Math.min(100, Math.round((usage / limit.limit) * 100))
                return (
                  <li key={limit.key}>
                    <div className="flex items-center justify-between gap-3 text-xs">
                      <span className="plan-muted">{limit.label}</span>
                      <span className="font-semibold">
                        {usage === null ? `${limit.limit.toLocaleString('en-NG')} ${limit.unit ?? ''}` : `${usage.toLocaleString('en-NG')} / ${limit.limit.toLocaleString('en-NG')}`}
                      </span>
                    </div>
                    {percent !== null && (
                      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-label={`${limit.label} usage`} aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
                        <div className="h-full rounded-full bg-[var(--plan-accent)] transition-[width]" style={{ width: `${percent}%` }} />
                      </div>
                    )}
                  </li>
                )
              })}
            </ul>
            <p className="plan-muted mt-3 text-[11px] leading-5">Approaching a limit? <Link href="/plans#catalogue" className="plan-accent font-semibold underline underline-offset-2">Compare investment plans</Link> to find more room.</p>
          </section>
        )}

        {unavailable ? (
          <button
            type="button"
            disabled
            className="plan-inset plan-muted mt-8 flex min-h-12 w-full cursor-not-allowed items-center justify-center gap-2 rounded-xl border px-4 py-3 text-sm font-semibold"
          >
            {soldOut ? 'Currently closed' : 'Temporarily paused'}
          </button>
        ) : (
          <PlanSubscribe plan={plan} variant="plan" />
        )}
      </div>
    </article>
  )
}

'use client'

import useSWR from 'swr'
import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { getPlans, planDailyRate, PLANS_KEY, type Plan } from '@/lib/investment-api'
import { planDepositHref } from '@/lib/plan-links'
import { planTheme, planThemeStyle } from '@/lib/plan-theme'
import { MIN_PLAN_NGN } from '@/lib/program-limits'

const money = (value: number) => `${Math.round(value).toLocaleString('en-NG')} USDT`
const PREVIEW_PLAN_COUNT = 4

export function PlanCalculator({ plans: plansProp, sourceNote }: { plans?: Plan[]; sourceNote?: string }) {
  const { data: catalogue } = useSWR(PLANS_KEY, getPlans)
  const plans = plansProp?.length ? plansProp : catalogue?.plans ?? []
  const [amount, setAmount] = useState(MIN_PLAN_NGN)
  const [selected, setSelected] = useState(0)
  const [reinvest, setReinvest] = useState(false)
  const [terms, setTerms] = useState(2)
  const [showAllPlans, setShowAllPlans] = useState(false)
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([])
  const pendingFocus = useRef(false)

  useEffect(() => {
    setSelected((current) => Math.min(current, Math.max(0, plans.length - 1)))
  }, [plans.length])

  const plan = plans[selected] ?? plans[0]
  const theme = planTheme(plan)
  const daily = planDailyRate(plan)
  const days = Math.max(0, Number(plan?.duration_days ?? 0))
  const minimum = Math.max(MIN_PLAN_NGN, Number(plan?.min_amount ?? MIN_PLAN_NGN))
  const maximum = Math.max(minimum + 1, Number(plan?.max_amount ?? 5_000_000))
  const amountIsValid = Number.isFinite(amount) && amount >= minimum && amount <= maximum
  const hiddenPlanCount = Math.max(0, plans.length - PREVIEW_PLAN_COUNT)

  useEffect(() => {
    if (!plan) return
    setAmount((current) => Math.min(maximum, Math.max(minimum, current || minimum)))
  }, [plan?.id, minimum, maximum])

  useEffect(() => {
    if (!pendingFocus.current) return
    pendingFocus.current = false
    optionRefs.current[selected]?.focus()
  }, [selected])

  const reinvestTerms = reinvest ? terms : 1
  const effectiveDays = days * reinvestTerms
  const termInterest = amountIsValid ? amount * (daily / 100) * effectiveDays : 0
  const totalValue = amountIsValid ? amount + termInterest : 0
  const termPercent = daily * effectiveDays
  const dayGrowth = daily / 100
  const weekGrowth = dayGrowth * 7
  const monthGrowth = dayGrowth * 30
  const maturity = useMemo(() => {
    const date = new Date()
    date.setDate(date.getDate() + effectiveDays)
    return date.toLocaleDateString('en-NG', { day: 'numeric', month: 'short', year: 'numeric' })
  }, [effectiveDays])
  const principalReturned = plan?.principal_returned !== false
  const cadence = String(plan?.payout_cadence ?? '').toLowerCase()
  const upfrontPayout = cadence.includes('upfront')
  const dailyPayout = cadence === 'daily'
  const payoutScheduleKnown = cadence.length > 0
  const payoutTotal = upfrontPayout ? termInterest : principalReturned ? totalValue : termInterest
  const totalLabel = upfrontPayout
    ? 'Interest credited to your wallet upfront'
    : principalReturned
      ? 'Illustrative total at maturity'
      : 'Illustrative income'
  const firstCreditLabel = upfrontPayout
    ? 'Interest payout'
    : !payoutScheduleKnown
      ? 'Payout schedule'
      : dailyPayout
        ? 'First credit'
        : 'At maturity'
  const openDate = useMemo(() => new Date(), [])
  const firstCredit = useMemo(() => {
    const date = new Date(openDate)
    date.setDate(date.getDate() + 1)
    return date.toLocaleDateString('en-NG', { day: 'numeric', month: 'short', year: 'numeric' })
  }, [openDate])
  const openedLabel = openDate.toLocaleDateString('en-NG', { day: 'numeric', month: 'short', year: 'numeric' })
  const firstCreditValue = upfrontPayout
    ? 'At investment start'
    : !payoutScheduleKnown
      ? 'Per plan terms'
      : dailyPayout
        ? firstCredit
        : maturity

  function choosePlan(index: number) {
    const nextPlan = plans[index]
    const nextMinimum = Math.max(MIN_PLAN_NGN, Number(nextPlan?.min_amount ?? MIN_PLAN_NGN))
    const nextMaximum = Math.max(nextMinimum + 1, Number(nextPlan?.max_amount ?? 5_000_000))
    setSelected(index)
    setAmount((current) => Math.min(nextMaximum, Math.max(nextMinimum, current || nextMinimum)))
    pendingFocus.current = true
  }

  function handlePlanKey(event: React.KeyboardEvent<HTMLDivElement>) {
    if (!plans.length) return
    const last = plans.length - 1
    let next = selected
    if (event.key === 'ArrowDown' || event.key === 'ArrowRight') next = Math.min(last, selected + 1)
    else if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') next = Math.max(0, selected - 1)
    else if (event.key === 'Home') next = 0
    else if (event.key === 'End') next = last
    else return
    event.preventDefault()
    if (next !== selected) choosePlan(next)
  }

  return (
    <section className="plan-card relative overflow-hidden rounded-[2rem] border" style={planThemeStyle(theme)} aria-labelledby="plan-calculator-title">
      <div className="plan-glow pointer-events-none absolute -right-20 -top-24 size-64 rounded-full blur-3xl" aria-hidden="true" />
      <div className="plan-rule relative border-b p-5 sm:p-8">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="plan-accent text-[10px] font-bold uppercase tracking-[.2em]">Plan calculator</p>
            <h2 id="plan-calculator-title" className="cinematic-display mt-2 text-3xl font-semibold tracking-[-.05em] sm:text-4xl">
              Choose a plan, see what it pays.
            </h2>
            <p className="plan-muted mt-2 max-w-2xl text-sm leading-6">
              Pick a plan category and set the principal to see simple interest on the plan&apos;s daily rate. Figures are
              illustrative until the live plan and ledger confirm them.
            </p>
          </div>
          <span className="plan-inset plan-muted inline-flex w-fit items-center gap-2 rounded-full border px-3 py-1.5 text-[10px] font-bold uppercase tracking-[.16em]">
            <span className="size-1.5 rounded-full bg-[var(--plan-accent)]" aria-hidden="true" />
            {plan ? `${plans.length} tiers · ${plan.name}` : 'Catalogue loading'}
          </span>
        </div>
      </div>

      <div className="relative grid lg:grid-cols-[1.05fr_.95fr]">
        <div className="p-5 sm:p-7 lg:p-8">
          <div className="flex items-baseline justify-between gap-3">
            <p className="plan-muted text-[11px] font-bold uppercase tracking-[.14em]">Plan category</p>
            {plans.length > 0 && (
              <p className="plan-muted text-[11px]">{selected + 1} of {plans.length}</p>
            )}
          </div>
          <div
            id="calculator-plans"
            className="mt-3 flex flex-col gap-2"
            role="radiogroup"
            aria-label="Investment plans"
            onKeyDown={handlePlanKey}
          >
            {plans.length === 0 && (
              <p className="plan-inset plan-muted rounded-2xl border px-4 py-6 text-sm">
                Plans will show here when the catalogue is available.
              </p>
            )}
            {plans.map((item, index) => {
              if (!showAllPlans && index >= PREVIEW_PLAN_COUNT && index !== selected) return null
              const rate = planDailyRate(item)
              const span = Math.max(0, Number(item.duration_days ?? 0))
              const active = index === selected
              return (
                <button
                  key={item.id ?? index}
                  ref={(element) => { optionRefs.current[index] = element }}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  tabIndex={active ? 0 : -1}
                  onClick={() => choosePlan(index)}
                  className={`flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-left transition ${active ? 'shadow-[0_10px_24px_rgba(0,0,0,.18)]' : 'plan-inset plan-muted hover:border-white/20'}`}
                  style={active ? { backgroundColor: theme.accent, borderColor: theme.accent, color: theme.accentContrast } : undefined}
                >
                  <span>
                    <span className="block text-sm font-semibold">{item.name}</span>
                    <span className="mt-0.5 block text-xs" style={{ color: active ? theme.accentContrast : undefined, opacity: active ? .72 : 1 }}>
                      {span} days · {money(Number(item.min_amount ?? 0))} – {money(Number(item.max_amount ?? 0))}
                    </span>
                  </span>
                  <span className="text-right">
                    <span className="block text-sm font-bold tabular-nums" style={{ color: active ? theme.accentContrast : undefined }}>
                      {rate.toFixed(2)}% / day
                    </span>
                    <span className="block text-[11px]" style={{ color: active ? theme.accentContrast : undefined, opacity: active ? .72 : 1 }}>
                      +{(rate * span).toFixed(1)}% over the term
                    </span>
                  </span>
                </button>
              )
            })}
          </div>
          {hiddenPlanCount > 0 && (
            <div className="mt-3 flex justify-center">
              <button
                type="button"
                onClick={() => setShowAllPlans((current) => !current)}
                aria-expanded={showAllPlans}
                aria-controls="calculator-plans"
                className="plan-inset plan-muted inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 text-[11px] font-semibold"
              >
                {showAllPlans ? 'Show fewer plans' : `Show all ${plans.length} plans`}
                <ChevronDown size={13} aria-hidden="true" className={`transition-transform ${showAllPlans ? 'rotate-180' : ''}`} />
              </button>
            </div>
          )}

          {plan && (
            <div className="mt-5">
              <label className="plan-muted text-sm font-medium" htmlFor="plan-amount">
                Deposit amount
                <div className="plan-inset mt-2 flex min-h-12 items-center rounded-xl border px-3 focus-within:ring-2 focus-within:ring-[var(--plan-accent)]/30">
                  <span className="mr-2 text-sm font-semibold" style={{ color: theme.muted }}>USDT</span>
                  <input
                    id="plan-amount"
                    type="number"
                    inputMode="numeric"
                    min={minimum}
                    max={maximum}
                    step={10_000}
                    value={Number.isFinite(amount) ? amount : ''}
                    onChange={(event) => setAmount(event.target.value === '' ? 0 : Number(event.target.value))}
                    className="min-w-0 w-full bg-transparent py-2 text-base font-semibold outline-none"
                    style={{ color: theme.text }}
                    aria-describedby="calculator-range"
                  />
                </div>
              </label>
              <span id="calculator-range" className="plan-muted mt-1.5 block text-xs">
                Min {money(minimum)} · Max {money(maximum)}
              </span>
              <input
                type="range"
                min={minimum}
                max={maximum}
                step={10_000}
                value={Math.min(maximum, Math.max(minimum, amount || minimum))}
                onChange={(event) => setAmount(Number(event.target.value))}
                aria-valuetext={money(Math.min(maximum, Math.max(minimum, amount || minimum)))}
                className="mt-3 h-2 w-full cursor-pointer"
                style={{ accentColor: theme.accent }}
                aria-label="Adjust deposit amount"
              />
              <div className="mt-3 flex flex-wrap gap-2">
                {[minimum, minimum * 2, minimum * 5, maximum]
                  .filter((value, index, values) => value > 0 && values.indexOf(value) === index)
                  .map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setAmount(Math.min(maximum, Math.max(minimum, preset)))}
                      className="plan-inset plan-muted rounded-full border px-3 py-1.5 text-[10px] font-semibold"
                    >
                      {money(preset)}
                    </button>
                  ))}
              </div>
              {!amountIsValid && (
                <p className="mt-3 text-xs font-medium text-rose-300" role="status">
                  Enter an amount between {money(minimum)} and {money(maximum)}.
                </p>
              )}
            </div>
          )}

          {!upfrontPayout && (
            <div className="plan-inset mt-5 rounded-2xl border p-4">
              <label className="flex items-center gap-3 text-sm font-semibold">
                <input
                  type="checkbox"
                  checked={reinvest}
                  onChange={(event) => setReinvest(event.target.checked)}
                  className="h-4 w-4"
                  style={{ accentColor: theme.accent }}
                />
                <span>Reinvest at maturity</span>
              </label>
              <p className="plan-muted mt-1 text-xs leading-5">
                Repeat the term back to back. Interest stays simple: it is earned on the principal for the full period,
                so nothing compounds.
              </p>
              {reinvest && (
                <label className="plan-muted mt-2 flex items-center justify-between gap-3 text-xs">
                  <span>Reinvest terms</span>
                  <select
                    value={terms}
                    onChange={(event) => setTerms(Number(event.target.value))}
                    className="plan-inset rounded-lg border px-2 py-1.5 text-xs outline-none"
                    style={{ color: theme.text }}
                  >
                    {[2, 3, 4, 5].map((value) => (
                      <option key={value} value={value}>{value} terms</option>
                    ))}
                  </select>
                </label>
              )}
            </div>
          )}
        </div>

        <div
          className="plan-rule relative flex flex-col justify-between gap-5 border-t p-5 sm:p-7 lg:border-l lg:border-t-0 lg:p-8"
          style={{ backgroundColor: theme.key === 'gold' ? 'rgba(255,255,255,.14)' : 'rgba(0,0,0,.18)' }}
        >
          <div>
            <p className="plan-accent text-[10px] font-bold uppercase tracking-[.16em]">What you receive</p>
            <p className="plan-muted mt-3 text-sm">
              {plan
                ? `${plan.name} · ${daily.toFixed(2)}% a day · ${effectiveDays} days${reinvest ? ` (${terms} terms)` : ''}`
                : 'Pick a plan'}
            </p>
            <p className="plan-muted mt-2 text-xs">{totalLabel}</p>
            <p className="cinematic-display mt-1 break-words text-4xl font-semibold tracking-[-.055em] sm:text-5xl">
              {amountIsValid && plan ? money(payoutTotal) : '—'}
            </p>
            <p className="plan-accent mt-1 text-xs font-semibold">
              {plan && amountIsValid
                ? upfrontPayout
                  ? `Estimated upfront interest (${termPercent.toFixed(2)}% simple)`
                  : `+${termPercent.toFixed(1)}% simple return${reinvest ? ' across the reinvested period' : ' over the term'}`
                : 'Estimate appears when the amount fits the plan.'}
            </p>
          </div>

          <dl className="grid grid-cols-2 gap-2">
            {[
              ['Per day', amountIsValid ? money(amount * dayGrowth) : '—'],
              ['Per week', amountIsValid ? money(amount * weekGrowth) : '—'],
              ['Per month', amountIsValid ? money(amount * monthGrowth) : '—'],
              [upfrontPayout ? 'Interest paid upfront' : 'Term income', amountIsValid ? money(termInterest) : '—'],
              ['Principal locked until maturity', amountIsValid ? money(amount) : '—'],
              [
                upfrontPayout ? 'Principal returned at maturity' : principalReturned ? 'Total at maturity' : 'Illustrative income',
                amountIsValid ? money(upfrontPayout ? amount : payoutTotal) : '—',
              ],
            ].map(([label, value]) => (
              <div key={label} className="plan-inset rounded-xl border px-3 py-2.5">
                <dt className="plan-muted text-[10px]">{label}</dt>
                <dd className="mt-1 text-sm font-semibold tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>

          <div className="grid grid-cols-3 gap-2 text-[10px] leading-4">
            <p><span className="plan-muted block">Plan opens</span>{openedLabel}</p>
            <p><span className="plan-muted block">{firstCreditLabel}</span>{firstCreditValue}</p>
            <p><span className="plan-muted block">Principal</span>{plan ? (principalReturned ? `Back ${maturity}` : 'Per plan terms') : '—'}</p>
          </div>

          <a
            href={plan && amountIsValid ? planDepositHref(plan, amount) : '/dashboard/wallet?mode=deposit'}
            className="plan-cta inline-flex min-h-12 items-center justify-center rounded-xl px-4 py-3 text-center text-sm font-semibold"
          >
            {plan && amountIsValid ? `Fund ${plan.name} with ${money(amount)}` : 'Open a funded account'}
          </a>
          <p className="plan-muted text-[10px] leading-5">
            Estimate only. For Bronze upfront payout, the interest estimate is paid to your wallet at investment start;
            the full principal stays locked until maturity. Interest is simple: the daily rate applies to the principal
            for the whole period, with no compounding. Actual crediting and maturity payout follow your ledger terms.{' '}
            {sourceNote ?? 'Figures follow the current plan catalogue.'}
          </p>
        </div>
      </div>
    </section>
  )
}

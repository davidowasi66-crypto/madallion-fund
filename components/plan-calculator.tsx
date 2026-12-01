'use client'

import useSWR from 'swr'
import { useEffect, useMemo, useState } from 'react'
import { getPlans, planDailyRate, PLANS_KEY, type Plan } from '@/lib/investment-api'
import { planDepositHref } from '@/lib/plan-links'
import { planTheme, planThemeStyle } from '@/lib/plan-theme'
import { MIN_PLAN_NGN } from '@/lib/program-limits'

const money = (value: number) => `₦${Math.round(value).toLocaleString('en-NG')}`

export function PlanCalculator({
  plans: plansProp,
  sourceNote,
}: {
  plans?: Plan[]
  sourceNote?: string
}) {
  const { data: catalogue } = useSWR(PLANS_KEY, getPlans)
  const plans = plansProp?.length ? plansProp : catalogue?.plans ?? []
  const [amount, setAmount] = useState(MIN_PLAN_NGN)
  const [selected, setSelected] = useState(0)
  const [compound, setCompound] = useState(true)
  const [frequency, setFrequency] = useState<'daily' | 'weekly' | 'monthly'>('daily')
  const [reinvest, setReinvest] = useState(false)
  const [terms, setTerms] = useState(2)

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
  useEffect(() => {
    if (!plan) return
    setAmount((current) => Math.min(maximum, Math.max(minimum, current || minimum)))
  }, [plan?.id, minimum, maximum])
  const periodDays = frequency === 'daily' ? 1 : frequency === 'weekly' ? 7 : 30
  const periods = days > 0 ? days / periodDays : 0
  const periodicRate = (daily / 100) * periodDays
  const termGrowth = compound ? Math.pow(1 + periodicRate, periods) : 1 + (daily / 100) * days
  const reinvestTerms = reinvest ? terms : 1
  const totalGrowth = Math.pow(termGrowth, reinvestTerms)
  const totalValue = amountIsValid ? amount * totalGrowth : 0
  const termInterest = amountIsValid ? totalValue - amount : 0
  const termPercent = totalGrowth > 0 ? (totalGrowth - 1) * 100 : 0
  const simpleTotal = amountIsValid ? amount * (1 + (daily / 100) * days * reinvestTerms) : 0
  const dailyCompoundTotal = amountIsValid ? amount * Math.pow(1 + daily / 100, days * reinvestTerms) : 0
  const upliftVsSimple = totalValue - simpleTotal
  const effectiveDays = days * reinvestTerms
  const maturity = useMemo(() => {
    const date = new Date()
    date.setDate(date.getDate() + effectiveDays)
    return date.toLocaleDateString('en-NG', { day: 'numeric', month: 'short', year: 'numeric' })
  }, [effectiveDays])
  const dayGrowth = compound ? Math.pow(1 + daily / 100, 1) - 1 : daily / 100
  const weekGrowth = compound ? Math.pow(1 + daily / 100, 7) - 1 : (daily / 100) * 7
  const monthGrowth = compound ? Math.pow(1 + daily / 100, 30) - 1 : (daily / 100) * 30
  const principalReturned = plan?.principal_returned !== false
  const cadence = String(plan?.payout_cadence ?? '').toLowerCase()
  const dailyPayout = cadence === 'daily'
  const payoutScheduleKnown = cadence.length > 0
  const payoutTotal = principalReturned ? totalValue : termInterest
  const totalLabel = principalReturned ? 'Illustrative total at maturity' : 'Illustrative income'
  const firstCreditLabel = !payoutScheduleKnown ? 'Payout schedule' : dailyPayout ? 'First credit' : 'At maturity'
  const openDate = useMemo(() => new Date(), [])
  const firstCredit = useMemo(() => {
    const date = new Date(openDate)
    date.setDate(date.getDate() + 1)
    return date.toLocaleDateString('en-NG', { day: 'numeric', month: 'short', year: 'numeric' })
  }, [openDate])
  const openedLabel = openDate.toLocaleDateString('en-NG', { day: 'numeric', month: 'short', year: 'numeric' })
  const firstCreditValue = !payoutScheduleKnown ? 'Per plan terms' : dailyPayout ? firstCredit : maturity
  const activeFrequencyLabel = frequency === 'daily' ? 'daily' : frequency === 'weekly' ? 'weekly' : 'monthly'

  function choosePlan(index: number) {
    const nextPlan = plans[index]
    const nextMinimum = Math.max(MIN_PLAN_NGN, Number(nextPlan?.min_amount ?? MIN_PLAN_NGN))
    const nextMaximum = Math.max(nextMinimum + 1, Number(nextPlan?.max_amount ?? 5_000_000))
    setSelected(index)
    setAmount((current) => Math.min(nextMaximum, Math.max(nextMinimum, current || nextMinimum)))
  }

  return (
    <section className="plan-card relative overflow-hidden rounded-[2rem] border" style={planThemeStyle(theme)} aria-labelledby="plan-calculator-title">
      <div className="plan-glow pointer-events-none absolute -right-20 -top-24 size-64 rounded-full blur-3xl" aria-hidden="true" />

      <div className="plan-rule relative border-b p-5 sm:p-8">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="plan-accent text-[10px] font-bold uppercase tracking-[.2em]">Plan calculator</p>
            <h2 id="plan-calculator-title" className="cinematic-display mt-2 text-3xl font-semibold tracking-[-.05em] sm:text-4xl">
              Choose a plan, see what it compounds to.
            </h2>
            <p className="plan-muted mt-2 max-w-2xl text-sm leading-6">
              Pick a plan category, set the principal, then model simple or compound growth. Figures are illustrative until the live plan and ledger confirm them.
            </p>
          </div>
          <span className="plan-inset plan-muted inline-flex w-fit items-center gap-2 rounded-full border px-3 py-1.5 text-[10px] font-bold uppercase tracking-[.16em]">
            <span className="size-1.5 rounded-full bg-[var(--plan-accent)]" aria-hidden="true" />
            {plan?.name ?? 'Catalogue loading'}
          </span>
        </div>
      </div>

      <div className="relative grid lg:grid-cols-[1.05fr_.95fr]">
        <div className="p-5 sm:p-7 lg:p-8">
          <p className="plan-muted text-[11px] font-bold uppercase tracking-[.14em]">Plan category</p>
          <div className="mt-3 flex flex-col gap-2" role="listbox" aria-label="Investment plans">
            {plans.length === 0 && <p className="plan-inset plan-muted rounded-2xl border px-4 py-6 text-sm">Plans will show here when the catalogue is available.</p>}
            {plans.map((item, index) => {
              const rate = planDailyRate(item)
              const span = Math.max(0, Number(item.duration_days ?? 0))
              const active = index === selected
              return (
                <button
                  key={item.id ?? index}
                  type="button"
                  role="option"
                  aria-selected={active}
                  onClick={() => choosePlan(index)}
                  className={`flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-left transition ${active ? 'shadow-[0_10px_24px_rgba(0,0,0,.18)]' : 'plan-inset plan-muted hover:brightness-105'}`}
                  style={active ? { backgroundColor: theme.accent, borderColor: theme.accent, color: theme.accentContrast } : undefined}
                >
                  <span>
                    <span className="block text-sm font-semibold">{item.name}</span>
                    <span className="mt-0.5 block text-xs" style={{ color: active ? theme.accentContrast : undefined, opacity: active ? .72 : 1 }}>
                      {span} days · {money(Number(item.min_amount ?? 0))} – {money(Number(item.max_amount ?? 0))}
                    </span>
                  </span>
                  <span className="text-right">
                    <span className="block text-sm font-bold tabular-nums" style={{ color: active ? theme.accentContrast : undefined }}>{rate.toFixed(2)}% / day</span>
                    <span className="block text-[11px]" style={{ color: active ? theme.accentContrast : undefined, opacity: .72 }}>+{(rate * span).toFixed(1)}% over the term</span>
                  </span>
                </button>
              )
            })}
          </div>

          {plan && (
            <div className="mt-5">
              <label className="plan-muted text-sm font-medium" htmlFor="plan-amount">
                Deposit amount
                <div className="plan-inset mt-2 flex min-h-12 items-center rounded-xl border px-3 focus-within:ring-2 focus-within:ring-[var(--plan-accent)]/30">
                  <span className="mr-2 text-sm font-semibold" style={{ color: theme.muted }}>₦</span>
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
              <span id="calculator-range" className="plan-muted mt-1.5 block text-xs">Min {money(minimum)} · Max {money(maximum)}</span>
              <input
                type="range"
                min={minimum}
                max={maximum}
                step={10_000}
                value={Math.min(maximum, Math.max(minimum, amount || minimum))}
                onChange={(event) => setAmount(Number(event.target.value))}
                className="mt-3 h-2 w-full cursor-pointer"
                style={{ accentColor: theme.accent }}
                aria-label="Adjust deposit amount"
              />
              <div className="mt-3 flex flex-wrap gap-2">
                {[minimum, minimum * 2, minimum * 5, maximum].filter((value, index, values) => value > 0 && values.indexOf(value) === index).map((preset) => (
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
              {!amountIsValid && <p className="mt-3 text-xs font-medium text-rose-300" role="status">Enter an amount between {money(minimum)} and {money(maximum)}.</p>}
            </div>
          )}

          <div className="plan-inset mt-5 rounded-2xl border p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-sm font-semibold">Compound interest</p>
                <p className="plan-muted mt-1 text-xs leading-5">
                  {compound ? `Compounds ${activeFrequencyLabel} across the selected plan term.` : 'Shows simple interest on the selected plan term.'}
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={compound}
                onClick={() => setCompound((value) => !value)}
                className={`inline-flex min-h-10 shrink-0 items-center gap-2 rounded-xl px-3 text-xs font-semibold transition ${compound ? 'plan-cta' : 'plan-inset plan-muted border'}`}
              >
                <span className={`relative inline-flex h-5 w-9 rounded-full transition ${compound ? 'bg-black/20' : 'bg-white/15'}`} aria-hidden="true">
                  <span className={`absolute top-0.5 size-4 rounded-full bg-current transition-transform ${compound ? 'translate-x-4' : 'translate-x-0.5'}`} />
                </span>
                {compound ? 'On' : 'Off'}
              </button>
            </div>

            {compound && (
              <div className="mt-3 flex rounded-xl bg-black/15 p-1" role="group" aria-label="Compounding frequency">
                {(['daily', 'weekly', 'monthly'] as const).map((option) => (
                  <button
                    key={option}
                    type="button"
                    onClick={() => setFrequency(option)}
                    aria-pressed={frequency === option}
                    className={`flex-1 rounded-lg px-2 py-1.5 text-[10px] font-bold uppercase tracking-[.1em] transition ${frequency === option ? '' : 'plan-muted'}`}
                    style={frequency === option ? { backgroundColor: theme.accent, color: theme.accentContrast } : undefined}
                  >
                    {option}
                  </button>
                ))}
              </div>
            )}

            <label className="mt-3 flex items-center gap-3 text-xs">
              <input
                type="checkbox"
                checked={reinvest}
                onChange={(event) => setReinvest(event.target.checked)}
                className="h-4 w-4"
                style={{ accentColor: theme.accent }}
              />
              <span>Reinvest at maturity</span>
            </label>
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
        </div>

        <div
          className="plan-rule relative flex flex-col justify-between gap-5 border-t p-5 sm:p-7 lg:border-l lg:border-t-0 lg:p-8"
          style={{ backgroundColor: theme.key === 'gold' ? 'rgba(255,255,255,.14)' : 'rgba(0,0,0,.18)' }}
        >
          <div>
            <p className="plan-accent text-[10px] font-bold uppercase tracking-[.16em]">What you receive</p>
            <p className="plan-muted mt-3 text-sm">
              {plan ? `${plan.name} · ${daily.toFixed(2)}% a day · ${days} days${reinvest ? ` · ${terms} terms` : ''}` : 'Pick a plan'}
            </p>
            <p className="plan-muted mt-2 text-xs">{totalLabel}</p>
            <p className="cinematic-display mt-1 break-words text-4xl font-semibold tracking-[-.055em] sm:text-5xl">
              {amountIsValid && plan ? money(payoutTotal) : '—'}
            </p>
            <p className="plan-accent mt-1 text-xs font-semibold">
              {plan && amountIsValid ? `+${termPercent.toFixed(1)}% illustrative return${reinvest ? ' across reinvested terms' : ' over the term'}` : 'Estimate appears when the amount fits the plan'}
            </p>
          </div>

          <dl className="grid grid-cols-2 gap-2">
            {[
              ['Per day', amountIsValid ? money(amount * dayGrowth) : '—'],
              ['Per week', amountIsValid ? money(amount * weekGrowth) : '—'],
              ['Per month', amountIsValid ? money(amount * monthGrowth) : '—'],
              ['Term income', amountIsValid ? money(termInterest) : '—'],
              ['Principal', amountIsValid ? (principalReturned ? money(amount) : 'Not returned') : '—'],
              [principalReturned ? 'Total at maturity' : 'Illustrative income', amountIsValid ? money(payoutTotal) : '—'],
            ].map(([label, value]) => (
              <div key={label} className="plan-inset rounded-xl border px-3 py-2.5">
                <dt className="plan-muted text-[10px]">{label}</dt>
                <dd className="mt-1 text-sm font-semibold tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>

          <div className="plan-inset rounded-xl border p-3">
            <p className="plan-muted text-[10px] font-bold uppercase tracking-[.14em]">Simple vs compound</p>
            <div className="mt-2 grid gap-1 text-xs">
              <p className="flex items-center justify-between gap-2"><span className="plan-muted">Simple</span><span className="font-semibold tabular-nums">{amountIsValid ? money(simpleTotal) : '—'}</span></p>
              <p className="flex items-center justify-between gap-2"><span className="plan-muted">Daily compound</span><span className="font-semibold tabular-nums">{amountIsValid ? money(dailyCompoundTotal) : '—'}</span></p>
              <p className="plan-accent flex items-center justify-between gap-2"><span>Difference vs simple</span><span className="font-semibold tabular-nums">{amountIsValid ? `${upliftVsSimple >= 0 ? '+' : ''}${money(upliftVsSimple)}` : '—'}</span></p>
            </div>
          </div>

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
          <p className="plan-muted text-[10px] leading-5">Estimate only. Actual returns follow plan terms and your ledger. {sourceNote ?? 'Figures follow the current plan catalogue.'}</p>
        </div>
      </div>
    </section>
  )
}

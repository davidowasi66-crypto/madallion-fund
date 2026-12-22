'use client'

import Link from 'next/link'
import useSWR from 'swr'
import { antiThrottleSwrConfig } from '@/lib/swr'
import { useEffect, useMemo, useRef, useState } from 'react'
import { getPlans, planDailyRate, PLANS_KEY, type Plan } from '@/lib/investment-api'
import { PlanPayoutChart } from '@/components/plan-payout-chart'
import { planDepositHref } from '@/lib/plan-links'
import { planTheme, planThemeStyle } from '@/lib/plan-theme'
import { cadenceDescription, cadenceLabel, firstPayoutLabel, payoutSummary, planPayoutMode } from '@/lib/payout-cadence'
import { usePublicFees } from '@/lib/use-public-fees'
import { formatPercent } from '@/lib/format'

const money = (value: number) => {
  if (!Number.isFinite(value)) return '0.00 USDT'
  if (value > 0 && value < 0.01) return '<0.01 USDT'
  return `${value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USDT`
}

/** Upper funding band for a plan; null means the plan has no cap. */
const planBandMaximum = (target: Partial<Plan> | null | undefined, minimum: number): number | null => {
  const raw = Number(target?.max_amount ?? 0)
  return Number.isFinite(raw) && raw > 0 ? Math.max(minimum + 1, raw) : null
}

export function PlanCalculator({ plans: plansProp, sourceNote }: { plans?: Plan[]; sourceNote?: string }) {
  const { data: catalogue } = useSWR(plansProp?.length ? null : PLANS_KEY, getPlans, antiThrottleSwrConfig)
  const { fees } = usePublicFees()
  const plans = plansProp?.length ? plansProp : catalogue?.plans ?? []
  const [amount, setAmount] = useState(0)
  const [selected, setSelected] = useState(0)
  const [reinvest, setReinvest] = useState(false)
  const [terms, setTerms] = useState(2)
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([])
  const pendingFocus = useRef(false)

  useEffect(() => {
    setSelected((current) => Math.min(current, Math.max(0, plans.length - 1)))
  }, [plans.length])

  const plan = plans[selected] ?? plans[0]
  const theme = planTheme(plan)
  const daily = planDailyRate(plan)
  const days = Math.max(0, Number(plan?.duration_days ?? 0))
  const minimum = Math.max(0, Number(plan?.min_amount ?? 0))
  const maximum = planBandMaximum(plan, minimum)
  const sliderMaximum = maximum ?? Math.max(minimum * 20, minimum + 10_000)
  const amountIsValid = Number.isFinite(amount) && amount >= minimum && (maximum === null || amount <= maximum)

  useEffect(() => {
    if (!plan) return
    setAmount((current) => {
      const next = Math.max(minimum, current || minimum)
      return maximum === null ? next : Math.min(maximum, next)
    })
  }, [plan?.id, minimum, maximum])

  useEffect(() => {
    if (!pendingFocus.current) return
    pendingFocus.current = false
    optionRefs.current[selected]?.focus()
  }, [selected])

  const reinvestTerms = planPayoutMode(plan) === 'upfront' ? 1 : reinvest ? terms : 1
  const effectiveDays = days * reinvestTerms
  const termInterest = amountIsValid ? amount * (daily / 100) * effectiveDays : 0
  const totalValue = amountIsValid ? amount + termInterest : 0
  const growthBonusBps = Number(plan?.growth_bonus_bps ?? 0)
  const growthDailyPercent = daily + growthBonusBps / 100
  const growthTotal = amountIsValid ? amount * Math.pow(1 + growthDailyPercent / 100, effectiveDays) : 0
  const growthInterest = amountIsValid ? growthTotal - amount : 0
  const growthAdvantage = growthInterest - termInterest
  const termPercent = daily * effectiveDays
  const dayGrowth = daily / 100
  const weekGrowth = dayGrowth * 7
  const monthGrowth = dayGrowth * 30
  const maturity = useMemo(() => {
    const date = new Date()
    date.setDate(date.getDate() + effectiveDays)
    return date.toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' })
  }, [effectiveDays])
  const principalReturned = plan?.principal_returned !== false
  const payoutMode = planPayoutMode(plan)
  const upfrontPayout = payoutMode === 'upfront'
  const payoutTotal = upfrontPayout ? termInterest : principalReturned ? totalValue : termInterest
  const totalLabel = upfrontPayout
    ? 'Interest credited to your wallet upfront'
    : principalReturned
      ? 'Illustrative total at maturity'
      : 'Illustrative income'
  const firstCreditLabel = upfrontPayout
    ? 'Interest payout'
    : payoutMode === 'monthly'
      ? 'First monthly payout'
      : payoutMode === 'semiannual'
        ? 'First semiannual payout'
        : 'First payout'
  const firstCreditValue = upfrontPayout
    ? 'At investment start'
    : payoutMode === 'at_maturity'
      ? maturity
      : firstPayoutLabel(plan)
  const [openedLabel, setOpenedLabel] = useState('')
  useEffect(() => {
    setOpenedLabel(new Date().toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' }))
  }, [])
  const firstPolygonFeeText =
    fees.first_withdrawal_polygon.rate_pct === 0
      ? 'First Polygon withdrawal is free.'
      : `First Polygon withdrawal fee is ${formatPercent(fees.first_withdrawal_polygon.rate_pct)}% from ${fees.first_withdrawal_polygon.min_usdt} USDT.`
  const cadenceLabelText = cadenceLabel(plan)
  const cadenceDescriptionText = cadenceDescription(plan)
  const payoutSummaryText = payoutSummary(plan)
  const earlyExitText =
    plan?.early_exit_allowed === false
      ? `Early exit is not available on this plan. ${firstPolygonFeeText}`
      : `Liquidity: exit up to 30% of the original principal once after day 7 and before the final 7 days, with a ${formatPercent(fees.early_exit_pct)}% penalty on the amount you exit. ${firstPolygonFeeText}`

  function choosePlan(index: number) {
    const nextPlan = plans[index]
    const nextMinimum = Math.max(0, Number(nextPlan?.min_amount ?? 0))
    const nextMaximum = planBandMaximum(nextPlan, nextMinimum)
    setSelected(index)
    setAmount((current) => {
      const next = Math.max(nextMinimum, current || nextMinimum)
      return nextMaximum === null ? next : Math.min(nextMaximum, next)
    })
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

  const feeText = `Fees: scheduled settlement ${formatPercent(fees.scheduled_settlement.rate_pct)}% (from ${fees.scheduled_settlement.min_usdt} USDT); maturity principal ${formatPercent(fees.maturity_principal.rate_pct)}%. First Polygon withdrawal ${formatPercent(fees.first_withdrawal_polygon.rate_pct)}% from ${fees.first_withdrawal_polygon.min_usdt} USDT; on-demand ${formatPercent(fees.on_demand.polygon.rate_pct)}% from ${fees.on_demand.polygon.min_usdt} USDT.`

  if (!plan) {
    return (
      <section className="plan-card relative overflow-hidden rounded-[2rem] border p-6" aria-labelledby="plan-calculator-title">
        <p className="plan-accent text-[10px] font-bold uppercase tracking-[.2em]">Plan calculator</p>
        <h2 id="plan-calculator-title" className="cinematic-display mt-1 text-2xl font-semibold tracking-[-.05em]">Live plan catalogue unavailable</h2>
        <p className="plan-muted mt-2 text-sm leading-6">The calculator will load when the ledger returns the plan catalogue.</p>
      </section>
    )
  }

  return (
    <section className="plan-card relative overflow-hidden rounded-[2rem] border" style={planThemeStyle(theme)} aria-labelledby="plan-calculator-title">
      <div className="plan-glow pointer-events-none absolute -right-20 -top-24 size-64 rounded-full blur-3xl" aria-hidden="true" />
      <div className="plan-rule relative border-b px-4 py-3.5 sm:px-6 sm:py-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="plan-accent text-[10px] font-bold uppercase tracking-[.2em]">Plan calculator</p>
            <h2 id="plan-calculator-title" className="cinematic-display mt-1 text-2xl font-semibold tracking-[-.05em] sm:text-3xl">
              Choose a plan, see what it pays.
            </h2>
            <p className="plan-muted mt-1.5 max-w-2xl text-xs leading-5">
              Pick a plan category and set the principal to compare simple interest with daily growth compounding. Figures
              are illustrative until the live plan and ledger confirm them.
            </p>
          </div>
          <span className="plan-inset plan-muted inline-flex w-fit items-center gap-2 rounded-full border px-3 py-1.5 text-[10px] font-bold uppercase tracking-[.16em]">
            <span className="size-1.5 rounded-full bg-[var(--plan-accent)]" aria-hidden="true" />
            {plan ? `${plans.length} tiers · ${plan.name}` : 'Catalogue loading'}
          </span>
        </div>
      </div>

      <div className="relative grid lg:grid-cols-[1.05fr_.95fr]">
        <div className="p-4 sm:p-5 lg:p-6">
          <div className="flex items-baseline justify-between gap-3">
            <p className="plan-muted text-[11px] font-bold uppercase tracking-[.14em]">Plan category</p>
            {plans.length > 0 && (
              <p className="plan-muted text-[11px]">{selected + 1} of {plans.length}</p>
            )}
          </div>
          <div
            id="calculator-plans"
            className="mt-2.5 grid grid-cols-2 gap-2"
            role="radiogroup"
            aria-label="Investment plans"
            onKeyDown={handlePlanKey}
          >
            {plans.length === 0 && (
              <p className="plan-inset plan-muted col-span-2 rounded-xl border px-4 py-5 text-sm">
                Plans will show here when the catalogue is available.
              </p>
            )}
            {plans.map((item, index) => {
              const rate = planDailyRate(item)
              const span = Math.max(0, Number(item.duration_days ?? 0))
              const active = index === selected
              const metaStyle = { color: active ? theme.accentContrast : undefined, opacity: active ? .72 : 1 }
              return (
                <button
                  key={item.id ?? index}
                  ref={(element) => { optionRefs.current[index] = element }}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  tabIndex={active ? 0 : -1}
                  onClick={() => choosePlan(index)}
                  className={`min-w-0 rounded-xl border px-3 py-2 text-left transition ${plans.length % 2 === 1 && index === plans.length - 1 ? 'col-span-2' : ''} ${active ? 'shadow-[0_10px_24px_rgba(0,0,0,.18)]' : 'plan-inset plan-muted hover:border-white/20'}`}
                  style={active ? { backgroundColor: theme.accent, borderColor: theme.accent, color: theme.accentContrast } : undefined}
                >
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="truncate text-[13px] font-semibold">{item.name}</span>
                    <span className="shrink-0 text-[11px] font-bold tabular-nums" style={{ color: active ? theme.accentContrast : undefined }}>
                      {rate.toFixed(2)}%/day
                    </span>
                  </span>
                  <span className="mt-0.5 block text-[10px] leading-4" style={metaStyle}>
                    {span}d · {money(Number(item.min_amount ?? 0))}
                    {Number(item.max_amount ?? 0) > 0 ? ` – ${money(Number(item.max_amount))}` : '+'}
                  </span>
                  <span className="block text-[10px] leading-4" style={metaStyle}>
                    +{formatPercent(rate * span)}% over term
                  </span>
                </button>
              )
            })}
          </div>

          {plan && (
            <div className="mt-4">
              <label className="plan-muted text-[13px] font-medium" htmlFor="plan-amount">
                Deposit amount
                <div className="plan-inset mt-1.5 flex min-h-11 items-center rounded-xl border px-3 focus-within:ring-2 focus-within:ring-[var(--plan-accent)]/30">
                  <span className="mr-2 text-sm font-semibold" style={{ color: theme.muted }}>USDT</span>
                  <input
                    id="plan-amount"
                    type="number"
                    inputMode="numeric"
                    min={minimum}
                    max={maximum ?? undefined}
                    step={1}
                    value={Number.isFinite(amount) ? amount : ''}
                    onChange={(event) => setAmount(event.target.value === '' ? 0 : Number(event.target.value))}
                    className="min-w-0 w-full bg-transparent py-2 text-base font-semibold outline-none"
                    style={{ color: theme.text }}
                    aria-describedby="calculator-range"
                  />
                </div>
              </label>
              <span id="calculator-range" className="plan-muted mt-1.5 block text-xs">
                Min {money(minimum)}{maximum !== null ? ` · Max ${money(maximum)}` : ' · No maximum'}
              </span>
              <input
                type="range"
                min={minimum}
                max={sliderMaximum}
                step={1}
                value={Math.min(sliderMaximum, Math.max(minimum, amount || minimum))}
                onChange={(event) => setAmount(Number(event.target.value))}
                aria-valuetext={money(Math.min(sliderMaximum, Math.max(minimum, amount || minimum)))}
                className="mt-2.5 h-2 w-full cursor-pointer"
                style={{ accentColor: theme.accent }}
                aria-label="Adjust deposit amount"
              />
              <div className="mt-2.5 flex flex-wrap gap-2">
                {[minimum, minimum * 2, minimum * 5, maximum ?? sliderMaximum]
                  .filter((value, index, values) => value > 0 && values.indexOf(value) === index)
                  .map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setAmount(Math.min(sliderMaximum, Math.max(minimum, preset)))}
                      className="plan-inset plan-muted rounded-full border px-2.5 py-1 text-[10px] font-semibold"
                    >
                      {money(preset)}
                    </button>
                  ))}
              </div>
              {!amountIsValid && (
                <p className="mt-2 text-xs font-medium text-rose-300" role="status">
                  {maximum !== null
                    ? `Enter an amount between ${money(minimum)} and ${money(maximum)}.`
                    : `Enter an amount of ${money(minimum)} or more.`}
                </p>
              )}
            </div>
          )}

          {!upfrontPayout && (
            <div className="plan-inset mt-4 rounded-xl border p-3">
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
              <p className="plan-muted mt-1 text-[11px] leading-4">
                {principalReturned ? 'Principal returns automatically at maturity.' : 'Principal is not returned at maturity under this plan; income is paid per plan terms.'} Turn this on only if you want to repeat the term.
                Interest stays simple and is earned on the principal for the full period.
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
          className="plan-rule relative flex flex-col justify-between gap-4 border-t p-4 sm:p-5 lg:border-l lg:border-t-0 lg:p-6"
          style={{ backgroundColor: theme.key === 'gold' ? 'rgba(255,255,255,.14)' : 'rgba(0,0,0,.18)' }}
        >
          <div>
            <p className="plan-accent text-[10px] font-bold uppercase tracking-[.16em]">What you receive</p>
            <p className="plan-muted mt-2 text-sm">
              {plan
                ? `${plan.name} · ${daily.toFixed(2)}% a day · ${effectiveDays} days${reinvest ? ` (${terms} terms)` : ''}`
                : 'Pick a plan'}
            </p>
            <p className="plan-muted mt-1.5 text-xs">{totalLabel}</p>
            <p className="cinematic-display mt-1 break-words text-3xl font-semibold tracking-[-.055em] sm:text-4xl">
              {amountIsValid && plan ? money(payoutTotal) : '—'}
            </p>
            <p className="plan-accent mt-1 text-xs font-semibold">
              {plan && amountIsValid
                ? upfrontPayout
                  ? `Estimated upfront interest (${formatPercent(termPercent)}% simple)`
                  : `+${formatPercent(termPercent)}% simple return${reinvest ? ' across the reinvested period' : ' over the term'}`
                : 'Estimate appears when the amount fits the plan.'}
            </p>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div className="plan-inset rounded-xl border px-3 py-2.5">
              <p className="plan-muted text-[10px] font-bold uppercase tracking-[.12em]">Simple interest</p>
              <p className="mt-1 text-sm font-semibold tabular-nums">{amountIsValid ? money(termInterest) : '—'}</p>
              <p className="plan-muted mt-0.5 text-[10px]">
                {amountIsValid ? `Total ${money(totalValue)} over ${effectiveDays} days` : 'Set a valid amount'}
              </p>
            </div>
            <div className="plan-inset rounded-xl border px-3 py-2.5">
              <p className="plan-muted text-[10px] font-bold uppercase tracking-[.12em]">Daily growth compounding</p>
              <p className="mt-1 text-sm font-semibold tabular-nums">{amountIsValid ? money(growthInterest) : '—'}</p>
              <p className="plan-muted mt-0.5 text-[10px]">
                {amountIsValid
                  ? `Total ${money(growthTotal)} · ${growthAdvantage >= 0 ? '+' : ''}${money(growthAdvantage)} vs simple${growthBonusBps > 0 ? ` · +${(growthBonusBps / 100).toFixed(2)}%/day bonus` : ''}`
                  : 'Set a valid amount'}
              </p>
            </div>
          </div>

          <dl className="mt-4 grid grid-cols-2 gap-1.5">
            {[
              ['Accrues per day', amountIsValid ? money(amount * dayGrowth) : '—'],
              ['Accrues per week', amountIsValid ? money(amount * weekGrowth) : '—'],
              ['Accrues per month', amountIsValid ? money(amount * monthGrowth) : '—'],
              [upfrontPayout ? 'Interest paid upfront' : 'Term income', amountIsValid ? money(termInterest) : '—'],
              ['Principal locked until maturity', amountIsValid ? money(amount) : '—'],
              [
                upfrontPayout ? 'Principal returned at maturity' : principalReturned ? 'Total at maturity' : 'Illustrative income',
                amountIsValid ? money(upfrontPayout ? amount : payoutTotal) : '—',
              ],
            ].map(([label, value]) => (
              <div key={label} className="plan-inset rounded-xl border px-2.5 py-2">
                <dt className="plan-muted text-[10px]">{label}</dt>
                <dd className="mt-0.5 text-sm font-semibold tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>

          <div className="plan-inset mt-4 rounded-xl border px-3 py-2.5">
            <p className="plan-muted text-[10px] font-bold uppercase tracking-[.12em]">Accrual vs payout</p>
            <p className="mt-1 text-sm font-semibold">{payoutSummaryText}</p>
            <p className="plan-muted mt-1 text-[10px] leading-4">{cadenceDescriptionText}</p>
          </div>

          <div className="grid grid-cols-3 gap-1.5 text-[10px] leading-4">
            <p><span className="plan-muted block">Plan opens</span>{openedLabel}</p>
            <p><span className="plan-muted block">{firstCreditLabel}</span>{firstCreditValue}</p>
            <p><span className="plan-muted block">Principal</span>{plan ? (principalReturned ? `Back ${maturity}` : 'Per plan terms') : '—'}</p>
          </div>
          <p className="plan-muted text-[10px] leading-4">
            {cadenceLabelText} · {cadenceDescriptionText} {earlyExitText}
          </p>
          {plan && Number(plan.referral_reward ?? 0) > 0 && (
            <p className="plan-accent text-[10px] font-semibold leading-4">
              Invite bonus: {money(Number(plan.referral_reward))} when a referred member activates this tier.
            </p>
          )}

          <a
            href={plan && amountIsValid ? planDepositHref(plan, amount) : '/dashboard/wallet?mode=deposit'}
            className="plan-cta inline-flex min-h-11 items-center justify-center rounded-xl px-4 py-2.5 text-center text-sm font-semibold"
          >
            {plan && amountIsValid ? `Fund ${plan.name} with ${money(amount)}` : 'Open a funded account'}
          </a>
          <p className="plan-muted text-[10px] leading-4">
            {feeText}{' '}
            <Link href="/fees" className="plan-accent font-semibold underline underline-offset-2">Full schedule →</Link>
          </p>
          <p className="plan-muted text-[10px] leading-4">
            Estimate only. Interest accrues daily and is settled on the plan cadence. Positions run to maturity.
            {principalReturned ? 'Principal returns automatically at maturity.' : 'Principal is not returned at maturity under this plan; income is paid per plan terms.'} Actual crediting follows your ledger terms.{' '}
            {sourceNote ?? 'Figures follow the current plan catalogue.'}
          </p>
        </div>
      </div>

      <div className="plan-rule relative border-t p-4 sm:p-5 lg:p-6">
        <PlanPayoutChart
          principal={amount}
          days={days}
          dailyPercent={daily}
          growthBonusBps={Number(plan.growth_bonus_bps ?? 0)}
          theme={theme}
          payoutLabel={cadenceLabelText}
          valid={amountIsValid}
          note={reinvestTerms > 1 ? `Chart shows one ${days}-day term; the estimate above includes ${reinvestTerms} terms.` : undefined}
        />
      </div>
    </section>
  )
}

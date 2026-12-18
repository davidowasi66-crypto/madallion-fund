'use client'

import useSWR from 'swr'
import { useMemo } from 'react'
import { ReceiptText } from 'lucide-react'
import type { Investment } from '@/lib/investment-api'
import { getFeePolicy, getInvestmentFeeSummary } from '@/lib/investment-controls-api'
import { buildFeeSchedule, feeScheduleRows, formatFeePct, formatUsdt, type FeeChannel, type FeeRule } from '@/lib/fee-schedule'
import { antiThrottleSwrConfig } from '@/lib/swr'
import { formatTimestamp, toTimestamp } from '@/lib/pending-route'

const money = (value: number) => `${(Number.isFinite(value) ? value : 0).toLocaleString('en-US')} USDT`

const rate = (bps?: number) =>
  bps == null || bps === 0 ? 'Free' : `${(bps / 100).toLocaleString('en-US', { maximumFractionDigits: 2 })}%`

const FEE_ROWS = [
  ['management_fee_bps', 'Management fee'],
  ['withdrawal_fee_bps', 'Withdrawal fee'],
  ['deposit_fee_bps', 'Deposit fee'],
  ['rollover_fee_bps', 'Rollover fee'],
  ['early_exit_fee_bps', 'Early exit penalty'],
] as const

function effectiveLabel(value?: string): string {
  if (!value) return ''
  if (toTimestamp(value)) return `Effective from ${formatTimestamp(value)}`
  return value.toLowerCase() === 'now' ? 'Effective now' : `Effective ${value}`
}

export function FeeBreakdown({ investment }: { investment: Investment }) {
  const investmentId = investment.id
  const { data: policy, isLoading: policyLoading } = useSWR('investment-fee-policy', () => getFeePolicy(), antiThrottleSwrConfig)
  const { data: summary, isLoading: summaryLoading } = useSWR(
    investmentId == null ? null : ['investment-fee-summary', investmentId],
    () => getInvestmentFeeSummary(investmentId!),
    antiThrottleSwrConfig,
  )

  const settlementRows = summary
    ? ([
        ['Withdrawal fee', summary.withdrawal_fee],
        ['Management fee', summary.management_fee],
        ['Rollover fee', summary.rollover_fee],
      ].filter(([, value]) => value != null) as Array<[string, number]>)
    : []

  const schedule = useMemo<FeeRule[]>(() => {
    if (!policy) return []
    return feeScheduleRows(buildFeeSchedule(policy))
  }, [policy])

  const ruleFor = (channel: FeeChannel): FeeRule | null =>
    schedule.find((rule) => rule.channel === channel) ?? null

  return (
    <section className="rounded-2xl border border-[#dfe8e2] bg-white p-4" aria-labelledby={`fees-${investmentId ?? 'new'}`}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[.16em] text-[#65a85c]">Fee transparency</p>
          <h3 id={`fees-${investmentId ?? 'new'}`} className="mt-1 text-sm font-semibold text-[#0b4537]">
            What this investment charges
          </h3>
        </div>
        <ReceiptText size={18} className="shrink-0 text-[#65a85c]" aria-hidden="true" />
      </div>

      {policyLoading ? (
        <p className="mt-3 text-[11px] text-[#829088]">Checking the ledger for the published fee schedule…</p>
      ) : schedule.length === 0 ? (
        <p className="mt-3 text-[11px] leading-4 text-[#a36d2c]">
          The live fee schedule is unavailable. Fee figures are hidden until the ledger responds.
        </p>
      ) : (
        <>
          <dl className="mt-3 divide-y divide-[#eef2ee] text-xs">
            {schedule.map((rule) => (
              <div key={rule.channel} className="flex items-center justify-between gap-3 py-2">
                <dt className="text-[#60716b]">{rule.label}</dt>
                <dd className="text-right font-semibold text-[#0b4537]">
                  {formatFeePct(rule.feeBps)}
                  <span className="ml-2 text-[11px] font-normal text-[#829088]">
                    {rule.minimumAmount > 0 ? `from ${formatUsdt(rule.minimumAmount)}` : '—'}
                    {rule.minFee > 0 || rule.maxFee > 0
                      ? ` · fee ${rule.minFee > 0 ? formatUsdt(rule.minFee) : '0'}–${rule.maxFee > 0 ? formatUsdt(rule.maxFee) : 'no cap'}`
                      : ''}
                  </span>
                </dd>
              </div>
            ))}
          </dl>
          <p className="mt-2 text-[11px] leading-4 text-[#829088]">
            {ruleFor('scheduled_settlement')?.label} is {formatFeePct(ruleFor('scheduled_settlement')?.feeBps ?? 0)} on payouts from{' '}
            {formatUsdt(ruleFor('scheduled_settlement')?.minimumAmount ?? 0)}. Your first withdrawal on other rails is{' '}
            {formatFeePct(ruleFor('first_withdrawal')?.feeBps ?? 0)} from {formatUsdt(ruleFor('first_withdrawal')?.minimumAmount ?? 0)};
            later on-demand withdrawals carry {formatFeePct(ruleFor('on_demand_withdrawal')?.feeBps ?? 0)} from{' '}
            {formatUsdt(ruleFor('on_demand_withdrawal')?.minimumAmount ?? 0)}. Maturity principal returns at{' '}
            {formatFeePct(ruleFor('maturity_principal')?.feeBps ?? 0)}.
          </p>
        </>
      )}

      {policyLoading ? (
        <p className="mt-3 text-[11px] text-[#829088]">Checking the ledger for any published overrides…</p>
      ) : policy ? (
        <div className="mt-3 border-t border-[#eef2ee] pt-3">
          <p className="text-[10px] font-bold uppercase tracking-[.14em] text-[#829088]">Other published ledger fees</p>
          <dl className="mt-2 divide-y divide-[#eef2ee] text-xs">
            {FEE_ROWS.map(([key, label]) => (
              <div key={key} className="flex items-center justify-between gap-3 py-2">
                <dt className="text-[#60716b]">{label}</dt>
                <dd className="font-semibold text-[#0b4537]">{rate(policy[key])}</dd>
              </div>
            ))}
          </dl>
          {policy.withdrawal_fee_bps != null && (Number(policy.min_withdrawal_fee) > 0 || Number(policy.max_withdrawal_fee) > 0) && (
            <p className="mt-2 text-[11px] text-[#829088]">
              Withdrawal fee
              {Number(policy.min_withdrawal_fee) > 0 && Number(policy.max_withdrawal_fee) > 0
                ? ` is between ${money(policy.min_withdrawal_fee as number)} and ${money(policy.max_withdrawal_fee as number)}.`
                : Number(policy.min_withdrawal_fee) > 0
                  ? ` is at least ${money(policy.min_withdrawal_fee as number)}.`
                  : ` is at most ${money(policy.max_withdrawal_fee as number)}.`}
            </p>
          )}
          {policy.effective_from && <p className="mt-2 text-[11px] text-[#829088]">{effectiveLabel(policy.effective_from)}</p>}
        </div>
      ) : null}

      <div className="mt-3 border-t border-[#eef2ee] pt-3">
        <p className="text-[10px] font-bold uppercase tracking-[.14em] text-[#829088]">If settled today</p>
        {summaryLoading ? (
          <p className="mt-2 text-xs text-[#708079]">Calculating settlement fees…</p>
        ) : summary ? (
          <>
            <dl className="mt-2 space-y-2 text-xs">
              {settlementRows.map(([label, value]) => (
                <div key={label} className="flex items-center justify-between gap-3">
                  <dt className="text-[#60716b]">{label}</dt>
                  <dd className="font-semibold text-[#0b4537]">{money(value)}</dd>
                </div>
              ))}
              <div className="flex items-center justify-between gap-3 border-t border-[#eef2ee] pt-2">
                <dt className="font-semibold text-[#31574b]">Total fees</dt>
                <dd className="font-semibold text-[#0b4537]">{money(summary.total_fees ?? 0)}</dd>
              </div>
              {summary.net_payout != null && (
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-[#60716b]">Net payout</dt>
                  <dd className="font-semibold text-[#2f7a4a]">{money(summary.net_payout)}</dd>
                </div>
              )}
            </dl>
          </>
        ) : (
          <p className="mt-2 text-xs text-[#708079]">
            Settlement fees are not available yet.
            {investment.fee_total != null ? ` Ledger total: ${money(Number(investment.fee_total))}.` : ''}
          </p>
        )}
      </div>
    </section>
  )
}

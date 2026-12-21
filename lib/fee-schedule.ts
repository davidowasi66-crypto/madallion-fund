import { PUBLIC_FEE_SCHEDULE } from '@/lib/fee-config'

export type FeeChannel =
  | 'maturity_principal'
  | 'scheduled_settlement'
  | 'first_withdrawal'
  | 'on_demand_withdrawal'
  | 'early_exit'

export type FeeRule = {
  channel: FeeChannel
  label: string
  feeBps: number
  minimumAmount: number
  minimumLabel: string
  minFee: number
  maxFee: number
  description: string
}

export type FeeSchedule = Record<FeeChannel, FeeRule>

export type FeePolicyLike = {
  currency?: string
  supported_currencies?: string[]
  maturity_principal_fee_bps?: number
  scheduled_settlement_fee_bps?: number
  scheduled_settlement_min_amount?: number
  first_withdrawal_fee_bps?: number
  first_withdrawal_min_amount?: number
  first_withdrawal_min_fee?: number
  first_withdrawal_max_fee?: number
  on_demand_withdrawal_fee_bps?: number
  on_demand_withdrawal_min_amount?: number
  on_demand_withdrawal_min_fee?: number
  on_demand_withdrawal_max_fee?: number
  early_exit_fee_bps?: number
  early_exit_min_amount?: number
  early_exit_min_fee?: number
  early_exit_max_fee?: number
  withdrawal_fee_bps?: number
  min_withdrawal_fee?: number
  max_withdrawal_fee?: number
}


export const EARLY_EXIT_FEE_PCT = PUBLIC_FEE_SCHEDULE.early_exit_pct
export const EARLY_EXIT_FEE_BPS = EARLY_EXIT_FEE_PCT * 100

const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100

export const formatFeePct = (bps: number): string =>
  `${((Number.isFinite(bps) ? bps : 0) / 100).toLocaleString('en-US', { maximumFractionDigits: 2 })}%`

export const formatStable = (value: number, asset = 'USDT'): string =>
  `${(Number.isFinite(value) ? value : 0).toLocaleString('en-US', { maximumFractionDigits: 2 })} ${asset}`

export const formatUsdt = (value: number): string => formatStable(value, 'USDT')

const numberOrZero = (value: unknown): number => {
  const parsed = Number(value)
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0
}

const rule = (
  channel: FeeChannel,
  label: string,
  feeBps: number,
  minimumAmount: number,
  minFee: number,
  maxFee: number,
  description: string,
): FeeRule => ({
  channel,
  label,
  feeBps,
  minimumAmount,
  minimumLabel: minimumAmount > 0 ? formatUsdt(minimumAmount) : '—',
  minFee,
  maxFee,
  description,
})

/** Build the display schedule strictly from the live ledger fee policy. */
export function buildFeeSchedule(policy: FeePolicyLike | null | undefined): FeeSchedule {
  const source = policy ?? {}
  const scheduledBps = numberOrZero(source.scheduled_settlement_fee_bps)
  const scheduledMin = numberOrZero(source.scheduled_settlement_min_amount)
  const firstBps = numberOrZero(source.first_withdrawal_fee_bps)
  const firstMin = numberOrZero(source.first_withdrawal_min_amount)
  const onDemandBps = numberOrZero(source.on_demand_withdrawal_fee_bps ?? source.withdrawal_fee_bps)
  const onDemandMin = numberOrZero(source.on_demand_withdrawal_min_amount)
  const defaultMinFee = numberOrZero(source.min_withdrawal_fee)
  const defaultMaxFee = numberOrZero(source.max_withdrawal_fee)

  return {
    maturity_principal: rule(
      'maturity_principal',
      'Maturity principal return',
      numberOrZero(source.maturity_principal_fee_bps),
      0,
      0,
      0,
      'Principal returns to your wallet at maturity at the published fee rate.',
    ),
    scheduled_settlement: rule(
      'scheduled_settlement',
      'Scheduled settlement',
      scheduledBps,
      scheduledMin,
      0,
      0,
      'Interest paid on the plan cadence at the published fee rate.',
    ),
    first_withdrawal: rule(
      'first_withdrawal',
      'First withdrawal',
      firstBps,
      firstMin,
      numberOrZero(source.first_withdrawal_min_fee ?? defaultMinFee),
      numberOrZero(source.first_withdrawal_max_fee ?? defaultMaxFee),
      'Your first wallet withdrawal follows the published fee rate and minimum.',
    ),
    on_demand_withdrawal: rule(
      'on_demand_withdrawal',
      'On-demand withdrawal',
      onDemandBps,
      onDemandMin,
      numberOrZero(source.on_demand_withdrawal_min_fee ?? defaultMinFee),
      numberOrZero(source.on_demand_withdrawal_max_fee ?? defaultMaxFee),
      'Later wallet withdrawals follow the published fee rate and minimum.',
    ),
    // The early-exit rate is fixed by policy; plan or fee-policy metadata cannot lower it.
    early_exit: rule(
      'early_exit',
      'Early exit penalty',
      EARLY_EXIT_FEE_BPS,
      numberOrZero(source.early_exit_min_amount),
      0,
      0,
      `Withdrawing before your lock period ends carries the fixed ${formatFeePct(EARLY_EXIT_FEE_BPS)} early exit penalty.`,
    ),
  }
}

export const feeScheduleRows = (schedule: FeeSchedule): FeeRule[] => [
  schedule.maturity_principal,
  schedule.scheduled_settlement,
  schedule.first_withdrawal,
  schedule.on_demand_withdrawal,
  schedule.early_exit,
]

export type FeeCalculation = {
  channel: FeeChannel
  rule: FeeRule
  gross: number
  fee: number
  net: number
  belowMinimum: boolean
}

export function calculateFee(amount: number, channel: FeeChannel, schedule: FeeSchedule): FeeCalculation {
  const selected = schedule[channel]
  const gross = Math.max(0, Number(amount) || 0)
  const rawFee = round2((gross * selected.feeBps) / 10_000)
  const withMinimum = selected.minFee > 0 ? Math.max(rawFee, selected.minFee) : rawFee
  const fee = selected.maxFee > 0 ? Math.min(withMinimum, selected.maxFee) : withMinimum
  return {
    channel,
    rule: selected,
    gross,
    fee: round2(fee),
    net: round2(Math.max(0, gross - fee)),
    belowMinimum: selected.minimumAmount > 0 && gross < selected.minimumAmount,
  }
}

export const calculateWithdrawal = (amount: number, firstWithdrawal: boolean, schedule: FeeSchedule, isEarly = false): FeeCalculation =>
  calculateFee(amount, isEarly ? 'early_exit' : firstWithdrawal ? 'first_withdrawal' : 'on_demand_withdrawal', schedule)

export const calculateSettlement = (amount: number, schedule: FeeSchedule): FeeCalculation =>
  calculateFee(amount, 'scheduled_settlement', schedule)

export const calculateMaturityReturn = (amount: number, schedule: FeeSchedule): FeeCalculation =>
  calculateFee(amount, 'maturity_principal', schedule)

export const withdrawalMinimum = (firstWithdrawal: boolean, schedule: FeeSchedule, isEarly = false): number =>
  isEarly
    ? schedule.early_exit.minimumAmount
    : firstWithdrawal
      ? schedule.first_withdrawal.minimumAmount
      : schedule.on_demand_withdrawal.minimumAmount

export const withdrawalFeeBps = (firstWithdrawal: boolean, schedule: FeeSchedule, isEarly = false): number =>
  isEarly
    ? schedule.early_exit.feeBps
    : firstWithdrawal
      ? schedule.first_withdrawal.feeBps
      : schedule.on_demand_withdrawal.feeBps

/** A failed or reversed request does not consume the member's free first withdrawal. */
export function hasPriorWithdrawal(rows: Array<Record<string, any>> | null | undefined): boolean {
  return (rows ?? []).some((row) => {
    const type = [row.type, row.kind, row.category].filter(Boolean).join(' ')
    const text = [row.description, row.narration, row.reference].filter(Boolean).join(' ')
    const withdrawal =
      /withdraw/i.test(`${type} ${text}`) ||
      /cash[-\s]?out/i.test(text) ||
      /bank payout|payout to bank|crypto payout|payout to wallet/i.test(text)
    if (!withdrawal) return false
    return !/fail|reject|cancel|declin|reverse/i.test(String(row.status ?? ''))
  })
}

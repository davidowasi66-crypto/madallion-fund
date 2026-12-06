import {
  MIN_FIRST_WITHDRAWAL_NGN,
  MIN_ON_DEMAND_WITHDRAWAL_NGN,
  MIN_SETTLEMENT_NGN,
} from '@/lib/program-limits'

export type FeeChannel =
  | 'maturity_principal'
  | 'scheduled_settlement'
  | 'first_withdrawal'
  | 'on_demand_withdrawal'

export type FeeRule = {
  channel: FeeChannel
  label: string
  feeBps: number
  minimumAmount: number
  minimumLabel: string
  description: string
}

const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100

export const formatFeePct = (bps: number): string =>
  `${((Number.isFinite(bps) ? bps : 0) / 100).toLocaleString('en-US', { maximumFractionDigits: 2 })}%`

export const formatUsdt = (value: number): string =>
  `${(Number.isFinite(value) ? value : 0).toLocaleString('en-US', { maximumFractionDigits: 2 })} USDT`

export const FEE_SCHEDULE: Record<FeeChannel, FeeRule> = {
  maturity_principal: {
    channel: 'maturity_principal',
    label: 'Maturity principal return',
    feeBps: 0,
    minimumAmount: 0,
    minimumLabel: '—',
    description: 'Principal returns to your wallet automatically at maturity with no fee.',
  },
  scheduled_settlement: {
    channel: 'scheduled_settlement',
    label: 'Scheduled settlement',
    feeBps: 50,
    minimumAmount: MIN_SETTLEMENT_NGN,
    minimumLabel: formatUsdt(MIN_SETTLEMENT_NGN),
    description: 'Interest paid on the plan cadence. 0.5% fee, minimum settlement 4 USDT.',
  },
  first_withdrawal: {
    channel: 'first_withdrawal',
    label: 'First withdrawal',
    feeBps: 0,
    minimumAmount: MIN_FIRST_WITHDRAWAL_NGN,
    minimumLabel: formatUsdt(MIN_FIRST_WITHDRAWAL_NGN),
    description: 'Your first wallet withdrawal is free. Minimum 10 USDT.',
  },
  on_demand_withdrawal: {
    channel: 'on_demand_withdrawal',
    label: 'On-demand withdrawal',
    feeBps: 150,
    minimumAmount: MIN_ON_DEMAND_WITHDRAWAL_NGN,
    minimumLabel: formatUsdt(MIN_ON_DEMAND_WITHDRAWAL_NGN),
    description: 'Later wallet withdrawals carry a 1.5% fee. Minimum 25 USDT.',
  },
}

export const FEE_SCHEDULE_ROWS: readonly FeeRule[] = [
  FEE_SCHEDULE.maturity_principal,
  FEE_SCHEDULE.scheduled_settlement,
  FEE_SCHEDULE.first_withdrawal,
  FEE_SCHEDULE.on_demand_withdrawal,
]

export type FeeCalculation = {
  channel: FeeChannel
  rule: FeeRule
  gross: number
  fee: number
  net: number
  belowMinimum: boolean
}

export function calculateFee(amount: number, channel: FeeChannel): FeeCalculation {
  const rule = FEE_SCHEDULE[channel]
  const gross = Math.max(0, Number(amount) || 0)
  const fee = round2((gross * rule.feeBps) / 10_000)
  return {
    channel,
    rule,
    gross,
    fee,
    net: round2(Math.max(0, gross - fee)),
    belowMinimum: rule.minimumAmount > 0 && gross < rule.minimumAmount,
  }
}

export const calculateWithdrawal = (amount: number, firstWithdrawal: boolean): FeeCalculation =>
  calculateFee(amount, firstWithdrawal ? 'first_withdrawal' : 'on_demand_withdrawal')

export const calculateSettlement = (amount: number): FeeCalculation =>
  calculateFee(amount, 'scheduled_settlement')

export const calculateMaturityReturn = (amount: number): FeeCalculation =>
  calculateFee(amount, 'maturity_principal')

export const withdrawalMinimum = (firstWithdrawal: boolean): number =>
  firstWithdrawal ? FEE_SCHEDULE.first_withdrawal.minimumAmount : FEE_SCHEDULE.on_demand_withdrawal.minimumAmount

export const withdrawalFeeBps = (firstWithdrawal: boolean): number =>
  firstWithdrawal ? FEE_SCHEDULE.first_withdrawal.feeBps : FEE_SCHEDULE.on_demand_withdrawal.feeBps

/** A failed or reversed request does not consume the member's free first withdrawal. */
export function hasPriorWithdrawal(rows: Array<Record<string, any>> | null | undefined): boolean {
  return (rows ?? []).some((row) => {
    const type = [row.type, row.kind, row.category].filter(Boolean).join(' ')
    const text = [row.description, row.narration, row.reference].filter(Boolean).join(' ')
    const withdrawal =
      /withdraw/i.test(`${type} ${text}`) ||
      /cash[-\s]?out/i.test(text) ||
      /bank payout|payout to bank/i.test(text)
    if (!withdrawal) return false
    return !/fail|reject|cancel|declin|reverse/i.test(String(row.status ?? ''))
  })
}

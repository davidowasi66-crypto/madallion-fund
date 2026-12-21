export type FeeTier = {
  rate_pct: number
  min_usdt: number
  floor_usdt: number
}

export type PublicFeeSchedule = {
  scheduled_settlement: FeeTier
  maturity_principal: FeeTier
  maturity_interest: FeeTier
  first_withdrawal_polygon: FeeTier
  on_demand: {
    polygon: FeeTier
    bep20: FeeTier
    trc20: FeeTier
  }
  early_exit_pct: number
  deposit_pct: number
  management_pct: number
  compounding_pct: number
  settlement_accrual_floor_usdt: number
  version: string
  source: string
}

export const PUBLIC_FEE_SCHEDULE = {
  scheduled_settlement: { rate_pct: 0.5, min_usdt: 5, floor_usdt: 0.1 },
  maturity_principal: { rate_pct: 0, min_usdt: 0, floor_usdt: 0 },
  maturity_interest: { rate_pct: 0.5, min_usdt: 5, floor_usdt: 0.1 },
  first_withdrawal_polygon: { rate_pct: 0, min_usdt: 5, floor_usdt: 0 },
  on_demand: {
    polygon: { rate_pct: 1.5, min_usdt: 5, floor_usdt: 0.05 },
    bep20: { rate_pct: 1.5, min_usdt: 10, floor_usdt: 0.35 },
    trc20: { rate_pct: 1.5, min_usdt: 25, floor_usdt: 1.2 },
  },
  early_exit_pct: 5,
  deposit_pct: 0,
  management_pct: 0,
  compounding_pct: 0,
  settlement_accrual_floor_usdt: 0.5,
  version: '2026-12-01',
  source: 'config',
} satisfies PublicFeeSchedule


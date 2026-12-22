export const MIN_DEPOSIT_USDT = 5
export const MAX_DEPOSIT_USDT = 100_000
export const MIN_FIRST_WITHDRAWAL_USDT = 5
export const MIN_WITHDRAWAL_USDT = 10

export const WITHDRAWAL_RAIL_MINIMUMS = {
  POLYGON: 5,
  BEP20: 10,
  TRC20: 25,
} as const

export const DEPOSIT_RAIL_MINIMUMS = {
  POLYGON: 5,
  BEP20: 10,
  TRC20: 25,
} as const

export const DEPOSIT_PRESETS = [5, 10, 50, 100, 500] as const
export const WITHDRAWAL_PRESETS = [5, 10, 25, 50, 100] as const

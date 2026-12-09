'use client'

import useSWR from 'swr'
import { getFeePolicy } from '@/lib/investment-controls-api'
import { buildFeeSchedule, type FeeSchedule } from '@/lib/fee-schedule'
import { antiThrottleSwrConfig } from '@/lib/swr'

export const FEE_POLICY_SWR_KEY = 'investment-fee-policy'

export function useFeeSchedule(asset?: string, network?: string) {
  const key = asset || network ? [FEE_POLICY_SWR_KEY, asset ?? '', network ?? ''] : FEE_POLICY_SWR_KEY
  const { data, isLoading, error } = useSWR(key, () => getFeePolicy(asset, network), antiThrottleSwrConfig)
  return {
    schedule: data ? buildFeeSchedule(data) : null,
    policy: data ?? null,
    isLoading,
    error,
  }
}

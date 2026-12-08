'use client'

import useSWR from 'swr'
import { getFeePolicy } from '@/lib/investment-controls-api'
import { buildFeeSchedule, type FeeSchedule } from '@/lib/fee-schedule'
import { antiThrottleSwrConfig } from '@/lib/swr'

export const FEE_POLICY_SWR_KEY = 'investment-fee-policy'

export function useFeeSchedule() {
  const { data, isLoading, error } = useSWR(FEE_POLICY_SWR_KEY, getFeePolicy, antiThrottleSwrConfig)
  return {
    schedule: data ? buildFeeSchedule(data) : null,
    policy: data ?? null,
    isLoading,
    error,
  }
}

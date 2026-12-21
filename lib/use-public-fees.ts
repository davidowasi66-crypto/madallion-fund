'use client'

import useSWR from 'swr'
import { PUBLIC_FEE_SCHEDULE, type PublicFeeSchedule } from '@/lib/fee-config'
import { antiThrottleSwrConfig } from '@/lib/swr'

export const PUBLIC_FEES_KEY = '/api/fees'

async function getPublicFees(): Promise<PublicFeeSchedule> {
  const response = await fetch(PUBLIC_FEES_KEY, { cache: 'no-store' })
  if (!response.ok) throw new Error(`${response.status}: unable to load the fee schedule`)
  return (await response.json()) as PublicFeeSchedule
}

export function usePublicFees() {
  const { data, isLoading, error } = useSWR<PublicFeeSchedule>(PUBLIC_FEES_KEY, getPublicFees, antiThrottleSwrConfig)
  return {
    fees: data ?? PUBLIC_FEE_SCHEDULE,
    isLoading,
    error,
  }
}

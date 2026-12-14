'use client'

import { useEffect, useMemo, useState } from 'react'
import useSWR from 'swr'
import { getXanoSession } from '@/lib/xano-auth'
import { getReferralMe } from '@/lib/member-routes'
import { pickReferralCode } from '@/lib/referral-invite'
import { antiThrottleSwrConfig } from '@/lib/swr'

const STORAGE_KEY = 'madallion_member_referral_code'

function readCachedCode(): string {
  if (typeof window === 'undefined') return ''
  try {
    const value = window.localStorage.getItem(STORAGE_KEY) ?? ''
    return /^[A-Za-z0-9_-]{1,64}$/.test(value) ? value : ''
  } catch {
    return ''
  }
}

/** Resolves the member's referral code once per session and caches it for share links. */
export function useMemberReferralCode(): string {
  const [userId, setUserId] = useState('')
  const [cachedCode, setCachedCode] = useState('')

  useEffect(() => {
    const session = getXanoSession()
    setUserId(String(session?.user_id ?? ''))
    setCachedCode(readCachedCode())
  }, [])

  const { data } = useSWR(
    userId && !cachedCode ? ['member-referral-code', userId] : null,
    getReferralMe,
    antiThrottleSwrConfig,
  )

  const code = useMemo(
    () => cachedCode || pickReferralCode(data as Record<string, unknown> | null, userId),
    [cachedCode, data, userId],
  )

  useEffect(() => {
    if (!code || typeof window === 'undefined') return
    try { window.localStorage.setItem(STORAGE_KEY, code) } catch {}
  }, [code])

  return code
}

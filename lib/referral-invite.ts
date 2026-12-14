export function pickReferralCode(profile: Record<string, unknown> | null, userId: string): string {
  if (profile) {
    const candidates = [
      profile.referral_code,
      profile.referralCode,
      profile.invite_code,
      profile.inviteCode,
      profile.ref_code,
      profile.refCode,
      profile.code,
      (profile.user as any)?.referral_code,
      (profile.user as any)?.referralCode,
      (profile.data as any)?.referral_code,
      (profile.data as any)?.referralCode,
    ]
    for (const candidate of candidates) {
      if (candidate == null) continue
      const value = String(candidate).trim()
      if (value && /^[A-Za-z0-9_-]{1,64}$/.test(value)) return value
    }
  }
  if (userId && /^[A-Za-z0-9_-]{1,64}$/.test(userId)) return userId
  return ''
}

export function referralSiteOrigin(): string {
  if (typeof window === 'undefined') return 'https://madallion-fund.vercel.app'
  const hostname = window.location.hostname.toLowerCase()
  const isLocalhost = hostname === 'localhost' || hostname === '127.0.0.1' || hostname.endsWith('.localhost')
  const isPreview = hostname.endsWith('.v0.build') ||
    (hostname.endsWith('.vercel.app') && hostname !== 'madallion-fund.vercel.app')
  return isLocalhost || isPreview ? 'https://madallion-fund.vercel.app' : window.location.origin
}

/** Adds the member's referral code to a public link without overwriting an existing ref. */
export function withReferralCode(url: string, code: string): string {
  if (!code || !/^[A-Za-z0-9_-]{1,64}$/.test(code)) return url
  try {
    const parsed = new URL(url)
    if (!parsed.searchParams.has('ref')) parsed.searchParams.set('ref', code)
    return parsed.toString()
  } catch {
    return url
  }
}

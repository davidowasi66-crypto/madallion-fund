import { NextResponse } from 'next/server'
import { PUBLIC_FEE_SCHEDULE } from '@/lib/fee-config'

export const dynamic = 'force-static'

export function GET() {
  return NextResponse.json(PUBLIC_FEE_SCHEDULE, {
    headers: {
      'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400',
      'X-Fee-Version': PUBLIC_FEE_SCHEDULE.version,
    },
  })
}

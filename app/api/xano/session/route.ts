import { NextRequest, NextResponse } from 'next/server'
import { SESSION_COOKIE, sessionCookieOptions } from '@/lib/xano-session'

export async function DELETE(request: NextRequest) {
  const response = new NextResponse(null, { status: 204 })
  response.cookies.set(SESSION_COOKIE, '', { ...sessionCookieOptions(request, 0), path: '/api/xano' })
  response.cookies.set(SESSION_COOKIE, '', sessionCookieOptions(request, 0))
  return response
}

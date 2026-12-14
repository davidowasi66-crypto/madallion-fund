import { NextRequest, NextResponse } from 'next/server'
import { getXanoSessionUser, isAdminRole } from '@/lib/xano-session'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  const session = await getXanoSessionUser(request)
  if (!session) return NextResponse.json({ authenticated: false, admin: false, role: null, user: null }, { status: 401 })

  const { password: _password, password_reset: _passwordReset, ...user } = session.user as Record<string, unknown>
  return NextResponse.json({
    authenticated: true,
    admin: isAdminRole(session.user.role),
    role: session.user.role ?? null,
    user,
  })
}

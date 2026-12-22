import { NextRequest, NextResponse } from 'next/server'
import { getXanoSessionUser, isAdminRole } from '@/lib/xano-session'

export const dynamic = 'force-dynamic'

function environmentLabel() {
  const value = String(process.env.VERCEL_ENV ?? process.env.APP_ENV ?? process.env.NODE_ENV ?? '').toLowerCase()
  if (value === 'production') return 'Production'
  if (value === 'preview') return 'Preview'
  if (value === 'development' || value === 'test') return 'Development'
  return value ? value.charAt(0).toUpperCase() + value.slice(1) : 'Unknown'
}

export async function GET(request: NextRequest) {
  const session = await getXanoSessionUser(request)
  if (!session) {
    return NextResponse.json({ authenticated: false, admin: false, role: null }, { status: 401 })
  }

  return NextResponse.json({
    authenticated: true,
    admin: isAdminRole(session.user.role),
    role: session.user.role ?? null,
    environment: environmentLabel(),
    user: {
      id: session.user.id,
      name: session.user.name ?? null,
      email: session.user.email ?? null,
    },
  })
}

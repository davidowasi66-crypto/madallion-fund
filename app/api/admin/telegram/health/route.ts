import { NextRequest, NextResponse } from 'next/server'
import { normalizeTelegramChatId } from '@/lib/telegram-broadcast'
import { getXanoSessionUser, isAdminRole } from '@/lib/xano-session'

export const dynamic = 'force-dynamic'
export const maxDuration = 30

function env(name: string): string {
  return String(process.env[name] ?? '').trim()
}

async function telegram<T>(token: string, method: string, params: Record<string, string> = {}): Promise<{ ok: boolean; result?: T; description?: string }> {
  const query = new URLSearchParams(params)
  const response = await fetch(`https://api.telegram.org/bot${token}/${method}?${query.toString()}`, {
    cache: 'no-store',
    signal: AbortSignal.timeout(10_000),
  })
  const payload = await response.json().catch(() => null)
  if (!response.ok || payload?.ok !== true) {
    return { ok: false, description: String(payload?.description ?? `Telegram ${response.status}`) }
  }
  return { ok: true, result: payload.result as T }
}

export async function GET(request: NextRequest) {
  const session = await getXanoSessionUser(request)
  if (!session) return NextResponse.json({ error: 'Admin session required' }, { status: 401 })
  if (!isAdminRole(session.user.role)) return NextResponse.json({ error: 'Admin role required' }, { status: 403 })

  const token = env('TELEGRAM_BOT_TOKEN')
  const publicChannelId = normalizeTelegramChatId(env('TELEGRAM_PUBLIC_CHANNEL_ID'))
  const channelId = normalizeTelegramChatId(env('TELEGRAM_CHANNEL_ID'))
  const chatIdFallback = normalizeTelegramChatId(env('TELEGRAM_CHAT_ID'))
  const requestedChat = normalizeTelegramChatId(request.nextUrl.searchParams.get('chat') ?? '')
  const chatId = requestedChat || publicChannelId || channelId || chatIdFallback
  const source = requestedChat
    ? 'query'
    : publicChannelId
      ? 'TELEGRAM_PUBLIC_CHANNEL_ID'
      : channelId
        ? 'TELEGRAM_CHANNEL_ID'
        : chatIdFallback
          ? 'TELEGRAM_CHAT_ID'
          : ''
  const missing = [
    ...(token ? [] : ['TELEGRAM_BOT_TOKEN']),
    ...(chatId ? [] : ['TELEGRAM_PUBLIC_CHANNEL_ID']),
  ]
  if (missing.length) {
    return NextResponse.json({ ok: false, configured: false, missing })
  }

  const me = await telegram<{ id: number; username?: string; first_name?: string }>(token, 'getMe')
  if (!me.ok) {
    return NextResponse.json({ ok: false, configured: true, source, error: me.description }, { status: 502 })
  }

  const chat = await telegram<{ id: number; title?: string; username?: string; first_name?: string; type: string }>(token, 'getChat', { chat_id: chatId })
  if (!chat.ok) {
    return NextResponse.json({
      ok: false,
      configured: true,
      source,
      chat_id: chatId,
      bot: { username: me.result?.username ?? null },
      error: chat.description,
    }, { status: 502 })
  }

  const member = await telegram<{ status: string }>(token, 'getChatMember', {
    chat_id: chatId,
    user_id: String(me.result?.id ?? ''),
  })
  const status = member.result?.status ?? 'unknown'
  const canPost = status === 'administrator' || status === 'creator'

  return NextResponse.json({
    ok: canPost,
    configured: true,
    source,
    chat_id: chatId,
    bot: { username: me.result?.username ?? null },
    chat: {
      id: chat.result?.id ?? null,
      title: chat.result?.title ?? chat.result?.username ?? chat.result?.first_name ?? null,
      username: chat.result?.username ?? null,
      type: chat.result?.type ?? null,
    },
    bot_status: status,
    can_post: canPost,
    deposit_posts: env('TELEGRAM_POST_DEPOSITS').toLowerCase() !== 'false',
    ...(canPost ? {} : { error: 'The bot must be an administrator in the channel.' }),
    ...(member.ok ? {} : { member_error: member.description }),
  })
}

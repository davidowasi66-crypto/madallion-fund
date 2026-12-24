import { explorerTxUrl, resolveCryptoNetwork, type CryptoNetwork } from '@/lib/stablecoins'
import { SITE_URL } from '@/lib/site-url'

export type TelegramProofKind = 'withdrawal' | 'deposit' | 'investment'

export type TelegramProofInput = {
  kind: TelegramProofKind
  amount: number
  asset?: string
  network?: string
  member?: string
  reference?: string
  txHash?: string
  verifyUrl?: string
  plansUrl?: string
  title?: string
  caption?: string
}

export type TelegramBroadcastResult = {
  ok: boolean
  mode: 'bot' | 'unconfigured' | 'failed'
  error?: string
}

function env(name: string): string {
  return String(process.env[name] ?? '').trim()
}

export function publicBaseUrl(): string {
  const base = env('APP_URL') || env('NEXT_PUBLIC_APP_URL') || (env('VERCEL_URL') ? `https://${env('VERCEL_URL')}` : '')
  return (base || SITE_URL).replace(/\/+$/, '')
}

function botToken(): string {
  return env('TELEGRAM_BOT_TOKEN')
}

export function normalizeTelegramChatId(value: string): string {
  const raw = value.trim()
  if (!raw) return ''
  if (/^-?\d+$/.test(raw)) return raw
  const handle = raw
    .replace(/^https?:\/\/(?:www\.)?t\.me\//i, '')
    .replace(/^t\.me\//i, '')
    .replace(/^@/, '')
    .split(/[/?#]/)[0]
    .trim()
  return handle ? `@${handle}` : raw
}

function channelId(): string {
  return normalizeTelegramChatId(
    env('TELEGRAM_PUBLIC_CHANNEL_ID') || env('TELEGRAM_CHANNEL_ID') || env('TELEGRAM_CHAT_ID'),
  )
}

export function telegramDepositPostsEnabled(): boolean {
  return env('TELEGRAM_POST_DEPOSITS').toLowerCase() !== 'false'
}

export function escapeTelegramHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

export function maskHolder(value?: string): string {
  const raw = String(value ?? '').trim()
  if (!raw) return 'Verified member'
  const parts = raw.split(/\s+/).filter(Boolean)
  const first = parts[0] ?? 'Member'
  const last = parts.length > 1 ? parts[parts.length - 1] : ''
  return `${first.slice(0, 1)}***${last ? ` ${last.slice(0, 1)}.` : ''}`
}

export function maskReference(value?: string): string {
  const raw = String(value ?? '').trim()
  if (!raw) return ''
  if (raw.length <= 6) return `${raw.slice(0, 2)}***`
  return `${raw.slice(0, 4)}…${raw.slice(-2)}`
}

function networkLabel(value?: string): string {
  const raw = String(value ?? '').trim()
  if (!raw) return ''
  const upper = raw.toUpperCase()
  if (upper === 'TRON') return 'TRC20'
  if (upper === 'BSC' || upper === 'BNB') return 'BEP20'
  if (upper === 'ETHEREUM') return 'ERC20'
  if (upper === 'MATIC') return 'Polygon'
  if (upper === 'SOL') return 'Solana'
  return raw
}

function proofNetwork(value?: string): CryptoNetwork | null {
  return resolveCryptoNetwork(value)
}

function txUrl(network?: string, txHash?: string): string | null {
  const normalized = proofNetwork(network)
  const hash = String(txHash ?? '').trim()
  return normalized && hash ? explorerTxUrl(normalized, hash) : null
}

function safeHttpsUrl(value?: string): string | null {
  if (!value) return null
  try {
    const url = new URL(value)
    return url.protocol === 'https:' ? url.toString() : null
  } catch {
    return null
  }
}

export function withdrawalProofUrl(withdrawalId: string | number): string {
  return `${publicBaseUrl()}/proof?withdrawal_id=${encodeURIComponent(String(withdrawalId))}`
}

export function plansUrl(referralCode?: string): string {
  const base = `${publicBaseUrl()}/plans`
  return referralCode ? `${base}?ref=${encodeURIComponent(referralCode)}` : base
}

function proofText(input: TelegramProofInput): string {
  const amount = Number(input.amount) || 0
  const asset = String(input.asset ?? 'USDT').trim().toUpperCase() === 'USDC' ? 'USDC' : 'USDT'
  const network = networkLabel(input.network)
  const reference = maskReference(input.reference)
  const link = txUrl(input.network, input.txHash)
  const title = input.title ?? (
    input.kind === 'withdrawal'
      ? 'Withdrawal paid'
      : input.kind === 'deposit'
        ? 'New verified deposit'
        : 'Investment certificate'
  )
  const amountLabel = `${amount.toLocaleString('en-US', { maximumFractionDigits: 2 })} ${asset}`
  const line = input.kind === 'deposit'
    ? `<b>${amountLabel}</b>${network ? ` on ${escapeTelegramHtml(network)}` : ''} confirmed on the Madallion ledger.`
    : `${escapeTelegramHtml(maskHolder(input.member))} ${input.kind === 'investment' ? 'activated' : 'received'} <b>${amountLabel}</b>${network ? ` on ${escapeTelegramHtml(network)}` : ''}.`
  const lines = [`<b>${escapeTelegramHtml(title)}</b>`, line]
  if (input.caption) lines.push(escapeTelegramHtml(input.caption))
  if (reference) lines.push(`Ref: <code>${escapeTelegramHtml(reference)}</code>`)
  if (link) lines.push(`Tx: <a href="${escapeTelegramHtml(link)}">View on explorer</a>`)
  const verify = safeHttpsUrl(input.verifyUrl)
  if (verify) lines.push(`Proof: ${escapeTelegramHtml(verify)}`)
  return lines.join('\n')
}

async function sendMessage(text: string, options: { verifyUrl?: string; plansUrl?: string } = {}): Promise<TelegramBroadcastResult> {
  const token = botToken()
  const chat = channelId()
  if (!token || !chat) {
    console.info('[telegram-broadcast] not configured', JSON.stringify({ text: text.slice(0, 120) }))
    return { ok: false, mode: 'unconfigured' }
  }

  const verify = safeHttpsUrl(options.verifyUrl)
  const plans = safeHttpsUrl(options.plansUrl) || safeHttpsUrl(`${publicBaseUrl()}/plans`)
  const inline_keyboard: Array<Array<{ text: string; url: string }>> = []
  if (verify) inline_keyboard.push([{ text: '🔍 Verify Proof', url: verify }])
  if (plans) inline_keyboard.push([{ text: '💎 Start Earning', url: plans }])

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 5000)
  try {
    const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chat,
        text,
        parse_mode: 'HTML',
        disable_web_page_preview: false,
        ...(inline_keyboard.length ? { reply_markup: { inline_keyboard } } : {}),
      }),
      cache: 'no-store',
      signal: controller.signal,
    })
    const payload = await response.json().catch(() => null)
    if (!response.ok || payload?.ok !== true) {
      const error = payload?.description ?? `Telegram ${response.status}`
      console.error('[telegram-broadcast] send failed', error)
      return { ok: false, mode: 'failed', error }
    }
    return { ok: true, mode: 'bot' }
  } catch (cause) {
    const error = cause instanceof Error ? cause.message : String(cause)
    console.error('[telegram-broadcast] send failed', error)
    return { ok: false, mode: 'failed', error }
  } finally {
    clearTimeout(timer)
  }
}

export async function sendTelegramProof(input: TelegramProofInput): Promise<TelegramBroadcastResult> {
  return sendMessage(proofText(input), { verifyUrl: input.verifyUrl, plansUrl: input.plansUrl })
}

export async function sendTelegramMessage(
  text: string,
  options: { verifyUrl?: string; plansUrl?: string } = {},
): Promise<TelegramBroadcastResult> {
  return sendMessage(text, options)
}

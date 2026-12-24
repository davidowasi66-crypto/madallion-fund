export type ClientTelegramProof = {
  kind: 'deposit' | 'withdrawal' | 'investment'
  amount: number
  asset?: string
  network?: string
  member?: string
  reference?: string
  txHash?: string
  verifyUrl?: string
  plansUrl?: string
}

export type ClientTelegramResult = 'sent' | 'unconfigured' | 'skipped'

export async function broadcastTelegramProof(input: ClientTelegramProof): Promise<ClientTelegramResult> {
  if (!(Number(input.amount) > 0)) return 'skipped'
  try {
    const response = await fetch('/api/telegram/broadcast', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    })
    const payload = await response.json().catch(() => null)
    if (!response.ok) throw new Error(payload?.error ?? 'Telegram broadcast failed')
    if (payload?.mode === 'unconfigured') return 'unconfigured'
    if (payload?.mode === 'disabled') return 'skipped'
    return 'sent'
  } catch (cause) {
    console.warn('[telegram-client] broadcast failed', cause)
    return 'skipped'
  }
}

'use client'

import { telegramShareUrl, whatsappShareUrl, xShareUrl } from '@/lib/social-share'

export function XLogo({ size = 13 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M18.9 2H22l-6.8 7.8L23.2 22h-6.3l-4.9-6.4L6.4 22H3.3l7.3-8.3L2.8 2h6.5l4.4 5.9L18.9 2Zm-1.1 18h1.7L8.1 3.9H6.3L17.8 20Z" />
    </svg>
  )
}

export function TelegramLogo({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M21.8 4.3 2.9 11.6c-1.3.5-1.3 1.2-.2 1.5l4.8 1.5 1.9 5.8c.2.6.4.7 1 .3l2.6-1.9 5.3 3.9c1 .6 1.7.3 2-.9l3.6-17c.3-1.2-.5-1.8-1.9-1.2Z" />
      <path d="m8.2 14.2 9.7-6.1-7.5 6.8-.3 3.6" fill="#06130F" opacity=".3" />
    </svg>
  )
}

export function WhatsAppLogo({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M20.5 3.5A11.8 11.8 0 0 0 12 0C5.4 0 .1 5.3.1 11.9c0 2.1.5 4.1 1.6 5.9L0 24l6.4-1.7a11.9 11.9 0 0 0 5.6 1.4h.1c6.6 0 11.9-5.3 11.9-11.9 0-3.2-1.2-6.2-3.5-8.3ZM12 21.8c-1.7 0-3.4-.5-4.9-1.3l-.4-.2-3.8 1 1-3.7-.3-.4a9.8 9.8 0 0 1-1.5-5.2C2.1 6.5 6.5 2 12 2c2.6 0 5.1 1 6.9 2.9a9.7 9.7 0 0 1 2.9 6.9c0 5.5-4.5 10-9.8 10Z" />
      <path d="M17.6 14.2c-.3-.2-1.8-.9-2.1-1-.3-.1-.5-.2-.7.2-.2.3-.8 1-.9 1.2-.2.2-.3.2-.6.1-.3-.2-1.3-.5-2.5-1.6-.9-.8-1.5-1.8-1.7-2.1-.2-.3 0-.5.1-.6l.5-.6c.2-.2.2-.3.3-.5.1-.2 0-.4 0-.5 0-.2-.7-1.6-.9-2.2-.2-.5-.5-.5-.7-.5h-.6c-.2 0-.5.1-.8.4-.3.3-1 1-1 2.4s1 2.8 1.2 3c.2.2 2 3.1 4.9 4.3.7.3 1.2.5 1.6.6.7.2 1.3.2 1.8.1.6-.1 1.8-.7 2-1.4.3-.7.3-1.3.2-1.4-.1-.1-.3-.2-.6-.3Z" />
    </svg>
  )
}

export function SocialShareButtons({
  url,
  text,
  className = '',
}: {
  url: string
  text: string
  className?: string
}) {
  if (!url) return null
  const buttonClass = 'flex items-center justify-center gap-2 rounded-2xl border border-white/15 bg-white/[.04] px-3 py-3 text-xs font-semibold text-white transition hover:bg-white/[.08]'
  return (
    <div className={`grid grid-cols-3 gap-2 ${className}`}>
      <a href={telegramShareUrl(url, text)} target="_blank" rel="noopener noreferrer" className={buttonClass}>
        <TelegramLogo /> Telegram
      </a>
      <a href={whatsappShareUrl(url, text)} target="_blank" rel="noopener noreferrer" className={buttonClass}>
        <WhatsAppLogo /> WhatsApp
      </a>
      <a href={xShareUrl(url, text)} target="_blank" rel="noopener noreferrer" className={buttonClass}>
        <XLogo /> X
      </a>
    </div>
  )
}

'use client'

import { MessageCircle, Send } from 'lucide-react'
import { telegramShareUrl, whatsappShareUrl, xShareUrl } from '@/lib/social-share'

export function XLogo({ size = 13 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M18.9 2H22l-6.8 7.8L23.2 22h-6.3l-4.9-6.4L6.4 22H3.3l7.3-8.3L2.8 2h6.5l4.4 5.9L18.9 2Zm-1.1 18h1.7L8.1 3.9H6.3L17.8 20Z" />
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
        <Send size={14} aria-hidden="true" /> Telegram
      </a>
      <a href={whatsappShareUrl(url, text)} target="_blank" rel="noopener noreferrer" className={buttonClass}>
        <MessageCircle size={14} aria-hidden="true" /> WhatsApp
      </a>
      <a href={xShareUrl(url, text)} target="_blank" rel="noopener noreferrer" className={buttonClass}>
        <XLogo /> X
      </a>
    </div>
  )
}

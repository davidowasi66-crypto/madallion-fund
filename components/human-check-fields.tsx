'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { HONEYPOT_FIELD, TURNSTILE_SITE_KEY } from '@/lib/anti-bot'

type TurnstileApi = {
  render: (
    container: HTMLElement,
    options: {
      sitekey: string
      theme?: 'auto' | 'light' | 'dark'
      callback?: (token: string) => void
      'expired-callback'?: () => void
      'error-callback'?: () => void
    },
  ) => string
  reset: (widgetId?: string) => void
  remove: (widgetId: string) => void
}

declare global {
  interface Window {
    turnstile?: TurnstileApi
  }
}

const TURNSTILE_SCRIPT_ID = 'madallion-turnstile-script'

export function useHumanCheck() {
  const startedAtRef = useRef(Date.now())
  const [honeypot, setHoneypot] = useState('')
  const [token, setToken] = useState('')
  const [resetKey, setResetKey] = useState(0)

  const reset = useCallback(() => {
    startedAtRef.current = Date.now()
    setHoneypot('')
    setToken('')
    setResetKey((value) => value + 1)
  }, [])

  return {
    honeypot,
    setHoneypot,
    token,
    setToken,
    resetKey,
    reset,
    getStartedAt: () => startedAtRef.current,
  }
}

export function HumanCheckFields({
  honeypot,
  onHoneypotChange,
  onToken,
  resetKey = 0,
}: {
  honeypot: string
  onHoneypotChange: (value: string) => void
  onToken: (value: string) => void
  resetKey?: number
}) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const widgetRef = useRef<string | null>(null)

  useEffect(() => {
    if (!TURNSTILE_SITE_KEY) return

    let cancelled = false
    const renderWidget = () => {
      if (cancelled || widgetRef.current || !containerRef.current || !window.turnstile) return
      widgetRef.current = window.turnstile.render(containerRef.current, {
        sitekey: TURNSTILE_SITE_KEY,
        theme: 'dark',
        callback: onToken,
        'expired-callback': () => onToken(''),
        'error-callback': () => onToken(''),
      })
    }

    if (window.turnstile) {
      renderWidget()
    } else {
      let script = document.getElementById(TURNSTILE_SCRIPT_ID) as HTMLScriptElement | null
      if (!script) {
        script = document.createElement('script')
        script.id = TURNSTILE_SCRIPT_ID
        script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
        script.async = true
        script.defer = true
        document.head.appendChild(script)
      }
      script.addEventListener('load', renderWidget)
    }

    return () => {
      cancelled = true
      const script = document.getElementById(TURNSTILE_SCRIPT_ID)
      script?.removeEventListener('load', renderWidget)
      if (widgetRef.current && window.turnstile) {
        window.turnstile.remove(widgetRef.current)
        widgetRef.current = null
      }
    }
  }, [onToken])

  useEffect(() => {
    if (widgetRef.current && window.turnstile) window.turnstile.reset(widgetRef.current)
  }, [resetKey])

  return (
    <>
      <div className="absolute left-[-9999px] top-auto h-px w-px overflow-hidden" aria-hidden="true">
        <label>
          Company website
          <input
            tabIndex={-1}
            autoComplete="off"
            name={HONEYPOT_FIELD}
            value={honeypot}
            onChange={(event) => onHoneypotChange(event.target.value)}
          />
        </label>
      </div>
      {TURNSTILE_SITE_KEY ? <div ref={containerRef} className="mt-3 min-h-[65px]" /> : null}
    </>
  )
}

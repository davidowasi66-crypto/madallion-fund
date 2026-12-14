'use client'

import { useEffect, useRef, useState } from 'react'

type AnimatedNumberProps = {
  value: number
  format: (value: number) => string
  duration?: number
  className?: string
}

export function AnimatedNumber({ value, format, duration = 700, className }: AnimatedNumberProps) {
  const target = Number.isFinite(value) ? value : 0
  const [display, setDisplay] = useState(0)
  const displayRef = useRef(0)
  const formatRef = useRef(format)
  formatRef.current = format

  useEffect(() => {
    const from = displayRef.current
    if (from === target) return
    if (typeof window === 'undefined' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      displayRef.current = target
      setDisplay(target)
      return
    }

    let frame = 0
    const start = performance.now()
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / duration)
      const eased = 1 - Math.pow(1 - progress, 3)
      const next = from + (target - from) * eased
      displayRef.current = next
      setDisplay(next)
      if (progress < 1) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [target, duration])

  return (
    <span className={className} aria-label={formatRef.current(target)}>
      {formatRef.current(display)}
    </span>
  )
}

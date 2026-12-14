import type { CSSProperties } from 'react'
import type { Plan } from '@/lib/investment-api'

export type PlanTheme = {
  key: string
  accent: string
  accentContrast: string
  surface: string
  border: string
  text: string
  muted: string
  inset: string
  insetBorder: string
  rule: string
  ctaBg: string
  ctaText: string
  ctaShadow: string
  shadow: string
  glow: string
}

const themes: Record<string, PlanTheme> = {
  emerald: {
    key: 'emerald',
    accent: '#b9f47f',
    accentContrast: '#071a18',
    surface: 'linear-gradient(145deg, #0b2b23 0%, #071a18 58%, #06130f 100%)',
    border: 'rgba(185,244,127,.34)',
    text: '#f3f6f2',
    muted: '#9eb0a8',
    inset: 'rgba(255,255,255,.045)',
    insetBorder: 'rgba(255,255,255,.10)',
    rule: 'rgba(255,255,255,.10)',
    ctaBg: 'linear-gradient(145deg, #d2fa9f 0%, #b9f47f 55%, #91d65c 100%)',
    ctaText: '#071a18',
    ctaShadow: '0 12px 28px rgba(185,244,127,.22), inset 0 1px 0 rgba(255,255,255,.55)',
    shadow: '0 30px 70px rgba(0,0,0,.34), inset 0 1px 0 rgba(255,255,255,.08)',
    glow: 'rgba(185,244,127,.18)',
  },
  gold: {
    key: 'gold',
    accent: '#3f2f14',
    accentContrast: '#f0dfb0',
    surface: 'linear-gradient(145deg, #f0dfb0 0%, #c7a566 52%, #a9844a 100%)',
    border: 'rgba(240,223,176,.72)',
    text: '#171208',
    muted: '#5b4622',
    inset: 'rgba(255,255,255,.22)',
    insetBorder: 'rgba(107,81,32,.18)',
    rule: 'rgba(107,81,32,.22)',
    ctaBg: 'linear-gradient(145deg, #123f34 0%, #0b2b23 100%)',
    ctaText: '#f3f6f2',
    ctaShadow: '0 12px 26px rgba(23,18,8,.22), inset 0 1px 0 rgba(255,255,255,.10)',
    shadow: '0 30px 70px rgba(89,63,22,.28), inset 0 1px 0 rgba(255,255,255,.55)',
    glow: 'rgba(255,255,255,.35)',
  },
  steel: {
    key: 'steel',
    accent: '#a8c8d8',
    accentContrast: '#06131b',
    surface: 'linear-gradient(145deg, #0b1c2b 0%, #081421 58%, #061019 100%)',
    border: 'rgba(168,200,216,.28)',
    text: '#f0f5f7',
    muted: '#9db0ba',
    inset: 'rgba(255,255,255,.04)',
    insetBorder: 'rgba(255,255,255,.10)',
    rule: 'rgba(255,255,255,.10)',
    ctaBg: 'linear-gradient(145deg, #c4dfeb 0%, #a8c8d8 55%, #83a9bc 100%)',
    ctaText: '#06131b',
    ctaShadow: '0 12px 28px rgba(168,200,216,.18), inset 0 1px 0 rgba(255,255,255,.55)',
    shadow: '0 30px 70px rgba(0,0,0,.34), inset 0 1px 0 rgba(255,255,255,.08)',
    glow: 'rgba(168,200,216,.16)',
  },
  jade: {
    key: 'jade',
    accent: '#78e3c6',
    accentContrast: '#041713',
    surface: 'linear-gradient(145deg, #0a2d26 0%, #071b18 60%, #061310 100%)',
    border: 'rgba(120,227,198,.3)',
    text: '#effaf6',
    muted: '#9bbdb3',
    inset: 'rgba(255,255,255,.04)',
    insetBorder: 'rgba(255,255,255,.10)',
    rule: 'rgba(255,255,255,.10)',
    ctaBg: 'linear-gradient(145deg, #a9f5e0 0%, #78e3c6 55%, #4fc4a6 100%)',
    ctaText: '#041713',
    ctaShadow: '0 12px 28px rgba(120,227,198,.2), inset 0 1px 0 rgba(255,255,255,.55)',
    shadow: '0 30px 70px rgba(0,0,0,.34), inset 0 1px 0 rgba(255,255,255,.08)',
    glow: 'rgba(120,227,198,.16)',
  },
  bronze: {
    key: 'bronze',
    accent: '#e0a477',
    accentContrast: '#1f1107',
    surface: 'linear-gradient(145deg, #2c1c13 0%, #18110d 58%, #0d0a08 100%)',
    border: 'rgba(224,164,119,.32)',
    text: '#fbf2eb',
    muted: '#c3a793',
    inset: 'rgba(255,255,255,.04)',
    insetBorder: 'rgba(255,255,255,.10)',
    rule: 'rgba(255,255,255,.10)',
    ctaBg: 'linear-gradient(145deg, #f2c39e 0%, #e0a477 55%, #bb7b4e 100%)',
    ctaText: '#1f1107',
    ctaShadow: '0 12px 28px rgba(224,164,119,.2), inset 0 1px 0 rgba(255,255,255,.55)',
    shadow: '0 30px 70px rgba(0,0,0,.34), inset 0 1px 0 rgba(255,255,255,.08)',
    glow: 'rgba(224,164,119,.16)',
  },
  silver: {
    key: 'silver',
    accent: '#d6e2e7',
    accentContrast: '#101a1e',
    surface: 'linear-gradient(145deg, #1d2c33 0%, #101b21 58%, #0a1115 100%)',
    border: 'rgba(214,226,231,.28)',
    text: '#f6f9fa',
    muted: '#aebdc3',
    inset: 'rgba(255,255,255,.04)',
    insetBorder: 'rgba(255,255,255,.10)',
    rule: 'rgba(255,255,255,.10)',
    ctaBg: 'linear-gradient(145deg, #f2f7f9 0%, #d6e2e7 55%, #b4c6cd 100%)',
    ctaText: '#101a1e',
    ctaShadow: '0 12px 28px rgba(214,226,231,.16), inset 0 1px 0 rgba(255,255,255,.55)',
    shadow: '0 30px 70px rgba(0,0,0,.34), inset 0 1px 0 rgba(255,255,255,.08)',
    glow: 'rgba(214,226,231,.14)',
  },
  trial: {
    key: 'trial',
    accent: '#f2d7a0',
    accentContrast: '#1b1408',
    surface: 'linear-gradient(145deg, #17352d 0%, #0d241d 58%, #071712 100%)',
    border: 'rgba(242,215,160,.34)',
    text: '#f8f4e8',
    muted: '#c3b89e',
    inset: 'rgba(255,255,255,.05)',
    insetBorder: 'rgba(255,255,255,.12)',
    rule: 'rgba(255,255,255,.12)',
    ctaBg: 'linear-gradient(145deg, #ffe9b8 0%, #f2d7a0 55%, #d2b273 100%)',
    ctaText: '#1b1408',
    ctaShadow: '0 12px 28px rgba(242,215,160,.2), inset 0 1px 0 rgba(255,255,255,.55)',
    shadow: '0 30px 70px rgba(0,0,0,.34), inset 0 1px 0 rgba(255,255,255,.08)',
    glow: 'rgba(242,215,160,.18)',
  },
  platinum: {
    key: 'platinum',
    accent: '#e3e1f0',
    accentContrast: '#11101a',
    surface: 'linear-gradient(145deg, #1a1926 0%, #11101a 58%, #0b0a12 100%)',
    border: 'rgba(227,225,240,.3)',
    text: '#f6f4ff',
    muted: '#b9b5cc',
    inset: 'rgba(255,255,255,.045)',
    insetBorder: 'rgba(255,255,255,.11)',
    rule: 'rgba(255,255,255,.11)',
    ctaBg: 'linear-gradient(145deg, #f4f1ff 0%, #e3e1f0 55%, #c9c4dd 100%)',
    ctaText: '#11101a',
    ctaShadow: '0 12px 28px rgba(227,225,240,.18), inset 0 1px 0 rgba(255,255,255,.55)',
    shadow: '0 30px 70px rgba(0,0,0,.34), inset 0 1px 0 rgba(255,255,255,.08)',
    glow: 'rgba(227,225,240,.16)',
  },
  diamond: {
    key: 'diamond',
    accent: '#b9e7ff',
    accentContrast: '#04141d',
    surface: 'linear-gradient(145deg, #082433 0%, #04141d 58%, #020b11 100%)',
    border: 'rgba(185,231,255,.32)',
    text: '#f2fbff',
    muted: '#9ec4d4',
    inset: 'rgba(255,255,255,.05)',
    insetBorder: 'rgba(255,255,255,.12)',
    rule: 'rgba(255,255,255,.12)',
    ctaBg: 'linear-gradient(145deg, #dff5ff 0%, #b9e7ff 55%, #7fc9e8 100%)',
    ctaText: '#04141d',
    ctaShadow: '0 12px 28px rgba(185,231,255,.2), inset 0 1px 0 rgba(255,255,255,.55)',
    shadow: '0 30px 70px rgba(0,0,0,.34), inset 0 1px 0 rgba(255,255,255,.08)',
    glow: 'rgba(185,231,255,.18)',
  },
}

const order = ['emerald', 'gold', 'steel', 'jade', 'bronze', 'silver', 'trial', 'platinum', 'diamond']

const named: Array<[RegExp, keyof typeof themes]> = [
  [/trial|trail|tester/i, 'trial'],
  [/starter|start/i, 'emerald'],
  [/gold/i, 'gold'],
  [/diamond/i, 'diamond'],
  [/platinum/i, 'platinum'],
  [/sapphire/i, 'steel'],
  [/jade|emerald|green/i, 'jade'],
  [/bronze|copper/i, 'bronze'],
  [/silver|titanium|chrome/i, 'silver'],
]

function hash(value: string): number {
  let result = 0
  for (let index = 0; index < value.length; index += 1) {
    result = (result * 31 + value.charCodeAt(index)) >>> 0
  }
  return result
}

/**
 * Stable visual identity per plan. Known plan names get a deliberate palette;
 * new plans inherit a deterministic slot so their card and CTA stay matched.
 */
export function planTheme(plan: Partial<Plan> | null | undefined, index = 0): PlanTheme {
  const name = String(plan?.name ?? '').trim()
  if (plan?.featured === true && !/gold/i.test(name)) return themes.gold
  for (const [pattern, key] of named) {
    if (pattern.test(name)) return themes[key]
  }
  const seed = `${plan?.id ?? ''}:${name || index}`
  return themes[order[hash(seed) % order.length]]
}


export function planThemeStyle(theme: PlanTheme): CSSProperties {
  return {
    '--plan-accent': theme.accent,
    '--plan-accent-contrast': theme.accentContrast,
    '--plan-surface': theme.surface,
    '--plan-border': theme.border,
    '--plan-text': theme.text,
    '--plan-muted': theme.muted,
    '--plan-inset': theme.inset,
    '--plan-inset-border': theme.insetBorder,
    '--plan-rule': theme.rule,
    '--plan-cta-bg': theme.ctaBg,
    '--plan-cta-text': theme.ctaText,
    '--plan-cta-shadow': theme.ctaShadow,
    '--plan-shadow': theme.shadow,
    '--plan-glow': theme.glow,
  } as CSSProperties
}

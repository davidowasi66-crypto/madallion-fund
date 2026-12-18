import type { CSSProperties } from 'react'

const COIN_COLORS: Record<string, { bg: string; fg: string; glyph: string }> = {
  USDT: { bg: '#26A17B', fg: '#ffffff', glyph: '₮' },
  USDC: { bg: '#2775CA', fg: '#ffffff', glyph: '$' },
  BTC: { bg: '#F7931A', fg: '#ffffff', glyph: '₿' },
  ETH: { bg: '#627EEA', fg: '#ffffff', glyph: 'Ξ' },
  SOL: { bg: '#14F195', fg: '#071a18', glyph: '◎' },
  TON: { bg: '#0098EA', fg: '#ffffff', glyph: '◈' },
  BNB: { bg: '#F3BA2F', fg: '#171208', glyph: 'B' },
  TRX: { bg: '#EF0027', fg: '#ffffff', glyph: 'T' },
  POL: { bg: '#8247E5', fg: '#ffffff', glyph: 'P' },
  LTC: { bg: '#345D9D', fg: '#ffffff', glyph: 'Ł' },
  DOGE: { bg: '#C2A633', fg: '#ffffff', glyph: 'Ð' },
  XRP: { bg: '#23292F', fg: '#ffffff', glyph: 'X' },
  BCH: { bg: '#8DC351', fg: '#171208', glyph: 'B' },
  SHIB: { bg: '#F00500', fg: '#ffffff', glyph: 'S' },
  NOT: { bg: '#111111', fg: '#ffffff', glyph: 'N' },
  DASH: { bg: '#008CE7', fg: '#ffffff', glyph: 'D' },
  BEP20: { bg: '#F3BA2F', fg: '#171208', glyph: 'B' },
  BSC: { bg: '#F3BA2F', fg: '#171208', glyph: 'B' },
  TRC20: { bg: '#EF0027', fg: '#ffffff', glyph: 'T' },
  TRON: { bg: '#EF0027', fg: '#ffffff', glyph: 'T' },
  POLYGON: { bg: '#8247E5', fg: '#ffffff', glyph: 'P' },
  MATIC: { bg: '#8247E5', fg: '#ffffff', glyph: 'P' },
  ERC20: { bg: '#627EEA', fg: '#ffffff', glyph: 'Ξ' },
  BASE: { bg: '#0052FF', fg: '#ffffff', glyph: 'B' },
}

export const RAIL_BADGES = [
  { coin: 'USDT', network: 'BEP20' },
  { coin: 'USDT', network: 'Polygon' },
  { coin: 'USDT', network: 'TRC20' },
  { coin: 'USDC', network: 'BEP20' },
  { coin: 'USDC', network: 'Polygon' },
  { coin: 'BTC', network: 'Auto-convert' },
  { coin: 'ETH', network: 'Auto-convert' },
  { coin: 'SOL', network: 'Auto-convert' },
] as const

export function MadallionMark({ size = 36, className = '' }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" role="img" aria-label="Madallion Fund mark" className={className}>
      <defs>
        <linearGradient id="madallion-gold" x1="8" y1="6" x2="56" y2="58" gradientUnits="userSpaceOnUse">
          <stop stopColor="#F3E0B0" />
          <stop offset=".52" stopColor="#C7A566" />
          <stop offset="1" stopColor="#8C6B34" />
        </linearGradient>
        <linearGradient id="madallion-emerald" x1="12" y1="10" x2="52" y2="54" gradientUnits="userSpaceOnUse">
          <stop stopColor="#123F34" />
          <stop offset="1" stopColor="#06130F" />
        </linearGradient>
      </defs>
      <circle cx="32" cy="32" r="30" fill="url(#madallion-emerald)" stroke="url(#madallion-gold)" strokeWidth="2" />
      <circle cx="32" cy="32" r="23" fill="none" stroke="url(#madallion-gold)" strokeOpacity=".55" strokeWidth="1" />
      <path d="M19 43V21l13 13 13-13v22" fill="none" stroke="url(#madallion-gold)" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M19 43h26" stroke="url(#madallion-gold)" strokeWidth="2" strokeLinecap="round" opacity=".55" />
      <circle cx="32" cy="32" r="3.2" fill="#B9F47F" />
    </svg>
  )
}

const PUBLIC_ASSET_ICONS: Record<string, string> = {
  USDT: '/icons/usdt.svg',
  USDC: '/icons/usdc.svg',
  BTC: '/icons/btc.svg',
  ETH: '/icons/eth.svg',
  SOL: '/icons/sol.svg',
  TON: '/icons/ton.svg',
  BEP20: '/icons/bep20.svg',
  BSC: '/icons/bep20.svg',
  TRC20: '/icons/trc20.svg',
  TRON: '/icons/trc20.svg',
  POLYGON: '/icons/polygon.svg',
  MATIC: '/icons/polygon.svg',
}

export function AssetIcon({ symbol, size = 20, className = '' }: { symbol: string; size?: number; className?: string }) {
  const src = PUBLIC_ASSET_ICONS[String(symbol).toUpperCase()]
  if (!src) return <CoinBadgeIcon coin={symbol} size={size} className={className} />
  return <img src={src} alt="" width={size} height={size} className={`shrink-0 ${className}`} referrerPolicy="no-referrer" />
}

export function CoinBadgeIcon({ coin, size = 20, className = '' }: { coin: string; size?: number; className?: string }) {
  const meta = COIN_COLORS[String(coin).toUpperCase()] ?? { bg: '#334155', fg: '#ffffff', glyph: String(coin).slice(0, 1) }
  const style: CSSProperties = { width: size, height: size, background: meta.bg, color: meta.fg }
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-full border border-white/20 font-bold leading-none ${className}`}
      style={style}
      aria-label={coin}
      title={coin}
    >
      <svg width={size * 0.62} height={size * 0.62} viewBox="0 0 24 24" aria-hidden="true">
        <text x="12" y="17" textAnchor="middle" fontSize="15" fontWeight="800" fill="currentColor" fontFamily="Arial, Helvetica, sans-serif">
          {meta.glyph}
        </text>
      </svg>
    </span>
  )
}

export function SupportedRailsStrip({ compact = false, className = '' }: { compact?: boolean; className?: string }) {
  const rails = compact ? RAIL_BADGES.slice(0, 5) : RAIL_BADGES
  return (
    <div className={`flex flex-wrap items-center gap-2 ${className}`} aria-label="Supported deposit rails">
      {rails.map((rail) => (
        <span key={`${rail.coin}-${rail.network}`} className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[.04] px-2.5 py-1 text-[10px] font-semibold text-[#C8D8CF]">
          <AssetIcon symbol={rail.coin} size={15} />
          {rail.coin}
          <span className="text-[#72857C]">· {rail.network}</span>
        </span>
      ))}
      {!compact && (
        <span className="inline-flex items-center rounded-full border border-[#C7A566]/30 bg-[#C7A566]/10 px-2.5 py-1 text-[10px] font-semibold text-[#E7D3A1]">
          15+ coins via auto-convert
        </span>
      )}
    </div>
  )
}

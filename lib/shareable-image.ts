export const xml = (value: unknown) =>
  String(value ?? '').replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[character]!)

export const money = (value: number, asset = 'USDT') => `${(Number.isFinite(value) ? value : 0).toLocaleString('en-US', { maximumFractionDigits: 2 })} ${asset}`

export function toDate(value: unknown): Date | null {
  if (value == null || value === '') return null
  const numeric = Number(value)
  if (Number.isFinite(numeric) && numeric > 0) return new Date(numeric < 1e12 ? numeric * 1000 : numeric)
  const parsed = new Date(String(value))
  return Number.isNaN(parsed.getTime()) ? null : parsed
}

export function dateLabel(value: unknown, fallback: string): string {
  return toDate(value)?.toLocaleDateString('en-US', { dateStyle: 'medium' }) ?? fallback
}

export function stableShareId(prefix: string, parts: unknown[]): string {
  const serial = String(parts[0] ?? '').replace(/\D/g, '').slice(-6).padStart(6, '0')
  const year = (toDate(parts[1]) ?? new Date()).getFullYear()
  const seed = parts.map((part) => String(part ?? '')).join('|')
  let hash = 2166136261
  for (let index = 0; index < seed.length; index++) {
    hash = Math.imul(hash ^ seed.charCodeAt(index), 16777619)
  }
  return `${prefix}-${year}-${serial}-${(hash >>> 0).toString(36).toUpperCase().padStart(5, '0').slice(-5)}`
}

/** Masks a member name for public certificates. Already-masked values pass through. */
export function maskMemberName(value: unknown): string {
  const raw = String(value ?? '').trim()
  if (!raw) return 'Madallion member'
  if (raw.includes('*')) return raw
  const parts = raw.split(/\s+/).filter(Boolean)
  if (parts.length > 1) return `${parts[0]!.slice(0, 1).toUpperCase()}***${parts[parts.length - 1]!.slice(0, 1).toLowerCase()}.`
  const compact = raw.replace(/[^A-Za-z0-9]/g, '')
  if (compact.length < 2) return 'Me***r'
  return `${compact[0]!.toUpperCase()}${compact[1]!.toLowerCase()}***${compact.slice(-1).toLowerCase()}`
}

export function safeHttpsUrl(value: unknown): string {
  if (typeof value !== 'string') return ''
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && !url.username && !url.password ? url.toString() : ''
  } catch {
    return ''
  }
}

export async function makeQrDataUrl(value: string, width = 180): Promise<string> {
  const { default: QRCode } = await import('qrcode')
  return QRCode.toDataURL(value, {
    errorCorrectionLevel: 'M',
    margin: 1,
    width,
    color: { dark: '#062b24', light: '#ffffff' },
  })
}

export async function renderPng(svg: string, width: number, height: number): Promise<Blob> {
  const source = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }))
  try {
    if (document.fonts?.ready) await document.fonts.ready
    const image = new Image()
    image.crossOrigin = 'anonymous'
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve()
      image.onerror = () => reject(new Error('Unable to render the certificate image.'))
      image.src = source
    })
    try {
      await image.decode()
    } catch {
      // Safari can reject decode() for SVG images that have already loaded.
    }
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Image export is not available in this browser.')
    context.drawImage(image, 0, 0)
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Unable to create the image.'))), 'image/png')
    })
  } finally {
    URL.revokeObjectURL(source)
  }
}

export function saveFile(file: File) {
  const url = URL.createObjectURL(file)
  const link = document.createElement('a')
  link.href = url
  link.download = file.name
  link.rel = 'noopener'
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000)
}

export async function shareImage(file: File, title: string, text: string): Promise<'shared' | 'downloaded'> {
  if (navigator.canShare?.({ files: [file] }) && navigator.share) {
    await navigator.share({ files: [file], title, text })
    return 'shared'
  }
  saveFile(file)
  return 'downloaded'
}

export type PopupPosterInput = {
  kind: 'deposit' | 'withdrawal'
  holder: string
  amountValue: string
  asset: string
  network?: string | null
  status: string
  verified: boolean
  reference: string
  date: string
  proofId: string
  addressMasked?: string | null
  txHash?: string | null
  explorerName: string
  explorerUrl?: string | null
  siteHost: string
  qrDataUrl?: string | null
  accentA: string
  accentB: string
}

const shorten = (value: string, max: number) => (value.length > max ? `${value.slice(0, max - 1)}…` : value)

export function popupPosterSvg(input: PopupPosterInput): string {
  const deposit = input.kind === 'deposit'
  const kindLabel = deposit ? 'DEPOSIT' : 'WITHDRAWAL'
  const statusLabel = (input.status || (deposit ? 'Credited' : 'Paid')).toUpperCase()
  const headline = deposit ? 'YOU DEPOSITED' : 'YOU WITHDREW'
  const receiptLabel = deposit ? 'DEPOSIT RECEIPT' : 'WITHDRAWAL RECEIPT'
  const statusStickerWidth = Math.max(deposit ? 250 : 220, 50 + statusLabel.length * 22)
  const statusGrowth = statusStickerWidth - (deposit ? 250 : 220)
  const kindStickerX = (deposit ? 300 : 280) - statusGrowth / 2
  const kindStickerWidth = deposit ? 240 : 320
  const statusStickerX = Math.min(deposit ? 515 : 580, 1040 - statusStickerWidth)
  const amountValue = shorten(input.amountValue || '0', 14)
  const amountSize = amountValue.length > 10 ? 104 : amountValue.length > 8 ? 120 : 140
  const asset = xml(input.asset || 'USDT')
  const network = input.network ? xml(input.network) : 'ON-CHAIN'
  const assetLine = `${asset}${input.network ? ` · ${network}` : ''}`
  const holder = shorten(input.holder || 'Madallion member', 30)
  const reference = shorten(input.reference || 'Ledger entry', 28)
  const date = shorten(input.date || 'Today', 24)
  const proofId = shorten(input.proofId || 'Pending', 30)
  const txHash = input.txHash ? xml(input.txHash) : 'Awaiting transaction hash'
  const txHashSize = input.txHash && String(input.txHash).length > 56 ? 12 : 17
  const explorerNameRaw = input.explorerName || 'Block explorer'
  const explorerName = xml(explorerNameRaw)
  const explorerUrl = input.explorerUrl ? xml(shorten(input.explorerUrl, 62)) : 'Explorer link available after broadcast'
  const qrLabel = input.explorerUrl ? `SCAN TO OPEN ${explorerNameRaw.toUpperCase()}` : 'SCAN TO VERIFY'
  const siteHost = shorten(input.siteHost || 'madallion.fund', 30)
  const plansDisplay = shorten(`${siteHost}/plans`, 40)
  const statusWidth = Math.min(340, 90 + statusLabel.length * 14)
  const statusX = 540 - statusWidth / 2
  const verifyColor = input.verified ? '#B9F47F' : '#F5B84B'
  const verifyLabel = input.verified ? 'VERIFIED' : 'PENDING'
  const qr = input.qrDataUrl
    ? `<image href="${input.qrDataUrl}" x="828" y="1448" width="134" height="134"/>`
    : `<rect x="828" y="1448" width="134" height="134" rx="12" fill="#ffffff"/><text x="895" y="1523" text-anchor="middle" fill="#06130F" font-family="Arial,Helvetica,sans-serif" font-size="16" font-weight="700">QR</text>`
  const addressLine = input.addressMasked ? `${deposit ? 'Deposit wallet' : 'Payout wallet'}: ${xml(input.addressMasked)} · ` : ''

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1920" viewBox="0 0 1080 1920">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop stop-color="#06130F"/>
      <stop offset=".52" stop-color="#0B2B23"/>
      <stop offset="1" stop-color="#06130F"/>
    </linearGradient>
    <radialGradient id="glow" cx="50%" cy="0%" r="72%">
      <stop stop-color="${input.accentB}" stop-opacity=".24"/>
      <stop offset="1" stop-color="${input.accentB}" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="accent" x1="0" y1="0" x2="1" y2="0">
      <stop stop-color="${input.accentB}"/>
      <stop offset="1" stop-color="${input.accentA}"/>
    </linearGradient>
    <linearGradient id="gold" x1="0" y1="0" x2="1" y2="1">
      <stop stop-color="#FFE9BD"/>
      <stop offset=".46" stop-color="#F5B84B"/>
      <stop offset="1" stop-color="#B57A1E"/>
    </linearGradient>
    <pattern id="grid" width="54" height="54" patternUnits="userSpaceOnUse">
      <path d="M54 0H0V54" fill="none" stroke="#ffffff" stroke-opacity=".045"/>
    </pattern>
    <filter id="soft" x="-50%" y="-50%" width="200%" height="200%">
      <feGaussianBlur stdDeviation="70"/>
    </filter>
  </defs>

  <rect width="1080" height="1920" fill="url(#bg)"/>
  <rect width="1080" height="1920" fill="url(#grid)"/>
  <rect width="1080" height="1920" fill="url(#glow)"/>
  <circle cx="540" cy="0" r="480" fill="${input.accentB}" opacity=".12" filter="url(#soft)"/>
  <path d="M-40 1650C210 1530 310 1740 560 1636s340-180 560-40" fill="none" stroke="${input.accentB}" stroke-opacity=".08" stroke-width="82"/>
  <rect x="30" y="30" width="1020" height="1860" rx="44" fill="none" stroke="${input.accentA}" stroke-opacity=".2" stroke-dasharray="2 8"/>
  <g transform="rotate(-24 540 960)" fill="${input.accentA}" fill-opacity=".035" font-family="Arial,Helvetica,sans-serif" font-size="54" font-weight="700" letter-spacing="18" text-anchor="middle">
    <text x="540" y="960">MADALLION FUND</text>
  </g>

  <g transform="translate(108 112)">
    <circle r="30" fill="${input.accentB}" fill-opacity=".16" stroke="${input.accentB}" stroke-opacity=".5"/>
    <text x="0" y="10" text-anchor="middle" fill="${input.accentA}" font-family="Arial,Helvetica,sans-serif" font-size="26" font-weight="700">M</text>
  </g>
  <text x="154" y="123" fill="#ffffff" font-family="Arial,Helvetica,sans-serif" font-size="30" font-weight="700">Madallion <tspan fill="#B9F47F">Fund</tspan></text>
  <rect x="740" y="84" width="268" height="52" rx="26" fill="${input.accentB}" fill-opacity=".12" stroke="${input.accentA}" stroke-opacity=".4"/>
  <text x="874" y="117" text-anchor="middle" fill="${input.accentA}" font-family="Arial,Helvetica,sans-serif" font-size="15" font-weight="700" letter-spacing="2">${receiptLabel}</text>

  <g transform="translate(${kindStickerX} 196) rotate(-6)">
    <rect width="${kindStickerWidth}" height="76" rx="10" fill="#ffffff"/>
    <text x="${kindStickerWidth / 2}" y="51" text-anchor="middle" fill="#06130F" font-family="Arial,Helvetica,sans-serif" font-size="34" font-weight="900">${kindLabel}</text>
  </g>
  <g transform="translate(${statusStickerX} 204) rotate(4)">
    <rect width="${statusStickerWidth}" height="76" rx="10" fill="#B9F47F"/>
    <text x="${statusStickerWidth / 2}" y="51" text-anchor="middle" fill="#06130F" font-family="Arial,Helvetica,sans-serif" font-size="34" font-weight="900">${xml(statusLabel)}</text>
  </g>

  <circle cx="540" cy="440" r="125" fill="url(#gold)" opacity=".98"/>
  <circle cx="540" cy="440" r="100" fill="#06130F" fill-opacity=".93" stroke="#0B4537" stroke-width="10"/>
  <text x="540" y="468" text-anchor="middle" fill="#E7D3A1" font-family="Arial,Helvetica,sans-serif" font-size="64" font-weight="700">${asset === 'USDC' ? '$' : '₮'}</text>
  <rect x="640" y="330" width="110" height="40" rx="20" fill="#B9F47F"/>
  <text x="695" y="357" text-anchor="middle" fill="#06130F" font-family="Arial,Helvetica,sans-serif" font-size="16" font-weight="900" letter-spacing="1">${asset}</text>
  <rect x="390" y="500" width="160" height="40" rx="20" fill="#06130F" stroke="${input.accentA}" stroke-opacity=".45"/>
  <text x="470" y="527" text-anchor="middle" fill="${input.accentA}" font-family="Arial,Helvetica,sans-serif" font-size="16" font-weight="700" letter-spacing="1">${network}</text>

  <text x="540" y="650" text-anchor="middle" fill="#ffffff" fill-opacity=".86" font-family="Arial,Helvetica,sans-serif" font-size="30" font-weight="700" letter-spacing="8">${headline}</text>
  <text x="540" y="800" text-anchor="middle" fill="#E7D3A1" font-family="Arial,Helvetica,sans-serif" font-size="${amountSize}" font-weight="900">${xml(amountValue)}</text>
  <text x="540" y="850" text-anchor="middle" fill="#ffffff" fill-opacity=".7" font-family="Arial,Helvetica,sans-serif" font-size="24" font-weight="700" letter-spacing="4">${assetLine}</text>

  <rect x="${statusX}" y="880" width="${statusWidth}" height="46" rx="23" fill="${input.accentB}" fill-opacity=".14" stroke="${input.accentA}" stroke-opacity=".4"/>
  <circle cx="${statusX + 28}" cy="903" r="6" fill="${verifyColor}"/>
  <text x="${statusX + 46}" y="910" fill="${input.accentA}" font-family="Arial,Helvetica,sans-serif" font-size="15" font-weight="700" letter-spacing="2">${xml(statusLabel)}</text>

  <text x="540" y="962" text-anchor="middle" fill="#A8C7B8" font-family="Arial,Helvetica,sans-serif" font-size="18">Issued to ${xml(holder)}</text>

  <rect x="72" y="992" width="450" height="112" rx="22" fill="#ffffff" fill-opacity=".045" stroke="#ffffff" stroke-opacity=".1"/>
  <text x="100" y="1030" fill="#94A69D" font-family="Arial,Helvetica,sans-serif" font-size="15" font-weight="700" letter-spacing="3">AMOUNT</text>
  <text x="100" y="1076" fill="#F3F6F2" font-family="Arial,Helvetica,sans-serif" font-size="22" font-weight="700">${xml(amountValue)} ${asset}</text>

  <rect x="558" y="992" width="450" height="112" rx="22" fill="#ffffff" fill-opacity=".045" stroke="#ffffff" stroke-opacity=".1"/>
  <text x="586" y="1030" fill="#94A69D" font-family="Arial,Helvetica,sans-serif" font-size="15" font-weight="700" letter-spacing="3">NETWORK</text>
  <text x="586" y="1076" fill="#F3F6F2" font-family="Arial,Helvetica,sans-serif" font-size="22" font-weight="700">${network}</text>

  <rect x="72" y="1128" width="450" height="112" rx="22" fill="#ffffff" fill-opacity=".045" stroke="#ffffff" stroke-opacity=".1"/>
  <text x="100" y="1166" fill="#94A69D" font-family="Arial,Helvetica,sans-serif" font-size="15" font-weight="700" letter-spacing="3">REFERENCE</text>
  <text x="100" y="1212" fill="#F3F6F2" font-family="Arial,Helvetica,sans-serif" font-size="22" font-weight="700">${xml(reference)}</text>

  <rect x="558" y="1128" width="450" height="112" rx="22" fill="#ffffff" fill-opacity=".045" stroke="#ffffff" stroke-opacity=".1"/>
  <text x="586" y="1166" fill="#94A69D" font-family="Arial,Helvetica,sans-serif" font-size="15" font-weight="700" letter-spacing="3">DATE</text>
  <text x="586" y="1212" fill="#F3F6F2" font-family="Arial,Helvetica,sans-serif" font-size="22" font-weight="700">${xml(date)}</text>

  <text x="540" y="1284" text-anchor="middle" fill="#94A69D" font-family="'Courier New',monospace" font-size="16">${addressLine}Proof ID: ${xml(proofId)}</text>

  <rect x="72" y="1322" width="936" height="350" rx="32" fill="${input.accentB}" fill-opacity=".1" stroke="${input.accentA}" stroke-opacity=".42"/>
  <rect x="72" y="1322" width="10" height="350" rx="5" fill="url(#accent)"/>
  <g transform="translate(132 1358)">
    <circle r="18" fill="${input.accentB}" fill-opacity=".16" stroke="${input.accentA}" stroke-opacity=".4"/>
    <path d="M-8 0l5 5 11-12" fill="none" stroke="${input.accentA}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
  </g>
  <text x="164" y="1366" fill="${input.accentA}" font-family="Arial,Helvetica,sans-serif" font-size="17" font-weight="700" letter-spacing="4">ON-CHAIN VERIFICATION</text>
  <rect x="800" y="1336" width="160" height="42" rx="21" fill="${verifyColor}" fill-opacity=".14" stroke="${verifyColor}" stroke-opacity=".45"/>
  <text x="880" y="1364" text-anchor="middle" fill="${verifyColor}" font-family="Arial,Helvetica,sans-serif" font-size="14" font-weight="700" letter-spacing="2">${verifyLabel}</text>

  <text x="116" y="1436" fill="#ffffff" font-family="Arial,Helvetica,sans-serif" font-size="46" font-weight="700">${explorerName}</text>
  <text x="116" y="1480" fill="#789589" font-family="Arial,Helvetica,sans-serif" font-size="13" font-weight="700" letter-spacing="3">TRANSACTION HASH</text>
  <text x="116" y="1514" fill="${input.accentA}" font-family="'Courier New',monospace" font-size="${txHashSize}" font-weight="700">${txHash}</text>
  <text x="116" y="1550" fill="#9fc4b4" font-family="'Courier New',monospace" font-size="15">${explorerUrl}</text>

  <rect x="116" y="1572" width="620" height="54" rx="16" fill="${input.accentB}"/>
  <text x="426" y="1606" text-anchor="middle" fill="#06130F" font-family="Arial,Helvetica,sans-serif" font-size="18" font-weight="900" letter-spacing="2">VERIFY ON ${explorerName.toUpperCase()}</text>

  <text x="895" y="1430" text-anchor="middle" fill="#789589" font-family="Arial,Helvetica,sans-serif" font-size="11" font-weight="700" letter-spacing="1">${xml(qrLabel)}</text>
  <rect x="820" y="1442" width="150" height="150" rx="20" fill="#ffffff"/>
  ${qr}

  <text x="116" y="1640" fill="${input.accentA}" font-family="Arial,Helvetica,sans-serif" font-size="16" font-weight="700">${xml(siteHost)}</text>
  <text x="116" y="1664" fill="#A8C7B8" font-family="Arial,Helvetica,sans-serif" font-size="16" font-weight="700">Invest: ${xml(plansDisplay)}</text>

  <line x1="72" y1="1720" x2="1008" y2="1720" stroke="#ffffff" stroke-opacity=".1"/>
  <text x="72" y="1770" fill="#789589" font-family="Arial,Helvetica,sans-serif" font-size="16" font-weight="700" letter-spacing="3">MADALLION FUND · ${verifyLabel}</text>
  <text x="1008" y="1770" text-anchor="end" fill="#789589" font-family="Arial,Helvetica,sans-serif" font-size="16">${xml(siteHost)}</text>
  <text x="540" y="1812" text-anchor="middle" fill="#789589" font-family="Arial,Helvetica,sans-serif" font-size="15">No account access is shared. Scan the QR for on-chain proof.</text>
  <text x="540" y="1838" text-anchor="middle" fill="#789589" font-family="Arial,Helvetica,sans-serif" font-size="13">Public record: ${xml(siteHost)}/proof</text>
</svg>`
}

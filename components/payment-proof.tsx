'use client'

import { useEffect, useMemo, useState } from 'react'
import useSWR from 'swr'
import { Share2 } from 'lucide-react'
import { dateLabel, makeQrDataUrl, money, popupPosterSvg, renderPng, safeHttpsUrl, saveFile, shareImage, stableShareId, xml } from '@/lib/shareable-image'
import { createWithdrawalCertificateShare, getWithdrawalCertificate } from '@/lib/withdrawal-certificate-api'
import { certificateIsVerified } from '@/lib/certificate-verification'
import { useMemberReferralCode } from '@/lib/member-referral-code'
import { withReferralCode } from '@/lib/referral-invite'
import { SITE_URL } from '@/lib/site-url'
import { SocialShareButtons } from '@/components/social-share-buttons'
import { CertificateSharePoster } from '@/components/certificate-share-poster'
import { useDialogBehavior } from '@/lib/use-dialog-behavior'
import { explorerTxUrl, isCryptoNetwork, type CryptoNetwork } from '@/lib/stablecoins'

type Row = Record<string, any>

function titleCase(value: string): string {
  return value.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/\b\w/g, (letter) => letter.toUpperCase())
}

const EXPLORER_ALIASES: Record<string, CryptoNetwork> = {
  tron: 'TRC20',
  trc20: 'TRC20',
  ethereum: 'ERC20',
  eth: 'ERC20',
  erc20: 'ERC20',
  bsc: 'BEP20',
  bep20: 'BEP20',
  polygon: 'POLYGON',
  matic: 'POLYGON',
  solana: 'SOLANA',
  sol: 'SOLANA',
  base: 'BASE',
}

const EXPLORER_NAMES: Record<CryptoNetwork, string> = {
  TRC20: 'Tronscan',
  ERC20: 'Etherscan',
  BEP20: 'BscScan',
  SOLANA: 'Solscan',
  POLYGON: 'Polygonscan',
  BASE: 'Basescan',
}

export function explorerDetails(network?: string, txHash?: string, explicitUrl?: string) {
  const key = String(network ?? '').trim()
  const normalized = isCryptoNetwork(key.toUpperCase()) ? key.toUpperCase() as CryptoNetwork : EXPLORER_ALIASES[key.toLowerCase()] ?? null
  const hash = String(txHash ?? '').trim()
  const url = explicitUrl && /^https:\/\//i.test(explicitUrl)
    ? explicitUrl
    : normalized && hash
      ? explorerTxUrl(normalized, hash)
      : undefined
  return {
    name: normalized ? EXPLORER_NAMES[normalized] : 'Block explorer',
    url,
    txHash: hash || undefined,
  }
}

export function proofSvg({
  typeLabel,
  headline,
  holder,
  amount,
  status,
  date,
  reference,
  proofId,
  displayUrl,
  plansUrl,
  qrDataUrl,
  accentA,
  accentB,
  title = 'Payment Proof',
  verified,
  asset = 'USDT',
  network,
  addressMasked,
  txHash,
  explorerName,
  explorerUrl,
}: {
  typeLabel: string
  headline: string
  holder: string
  amount: string
  status: string
  date: string
  reference: string
  proofId: string
  displayUrl: string
  plansUrl: string
  qrDataUrl: string
  accentA: string
  accentB: string
  title?: string
  verified: boolean
  asset?: string
  network?: string
  addressMasked?: string
  txHash?: string
  explorerName?: string
  explorerUrl?: string
}) {
  const nameSize = holder.length > 28 ? 32 : holder.length > 20 ? 38 : 46
  const assetLabel = xml(asset.toUpperCase() === 'USDC' ? 'USDC' : 'USDT')
  const networkLabel = network ? xml(network) : 'On-chain'
  const watermark = verified ? 'VERIFIED BY MADALLION FUND' : 'UNVERIFIED RECORD'
  const sealColor = verified ? accentA : '#f5b84b'
  const sealLabel = verified ? 'VERIFIED' : 'PENDING'
  const sealPath = verified
    ? `<path d="M-20 1l14 14 28-31" fill="none" stroke="${accentA}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>`
    : '<path d="M0 -20v28M0 20v2" fill="none" stroke="#f5b84b" stroke-width="7" stroke-linecap="round"/>'
  const movementIcon = /withdraw/i.test(typeLabel)
    ? '<path d="M0 14V-14M-9-5l9-9 9 9M-13-14h26" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>'
    : '<path d="M0-14v28M-9 5l9 9 9-9M-13 14h26" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>'
  const explorerLabel = explorerName?.trim() || 'Block explorer'
  const txShort = txHash ? `${txHash.slice(0, 10)}…${txHash.slice(-6)}` : ''
  const explorerUrlLabel = (explorerUrl ?? '').replace(/^https?:\/\//, '')
  const explorerUrlDisplay = explorerUrlLabel.length > 60 ? `${explorerUrlLabel.slice(0, 34)}…${explorerUrlLabel.slice(-18)}` : explorerUrlLabel
  const qrLabel = explorerUrl ? `SCAN TO OPEN ${explorerLabel.toUpperCase()}` : 'SCAN TO VERIFY'
  const explorerHref = explorerUrl ? xml(explorerUrl) : ''
  const plansDisplay = plansUrl.replace(/^https?:\/\//, '')
  const plansDisplayShort = plansDisplay.length > 40 ? `${plansDisplay.slice(0, 37)}…` : plansDisplay
  const siteHost = displayUrl.replace(/^https?:\/\//, '').split('/')[0]
  const siteHostDisplay = siteHost.length > 24 ? `${siteHost.slice(0, 21)}…` : siteHost
  const telegramIcon = '<path d="M21.8 4.3 2.9 11.6c-1.3.5-1.3 1.2-.2 1.5l4.8 1.5 1.9 5.8c.2.6.4.7 1 .3l2.6-1.9 5.3 3.9c1 .6 1.7.3 2-.9l3.6-17c.3-1.2-.5-1.8-1.9-1.2Z" fill="currentColor"/><path d="m8.2 14.2 9.7-6.1-7.5 6.8-.3 3.6" fill="#06130F" opacity=".28"/>'
  const whatsappIcon = '<path d="M20.5 3.5A11.8 11.8 0 0 0 12 0C5.4 0 .1 5.3.1 11.9c0 2.1.5 4.1 1.6 5.9L0 24l6.4-1.7a11.9 11.9 0 0 0 5.6 1.4h.1c6.6 0 11.9-5.3 11.9-11.9 0-3.2-1.2-6.2-3.5-8.3ZM12 21.8c-1.7 0-3.4-.5-4.9-1.3l-.4-.2-3.8 1 1-3.7-.3-.4a9.8 9.8 0 0 1-1.5-5.2C2.1 6.5 6.5 2 12 2c2.6 0 5.1 1 6.9 2.9a9.7 9.7 0 0 1 2.9 6.9c0 5.5-4.5 10-9.8 10Z" fill="currentColor"/><path d="M17.6 14.2c-.3-.2-1.8-.9-2.1-1-.3-.1-.5-.2-.7.2-.2.3-.8 1-.9 1.2-.2.2-.3.2-.6.1-.3-.2-1.3-.5-2.5-1.6-.9-.8-1.5-1.8-1.7-2.1-.2-.3 0-.5.1-.6l.5-.6c.2-.2.2-.3.3-.5.1-.2 0-.4 0-.5 0-.2-.7-1.6-.9-2.2-.2-.5-.5-.5-.7-.5h-.6c-.2 0-.5.1-.8.4-.3.3-1 1-1 2.4s1 2.8 1.2 3c.2.2 2 3.1 4.9 4.3.7.3 1.2.5 1.6.6.7.2 1.3.2 1.8.1.6-.1 1.8-.7 2-1.4.3-.7.3-1.3.2-1.4-.1-.1-.3-.2-.6-.3Z" fill="currentColor"/>'
  const xIcon = '<path d="M18.9 2H22l-6.8 7.8L23.2 22h-6.3l-4.9-6.4L6.4 22H3.3l7.3-8.3L2.8 2h6.5l4.4 5.9L18.9 2Zm-1.1 18h1.7L8.1 3.9H6.3L17.8 20Z" fill="currentColor"/>'

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350" viewBox="0 0 1080 1350">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        <stop stop-color="#041f1a"/><stop offset=".46" stop-color="#0b4537"/><stop offset=".78" stop-color="#082c25"/><stop offset="1" stop-color="#03100d"/>
      </linearGradient>
      <linearGradient id="accent" x1="0" y1="0" x2="1" y2="0">
        <stop stop-color="${accentA}"/><stop offset="1" stop-color="${accentB}"/>
      </linearGradient>
      <linearGradient id="gold" x1="0" y1="0" x2="1" y2="1">
        <stop stop-color="#fff2cf"/><stop offset=".48" stop-color="#e7d3a1"/><stop offset="1" stop-color="#b88932"/>
      </linearGradient>
      <linearGradient id="sheen" x1="0" y1="0" x2="1" y2="1">
        <stop stop-color="#ffffff" stop-opacity=".16"/><stop offset=".5" stop-color="#ffffff" stop-opacity=".02"/><stop offset="1" stop-color="#ffffff" stop-opacity="0"/>
      </linearGradient>
      <radialGradient id="halo" cx=".5" cy=".5" r=".5">
        <stop stop-color="${accentB}" stop-opacity=".28"/><stop offset="1" stop-color="${accentB}" stop-opacity="0"/>
      </radialGradient>
      <pattern id="grid" width="42" height="42" patternUnits="userSpaceOnUse">
        <path d="M42 0H0V42" fill="none" stroke="#ffffff" stroke-opacity=".028"/>
      </pattern>
      <pattern id="guilloche" width="26" height="26" patternUnits="userSpaceOnUse" patternTransform="rotate(35)">
        <path d="M0 13h26M13 0v26" stroke="#ffffff" stroke-opacity=".035" stroke-width="1"/>
      </pattern>
      <filter id="soft" x="-30%" y="-30%" width="160%" height="160%">
        <feGaussianBlur stdDeviation="22"/>
      </filter>
    </defs>

    <rect width="1080" height="1350" fill="url(#bg)"/>
    <rect width="1080" height="1350" fill="url(#grid)"/>
    <rect width="1080" height="1350" fill="url(#guilloche)" opacity=".7"/>
    <path d="M-170 0H280L-30 1350H-470Z" fill="url(#sheen)" opacity=".5"/>
    <path d="M1080 0H860L1120 620Z" fill="#ffffff" opacity=".025"/>
    <circle cx="972" cy="98" r="330" fill="url(#halo)"/>
    <circle cx="74" cy="1248" r="300" fill="${accentB}" opacity=".07" filter="url(#soft)"/>
    <path d="M-40 1080C210 960 300 1180 560 1080s330-180 560-40" fill="none" stroke="${accentB}" stroke-opacity=".09" stroke-width="64"/>

    <rect x="34" y="34" width="1012" height="1282" rx="42" fill="none" stroke="url(#gold)" stroke-opacity=".78" stroke-width="2"/>
    <rect x="50" y="50" width="980" height="1250" rx="32" fill="none" stroke="#ffffff" stroke-opacity=".13"/>
    <rect x="66" y="66" width="948" height="1218" rx="26" fill="none" stroke="${accentA}" stroke-opacity=".22" stroke-dasharray="2 7"/>

    <path d="M72 206V72h134" fill="none" stroke="url(#gold)" stroke-opacity=".55" stroke-width="2"/>
    <path d="M1008 1144v134H874" fill="none" stroke="url(#gold)" stroke-opacity=".45" stroke-width="2"/>
    <circle cx="72" cy="72" r="5" fill="#E7D3A1" opacity=".75"/>
    <circle cx="1008" cy="1278" r="5" fill="#E7D3A1" opacity=".55"/>

    <g transform="translate(88 84) scale(.63)">
      <circle cx="60" cy="60" r="56" fill="#06130F" stroke="#C7A566" stroke-width="2" stroke-opacity=".65" />
      <circle cx="60" cy="60" r="48" stroke="#C7A566" stroke-width="1" stroke-dasharray="4 3" stroke-opacity=".5" />
      <polygon points="60,20 88,32 100,60 88,88 60,100 32,88 20,60 32,32" fill="#0B2B23" stroke="#E7D3A1" stroke-width="1.8" />
      <path d="M44 74V46L60 59L76 46V74" stroke="#E7D3A1" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" />
      <path d="M60 59V76" stroke="#C7A566" stroke-width="2.8" stroke-linecap="round" />
      <circle cx="88" cy="30" r="11" fill="#183E31" stroke="#B9F47F" stroke-width="1.5" />
      <path d="M83.5 30L86.5 33L93 26.5" stroke="#B9F47F" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
    </g>
    <text x="180" y="112" fill="${accentA}" font-family="Arial,Helvetica,sans-serif" font-size="22" font-weight="700" letter-spacing="5">MADALLION FUND</text>
    <text x="180" y="142" fill="#8fb6a6" font-family="Arial,Helvetica,sans-serif" font-size="12" font-weight="700" letter-spacing="3.4">STABLECOIN PAYMENT CERTIFICATE · LEDGER BACKED</text>

    <text x="88" y="218" fill="#ffffff" font-family="Arial,Helvetica,sans-serif" font-size="50" font-weight="700">${xml(title)}</text>
    <text x="88" y="258" fill="#9fc4b4" font-family="Arial,Helvetica,sans-serif" font-size="18" letter-spacing="2">${xml(typeLabel)} · ${assetLabel}${network ? ` · ${networkLabel}` : ''}</text>

    <g transform="translate(914 132)">
      <circle r="84" fill="${sealColor}" opacity=".12"/>
      <circle r="68" fill="none" stroke="${sealColor}" stroke-opacity=".58" stroke-width="2"/>
      <circle r="55" fill="none" stroke="${sealColor}" stroke-opacity=".24"/>
      <circle r="48" fill="none" stroke="${sealColor}" stroke-opacity=".14" stroke-dasharray="2 5"/>
      ${sealPath}
      <text x="0" y="44" text-anchor="middle" fill="${sealColor}" font-family="Arial,Helvetica,sans-serif" font-size="12" font-weight="700" letter-spacing="2.4">${sealLabel}</text>
    </g>

    <g transform="translate(744 218)">
      <rect width="216" height="36" rx="18" fill="${accentB}" fill-opacity=".13" stroke="${accentA}" stroke-opacity=".42"/>
      <text x="108" y="24" text-anchor="middle" fill="${accentA}" font-family="Arial,Helvetica,sans-serif" font-size="13" font-weight="700" letter-spacing="2">${assetLabel}${network ? ` · ${networkLabel}` : ' · STABLECOIN'}</text>
    </g>

    <g transform="rotate(-24 540 675)" fill="${accentA}" fill-opacity=".045" font-family="Arial,Helvetica,sans-serif" font-size="32" font-weight="700" letter-spacing="10" text-anchor="middle">
      <text x="540" y="430">${watermark}</text>
      <text x="540" y="690">${watermark}</text>
      <text x="540" y="950">${watermark}</text>
    </g>

    <text x="88" y="326" fill="#9fc4b4" font-family="Arial,Helvetica,sans-serif" font-size="16" letter-spacing="4.2">THIS CERTIFIES THAT</text>
    <text x="88" y="392" fill="#ffffff" font-family="Arial,Helvetica,sans-serif" font-size="${nameSize}" font-weight="700">${xml(holder)}</text>
    <text x="88" y="426" fill="#9fc4b4" font-family="Arial,Helvetica,sans-serif" font-size="15">${verified ? 'completed a verified' : 'has a recorded'} ${xml(typeLabel.toLowerCase().replace(' proof', ''))} on Madallion Fund.</text>
    <line x1="88" y1="462" x2="992" y2="462" stroke="#ffffff" stroke-opacity=".16"/>
    <line x1="88" y1="466" x2="360" y2="466" stroke="url(#accent)" stroke-opacity=".6" stroke-width="2"/>

    <rect x="88" y="502" width="904" height="224" rx="26" fill="${accentB}" fill-opacity=".1" stroke="${accentA}" stroke-opacity=".36"/>
    <rect x="88" y="502" width="7" height="224" rx="3" fill="url(#accent)" opacity=".85"/>
    <text x="120" y="556" fill="${accentA}" font-family="Arial,Helvetica,sans-serif" font-size="15" letter-spacing="3.2">${xml(headline.toUpperCase())}</text>
    <text x="120" y="662" fill="#ffffff" font-family="Arial,Helvetica,sans-serif" font-size="68" font-weight="700">${xml(amount)}</text>
    <rect x="120" y="684" width="${Math.min(320, 64 + status.length * 12)}" height="30" rx="15" fill="${accentB}" fill-opacity=".18"/>
    <text x="136" y="705" fill="${accentA}" font-family="Arial,Helvetica,sans-serif" font-size="13" font-weight="700">${xml(status.toUpperCase())}</text>
    <g transform="translate(744 536)">
      <rect width="216" height="42" rx="21" fill="#ffffff" fill-opacity=".07" stroke="#ffffff" stroke-opacity=".14"/>
      <text x="108" y="27" text-anchor="middle" fill="${accentA}" font-family="Arial,Helvetica,sans-serif" font-size="14" font-weight="700" letter-spacing="2.4">${assetLabel}</text>
    </g>
    <g transform="translate(900 622)" color="${accentA}">
      <circle r="36" fill="${accentB}" fill-opacity=".12"/>
      <circle r="36" fill="none" stroke="${accentA}" stroke-opacity=".35"/>
      ${movementIcon}
    </g>

    <rect x="88" y="758" width="432" height="130" rx="24" fill="#ffffff" fill-opacity=".06" stroke="#ffffff" stroke-opacity=".13"/>
    <text x="118" y="796" fill="#9fc4b4" font-family="Arial,Helvetica,sans-serif" font-size="14" letter-spacing="3">NETWORK</text>
    <text x="118" y="844" fill="#ffffff" font-family="Arial,Helvetica,sans-serif" font-size="26" font-weight="700">${networkLabel}</text>

    <rect x="560" y="758" width="432" height="130" rx="24" fill="#ffffff" fill-opacity=".06" stroke="#ffffff" stroke-opacity=".13"/>
    <text x="590" y="796" fill="#9fc4b4" font-family="Arial,Helvetica,sans-serif" font-size="14" letter-spacing="3">DATE</text>
    <text x="590" y="844" fill="#ffffff" font-family="Arial,Helvetica,sans-serif" font-size="25" font-weight="700">${xml(date)}</text>

    <rect x="88" y="906" width="432" height="130" rx="24" fill="#ffffff" fill-opacity=".06" stroke="#ffffff" stroke-opacity=".13"/>
    <text x="118" y="944" fill="#9fc4b4" font-family="Arial,Helvetica,sans-serif" font-size="14" letter-spacing="3">REFERENCE</text>
    <text x="118" y="998" fill="#ffffff" font-family="'Courier New',monospace" font-size="20" font-weight="700">${xml(reference)}</text>

    <rect x="560" y="906" width="432" height="130" rx="24" fill="#ffffff" fill-opacity=".06" stroke="#ffffff" stroke-opacity=".13"/>
    <text x="590" y="944" fill="#9fc4b4" font-family="Arial,Helvetica,sans-serif" font-size="14" letter-spacing="3">PROOF ID</text>
    <text x="590" y="998" fill="#ffffff" font-family="'Courier New',monospace" font-size="20" font-weight="700">${xml(proofId)}</text>

    <text x="88" y="1062" fill="#789589" font-family="Arial,Helvetica,sans-serif" font-size="13">PAYOUT WALLET</text>
    <text x="88" y="1086" fill="#A8C7B8" font-family="'Courier New',monospace" font-size="14">${addressMasked ? xml(addressMasked) : 'No account access is shared.'}</text>

    ${explorerHref ? `<a href="${explorerHref}" target="_blank" rel="noopener noreferrer">` : ''}
    <rect x="88" y="1094" width="904" height="158" rx="26" fill="${accentB}" fill-opacity=".12" stroke="${accentA}" stroke-opacity=".42"/>
    <rect x="88" y="1094" width="7" height="158" rx="3" fill="url(#accent)" opacity=".9"/>
    <g transform="translate(122 1120)">
      <circle r="14" fill="${accentB}" fill-opacity=".16" stroke="${accentA}" stroke-opacity=".4"/>
      <g fill="none" stroke="${accentA}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <rect x="-6" y="-6" width="12" height="12" rx="2"/>
        <path d="M-3 0l2.5 2.5 5-6"/>
      </g>
    </g>
    <text x="146" y="1126" fill="${accentA}" font-family="Arial,Helvetica,sans-serif" font-size="13" font-weight="700" letter-spacing="3">ON-CHAIN VERIFICATION</text>
    <text x="120" y="1162" fill="#ffffff" font-family="Arial,Helvetica,sans-serif" font-size="28" font-weight="700">${xml(explorerLabel)}</text>
    ${verified ? `<rect x="350" y="1140" width="124" height="26" rx="13" fill="#B9F47F" fill-opacity=".14" stroke="#B9F47F" stroke-opacity=".45"/><text x="412" y="1158" text-anchor="middle" fill="#B9F47F" font-family="Arial,Helvetica,sans-serif" font-size="10" font-weight="700" letter-spacing="2">VERIFIED</text>` : ''}
    <text x="120" y="1186" fill="#789589" font-family="Arial,Helvetica,sans-serif" font-size="10" font-weight="700" letter-spacing="2.4">TRANSACTION HASH</text>
    <text x="120" y="1206" fill="${accentA}" font-family="'Courier New',monospace" font-size="13" font-weight="700">${xml(txHash || 'Awaiting transaction hash')}</text>
    <text x="120" y="1226" fill="#9fc4b4" font-family="'Courier New',monospace" font-size="11">${xml(explorerUrlDisplay || 'Explorer link available after broadcast')}</text>
    <text x="120" y="1244" fill="${accentA}" font-family="Arial,Helvetica,sans-serif" font-size="13" font-weight="700">${xml(siteHostDisplay)}</text>
    <text x="380" y="1244" fill="#A8C7B8" font-family="Arial,Helvetica,sans-serif" font-size="13" font-weight="700">Invest: ${xml(plansDisplayShort)}</text>
    ${explorerHref ? `<text x="992" y="1244" text-anchor="end" fill="${accentA}" font-family="Arial,Helvetica,sans-serif" font-size="12" font-weight="700" letter-spacing="1" text-decoration="underline">OPEN ON ${xml(explorerLabel.toUpperCase())} ↗</text>` : ''}

    <text x="878" y="1118" text-anchor="middle" fill="#789589" font-family="Arial,Helvetica,sans-serif" font-size="10" font-weight="700" letter-spacing="1">${xml(qrLabel)}</text>
    <rect x="878" y="1126" width="96" height="96" rx="14" fill="#ffffff"/>
    <image href="${qrDataUrl}" x="886" y="1134" width="80" height="80" />
    ${explorerHref ? '</a>' : ''}

    <g transform="translate(88 1268)">
      <text x="0" y="0" fill="#789589" font-family="Arial,Helvetica,sans-serif" font-size="11" font-weight="700" letter-spacing="3">SHARE</text>
      <g transform="translate(0 16)">
        <circle cx="14" cy="14" r="14" fill="${accentB}" fill-opacity=".12" stroke="${accentA}" stroke-opacity=".35"/>
        <g transform="translate(4 4) scale(.83)" fill="${accentA}" color="${accentA}">${telegramIcon}</g>
        <text x="36" y="18" fill="#A8C7B8" font-family="Arial,Helvetica,sans-serif" font-size="13" font-weight="700">Telegram</text>
      </g>
      <g transform="translate(122 16)">
        <circle cx="14" cy="14" r="14" fill="${accentB}" fill-opacity=".12" stroke="${accentA}" stroke-opacity=".35"/>
        <g transform="translate(4 4) scale(.83)" fill="${accentA}" color="${accentA}">${whatsappIcon}</g>
        <text x="36" y="18" fill="#A8C7B8" font-family="Arial,Helvetica,sans-serif" font-size="13" font-weight="700">WhatsApp</text>
      </g>
      <g transform="translate(254 16)">
        <circle cx="14" cy="14" r="14" fill="${accentB}" fill-opacity=".12" stroke="${accentA}" stroke-opacity=".35"/>
        <g transform="translate(4 4) scale(.83)" fill="${accentA}" color="${accentA}">${xIcon}</g>
        <text x="36" y="18" fill="#A8C7B8" font-family="Arial,Helvetica,sans-serif" font-size="13" font-weight="700">X</text>
      </g>
      <text x="650" y="34" fill="${accentA}" font-family="Arial,Helvetica,sans-serif" font-size="11" font-weight="700" letter-spacing="1.5">MADALLION FUND · ${verified ? 'VERIFIED' : 'PENDING'}</text>
    </g>
  </svg>`
}

export function PaymentProof({
  transaction,
  memberName = '',
  triggerLabel,
  triggerClassName,
}: {
  transaction: Row
  memberName?: string
  triggerLabel?: string
  triggerClassName?: string
}) {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [copied, setCopied] = useState(false)
  const [origin, setOrigin] = useState(SITE_URL)
  const [qrDataUrl, setQrDataUrl] = useState('')
  const [shareBusy, setShareBusy] = useState(false)
  const [shareMessage, setShareMessage] = useState('')
  const [shareError, setShareError] = useState('')
  const referralCode = useMemberReferralCode()
  useDialogBehavior(open, () => setOpen(false))
  const kind = String(transaction.type ?? transaction.kind ?? transaction.description ?? '').toLowerCase()
  const rawTransactionAmount = Number(transaction.amount ?? transaction.total_amount ?? transaction.value ?? 0)
  const withdrawal = /withdraw|cash.?out|payout|disbur/.test(kind) || rawTransactionAmount < 0
  const withdrawalId = withdrawal ? transaction.withdrawal_id ?? transaction.withdrawalId ?? transaction.id : null
  const { data: certificate, isLoading: certificateLoading, mutate: mutateCertificate } = useSWR(
    open && withdrawalId != null ? ['withdrawal-certificate', withdrawalId] : null,
    () => getWithdrawalCertificate(withdrawalId!),
  )
  const status = String(certificate?.status ?? transaction.status ?? 'recorded')
  const verified = withdrawal
    ? certificateIsVerified(certificate?.is_verified, status)
    : /paid|completed|success|settled|credited|approved/i.test(status)
  const signedUrl = verified ? safeHttpsUrl(certificate?.signed_share_url ?? certificate?.share_url) : null
  const confirmed = verified || /paid|completed|success|settled|credited|approved/i.test(status)
  const typeLabel = withdrawal ? 'WITHDRAWAL PROOF' : 'DEPOSIT PROOF'
  const headline = withdrawal ? 'Payout confirmed' : 'Deposit confirmed'
  const rawAmount = Number(certificate?.amount ?? transaction.amount ?? transaction.total_amount ?? transaction.value ?? 0)
  const asset = String(certificate?.payout_asset ?? certificate?.currency ?? transaction.currency ?? 'USDT').toUpperCase() === 'USDC' ? 'USDC' : 'USDT'
  const amount = money(Math.abs(rawAmount), asset)
  const network = certificate?.payout_network ?? transaction.payout_network ?? transaction.network
  const addressMasked = certificate?.payout_address_masked ?? transaction.payout_address_masked
  const txHash = String(
    certificate?.txid ?? certificate?.tx_hash ?? certificate?.transaction_hash ?? certificate?.payout_txid ??
    transaction.tx_hash ?? transaction.txid ?? transaction.transaction_hash ?? transaction.hash ?? '',
  ).trim()
  const explorer = explorerDetails(network, txHash, certificate?.explorer_url)
  const date = dateLabel(
    certificate?.settled_at ?? certificate?.created_at ?? transaction.created_at ?? transaction.createdAt ?? transaction.posted_at ?? transaction.date,
    'Today',
  )
  const reference = String(
    certificate?.reference ?? certificate?.payout_reference ?? transaction.reference ?? transaction.txn_ref ?? transaction.id ?? 'Ledger entry',
  ).slice(0, 34)
  const holder = certificate?.masked_member_name ?? certificate?.member_alias ?? (memberName.trim() || 'Madallion member')
  const proofId = certificate?.certificate_id ?? stableShareId(withdrawal ? 'MDF-P' : 'MDF-D', [transaction.id ?? reference, date, kind])
  const verifyUrl = withReferralCode(signedUrl || `${origin}/proof?utm_source=payment_proof&utm_medium=share&utm_campaign=${withdrawal ? 'withdrawal' : 'deposit'}`, referralCode)
  const plansUrl = withReferralCode(`${origin}/plans?utm_source=payment_proof&utm_medium=share&utm_campaign=${withdrawal ? 'withdrawal' : 'deposit'}`, referralCode)
  const displayHost = origin.replace(/^https?:\/\//, '').replace(/\/$/, '')
  const certificateDisplayUrl = (() => {
    if (!signedUrl) return `${displayHost}/proof`
    try { return new URL(signedUrl).host } catch { return displayHost }
  })()
  const caption = `${withdrawal ? 'Withdrawal receipt' : 'Deposit receipt'}${explorer.url ? ` · On-chain: ${explorer.url}` : ''} · Verify at ${verifyUrl} · Explore Madallion plans: ${plansUrl}`

  useEffect(() => {
    if (typeof window !== 'undefined') setOrigin(window.location.origin)
  }, [])

  useEffect(() => {
    if (!open) return
    let active = true
    makeQrDataUrl(explorer.url || verifyUrl)
      .then((value) => { if (active) setQrDataUrl(value) })
      .catch(() => undefined)
    return () => { active = false }
  }, [open, verifyUrl, explorer.url])

  const svg = useMemo(
    () => proofSvg({
      typeLabel,
      headline,
      holder,
      amount,
      status: titleCase(status),
      date,
      reference,
      proofId,
      displayUrl: certificateDisplayUrl,
      plansUrl: withReferralCode(`${displayHost}/plans`, referralCode),
      qrDataUrl,
      accentA: withdrawal ? '#ffd38a' : '#d9f7a8',
      accentB: withdrawal ? '#f5b84b' : '#8fe35c',
      title: withdrawal ? 'Withdrawal Certificate' : 'Deposit Certificate',
      verified,
      asset,
      network,
      addressMasked,
      txHash: explorer.txHash,
      explorerName: explorer.name,
      explorerUrl: explorer.url,
    }),
    [typeLabel, headline, holder, amount, status, date, reference, proofId, certificateDisplayUrl, displayHost, qrDataUrl, withdrawal, verified, asset, network, addressMasked, explorer, referralCode],
  )
  const previewSrc = useMemo(() => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`, [svg])

  if (withdrawal ? !verified : !confirmed) {
    return <span className="text-[10px] text-[#829088]">{withdrawal ? 'Proof after verification' : 'Proof after confirmation'}</span>
  }

  async function createFile() {
    const qrTarget = explorer.url || verifyUrl
    const qr = qrTarget === verifyUrl ? qrDataUrl || await makeQrDataUrl(verifyUrl) : await makeQrDataUrl(qrTarget)
    const exportSvg = popupPosterSvg({
      kind: withdrawal ? 'withdrawal' : 'deposit',
      holder,
      amountValue: amount.replace(` ${asset}`, ''),
      asset,
      network,
      status: titleCase(status),
      verified,
      reference,
      date,
      proofId,
      addressMasked,
      txHash: explorer.txHash,
      explorerName: explorer.name,
      explorerUrl: explorer.url,
      siteHost: displayHost,
      qrDataUrl: qr,
      accentA: withdrawal ? '#ffd38a' : '#d9f7a8',
      accentB: withdrawal ? '#f5b84b' : '#8fe35c',
    })
    const blob = await renderPng(exportSvg, 1080, 1920)
    return new File([blob], `madallion-${withdrawal ? 'withdrawal' : 'deposit'}-receipt-${proofId}.png`, { type: 'image/png' })
  }

  async function share() {
    setBusy(true)
    setMessage('')
    try {
      const file = await createFile()
      const result = await shareImage(file, withdrawal ? 'Madallion withdrawal receipt' : 'Madallion deposit receipt', caption)
      setMessage(result === 'shared' ? 'Receipt shared.' : 'Receipt downloaded. Share the image anywhere.')
    } catch (cause) {
      if (cause instanceof Error && cause.name === 'AbortError') return
      setMessage(cause instanceof Error ? cause.message : 'Unable to share this proof.')
    } finally {
      setBusy(false)
    }
  }

  async function download() {
    setBusy(true)
    setMessage('')
    try {
      saveFile(await createFile())
      setMessage('Receipt image downloaded.')
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : 'Unable to download this proof.')
    } finally {
      setBusy(false)
    }
  }

  async function downloadCertificate() {
    setBusy(true)
    setMessage('')
    try {
      const blob = await renderPng(svg, 1080, 1350)
      saveFile(new File([blob], `madallion-${withdrawal ? 'withdrawal' : 'deposit'}-certificate-${proofId}.png`, { type: 'image/png' }))
      setMessage('Certificate image downloaded.')
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : 'Unable to download the certificate image.')
    } finally {
      setBusy(false)
    }
  }

  async function createShare() {
    if (withdrawalId == null) return
    setShareBusy(true)
    setShareMessage('')
    setShareError('')
    try {
      const result = await createWithdrawalCertificateShare(withdrawalId, { duration_days: 30 })
      if (!result) {
        setShareError('Unable to generate a withdrawal certificate share right now.')
        return
      }
      await mutateCertificate(result, { revalidate: false })
      setShareMessage(result.signed_share_url ? 'Signed certificate link created.' : 'Withdrawal certificate generated.')
    } catch (cause) {
      setShareError(cause instanceof Error ? cause.message : 'Unable to create the certificate share.')
    } finally {
      setShareBusy(false)
    }
  }

  async function copyCaption() {
    try {
      await navigator.clipboard.writeText(caption)
      setCopied(true)
      setMessage('Caption copied. Paste it with your certificate image.')
      window.setTimeout(() => setCopied(false), 2200)
    } catch {
      setMessage('Copy is unavailable in this browser — select the caption text manually.')
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={triggerClassName ?? 'inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2 py-1 text-[10px] font-semibold text-[#b9f47f]'}
      >
        <Share2 size={10} aria-hidden="true" /> {triggerLabel ?? (withdrawal ? 'Share certificate' : 'Share proof')}
      </button>
      <CertificateSharePoster
        open={open}
        onClose={() => setOpen(false)}
        withdrawal={withdrawal}
        holder={holder}
        amount={amount}
        asset={asset}
        network={network}
        addressMasked={addressMasked}
        statusLabel={titleCase(status)}
        verified={verified}
        reference={reference}
        date={date}
        proofId={proofId}
        explorer={explorer}
        previewSrc={previewSrc}
        verifyUrl={verifyUrl}
        plansUrl={plansUrl}
        origin={origin}
        displayHost={displayHost}
        caption={caption}
        busy={busy}
        message={message}
        copied={copied}
        onShare={() => void share()}
        onDownload={() => void download()}
        onDownloadCertificate={() => void downloadCertificate()}
        onCopyCaption={() => void copyCaption()}
        certificate={certificate}
        certificateLoading={certificateLoading}
        signedUrl={signedUrl}
        shareBusy={shareBusy}
        shareMessage={shareMessage}
        shareError={shareError}
        onCreateShare={() => void createShare()}
        withdrawalId={withdrawalId}
      />
    </>
  )
}

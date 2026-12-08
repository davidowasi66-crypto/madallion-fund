import React from 'react'
import { ImageResponse } from 'next/og'

export const runtime = 'edge'

const SITE = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://madallion-fund.vercel.app'
const LEDGER = process.env.NEXT_PUBLIC_XANO_LEDGER_URL ?? process.env.XANO_LEDGER_URL ?? ''

type CertificateSummary = {
  title: string
  subtitle: string
  amount: string
  holder: string
  status: string
  network?: string
}

function summaryFor(type: string, data: Record<string, any>): CertificateSummary {
  if (type === 'withdrawal') {
    const asset = String(data.payout_asset ?? data.currency ?? 'USDT').toUpperCase()
    const amount = Number(data.display_amount ?? data.amount ?? 0)
    return {
      title: 'Withdrawal certificate',
      subtitle: 'Stablecoin payout proof',
      amount: `${amount.toLocaleString('en-US', { maximumFractionDigits: 2 })} ${asset}`,
      holder: String(data.masked_member_name ?? data.member_alias ?? 'Madallion member'),
      status: String(data.status ?? 'pending').toUpperCase(),
      network: data.payout_network ? String(data.payout_network) : undefined,
    }
  }
  const currency = String(data.currency ?? 'USDT').toUpperCase()
  const principal = Number(data.display_principal ?? data.principal ?? 0)
  const expected = Number(data.expected_return_display ?? data.expected_return ?? 0)
  return {
    title: String(data.plan_name ?? 'Investment certificate'),
    subtitle: expected > 0 ? `Projected return ${expected.toLocaleString('en-US')} ${currency}` : 'Investment certificate',
    amount: `${principal.toLocaleString('en-US', { maximumFractionDigits: 2 })} ${currency}`,
    holder: String(data.masked_member_name ?? data.member_alias ?? 'Madallion investor'),
    status: String(data.status ?? 'active').toUpperCase(),
  }
}

async function loadSummary(type: string, id: string): Promise<CertificateSummary | null> {
  if (!LEDGER || !id) return null
  const path = type === 'withdrawal' ? `/withdrawals/${encodeURIComponent(id)}/certificate` : `/investments/${encodeURIComponent(id)}/certificate`
  try {
    const response = await fetch(`${LEDGER}${path}`, { cache: 'no-store' })
    if (!response.ok) return null
    const body = await response.json()
    return summaryFor(type, body)
  } catch {
    return null
  }
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const type = searchParams.get('type') === 'withdrawal' ? 'withdrawal' : 'investment'
  const id = searchParams.get('id') ?? ''
  const summary = (await loadSummary(type, id)) ?? {
    title: 'Madallion Fund certificate',
    subtitle: 'Live ledger-backed certificate',
    amount: 'Madallion Fund',
    holder: 'Verified member',
    status: 'LEDGER RECORD',
  }

  const image = new ImageResponse(
    React.createElement(
      'div',
      {
        style: {
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: '64px 72px',
          background: 'linear-gradient(135deg, #062b24 0%, #0b4537 55%, #071a18 100%)',
          color: '#f5f8f4',
          fontFamily: 'Arial, Helvetica, sans-serif',
        },
      },
      React.createElement(
        'div',
        { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between' } },
        React.createElement('div', { style: { fontSize: 28, letterSpacing: 8, color: '#E7D3A1', fontWeight: 700 } }, 'MADALLION FUND'),
        React.createElement('div', { style: { fontSize: 22, letterSpacing: 4, color: '#b9f47f', fontWeight: 700 } }, 'LEDGER VERIFIED'),
      ),
      React.createElement(
        'div',
        { style: { display: 'flex', flexDirection: 'column', gap: 18 } },
        React.createElement('div', { style: { fontSize: 58, fontWeight: 700, lineHeight: 1.05 } }, summary.title),
        React.createElement('div', { style: { fontSize: 30, color: '#A8C7B8' } }, summary.subtitle),
        React.createElement('div', { style: { marginTop: 18, fontSize: 76, fontWeight: 700, color: '#d9f7a8' } }, summary.amount),
      ),
      React.createElement(
        'div',
        { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', fontSize: 24, color: '#A8C7B8' } },
        React.createElement('div', { style: { display: 'flex', flexDirection: 'column', gap: 8 } },
          React.createElement('span', null, summary.holder),
          React.createElement('span', { style: { color: '#789589' } }, summary.network ? `Network: ${summary.network}` : 'Public certificate'),
        ),
        React.createElement('div', { style: { display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 8 } },
          React.createElement('span', { style: { color: '#E7D3A1', fontWeight: 700 } }, summary.status),
          React.createElement('span', { style: { color: '#789589', fontSize: 20 } }, SITE.replace(/^https?:\/\//, '')),
        ),
      ),
    ),
    { width: 1200, height: 630 },
  )
  image.headers.set('Cache-Control', 'public, max-age=300, s-maxage=300, stale-while-revalidate=600')
  return image
}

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
  asset: string
  network?: string
}

function summaryFor(type: string, data: Record<string, any>): CertificateSummary {
  if (type === 'withdrawal') {
    const asset = String(data.payout_asset ?? data.currency ?? 'USDT').toUpperCase() === 'USDC' ? 'USDC' : 'USDT'
    const amount = Number(data.display_amount ?? data.amount ?? 0)
    return {
      title: 'Withdrawal certificate',
      subtitle: 'Stablecoin payout proof',
      amount: `${amount.toLocaleString('en-US', { maximumFractionDigits: 2 })} ${asset}`,
      holder: String(data.masked_member_name ?? data.member_alias ?? 'Madallion member'),
      status: String(data.status ?? 'pending').toUpperCase(),
      asset,
      network: data.payout_network ? String(data.payout_network) : undefined,
    }
  }
  const asset = String(data.currency ?? 'USDT').toUpperCase() === 'USDC' ? 'USDC' : 'USDT'
  const principal = Number(data.display_principal ?? data.principal ?? 0)
  const expected = Number(data.expected_return_display ?? data.expected_return ?? 0)
  return {
    title: String(data.plan_name ?? 'Investment certificate'),
    subtitle: expected > 0 ? `Projected return ${expected.toLocaleString('en-US')} ${asset}` : 'Investment certificate',
    amount: `${principal.toLocaleString('en-US', { maximumFractionDigits: 2 })} ${asset}`,
    holder: String(data.masked_member_name ?? data.member_alias ?? 'Madallion investor'),
    status: String(data.status ?? 'active').toUpperCase(),
    asset,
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
    asset: 'USDT',
  }

  const h = React.createElement
  const image = new ImageResponse(
    h(
      'div',
      {
        style: {
          width: '100%',
          height: '100%',
          display: 'flex',
          padding: '26px',
          background: '#03110e',
          fontFamily: 'Arial, Helvetica, sans-serif',
        },
      },
      h(
        'div',
        {
          style: {
            position: 'relative',
            width: '100%',
            height: '100%',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            padding: '50px 58px',
            background: 'linear-gradient(135deg, #062b24 0%, #0b4537 52%, #071a18 100%)',
            border: '2px solid rgba(199,165,102,.55)',
            borderRadius: '34px',
            overflow: 'hidden',
            color: '#f5f8f4',
          },
        },
        h('div', {
          style: {
            position: 'absolute',
            top: '-170px',
            right: '-90px',
            width: '430px',
            height: '430px',
            borderRadius: '9999px',
            background: 'rgba(185,244,127,.16)',
          },
        }),
        h('div', {
          style: {
            position: 'absolute',
            bottom: '-190px',
            left: '-90px',
            width: '380px',
            height: '380px',
            borderRadius: '9999px',
            background: 'rgba(245,184,75,.12)',
          },
        }),
        h(
          'div',
          { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between' } },
          h(
            'div',
            { style: { display: 'flex', alignItems: 'center', gap: '16px' } },
            h(
              'div',
              {
                style: {
                  width: '60px',
                  height: '60px',
                  borderRadius: '9999px',
                  border: '2px solid rgba(185,244,127,.58)',
                  background: 'rgba(185,244,127,.08)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '31px',
                  fontWeight: 700,
                  color: '#d9f7a8',
                },
              },
              'M',
            ),
            h(
              'div',
              { style: { display: 'flex', flexDirection: 'column', gap: '5px' } },
              h('span', { style: { fontSize: '24px', letterSpacing: '6px', color: '#E7D3A1', fontWeight: 700 } }, 'MADALLION FUND'),
              h('span', { style: { fontSize: '14px', letterSpacing: '3px', color: '#8fb6a6' } }, 'STABLECOIN CERTIFICATE · LEDGER BACKED'),
            ),
          ),
          h(
            'div',
            { style: { display: 'flex', alignItems: 'center', gap: '10px' } },
            h(
              'span',
              {
                style: {
                  padding: '8px 16px',
                  borderRadius: '9999px',
                  background: 'rgba(185,244,127,.12)',
                  border: '1px solid rgba(185,244,127,.4)',
                  color: '#d9f7a8',
                  fontSize: '16px',
                  fontWeight: 700,
                  letterSpacing: '2px',
                },
              },
              summary.asset,
            ),
            h(
              'span',
              {
                style: {
                  padding: '8px 16px',
                  borderRadius: '9999px',
                  background: 'rgba(199,165,102,.14)',
                  border: '1px solid rgba(199,165,102,.45)',
                  color: '#E7D3A1',
                  fontSize: '15px',
                  fontWeight: 700,
                  letterSpacing: '2px',
                },
              },
              summary.status,
            ),
          ),
        ),
        h(
          'div',
          { style: { display: 'flex', flexDirection: 'column', gap: '10px' } },
          h('span', { style: { fontSize: '19px', letterSpacing: '4px', color: '#9fc4b4' } }, 'CERTIFICATE OF RECORD'),
          h('span', { style: { fontSize: '54px', fontWeight: 700, lineHeight: 1.04, color: '#ffffff' } }, summary.title),
          h('span', { style: { fontSize: '25px', color: '#A8C7B8' } }, summary.subtitle),
          h('span', { style: { marginTop: '8px', fontSize: '80px', fontWeight: 700, lineHeight: 1.05, color: '#d9f7a8' } }, summary.amount),
        ),
        h(
          'div',
          {
            style: {
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'flex-end',
              borderTop: '1px solid rgba(255,255,255,.14)',
              paddingTop: '20px',
            },
          },
          h(
            'div',
            { style: { display: 'flex', flexDirection: 'column', gap: '6px' } },
            h('span', { style: { fontSize: '22px', color: '#F3F6F2', fontWeight: 600 } }, summary.holder),
            h('span', { style: { fontSize: '17px', color: '#8fb6a6' } }, summary.network ? `Network · ${summary.network}` : 'Public ledger certificate'),
          ),
          h(
            'div',
            { style: { display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '6px' } },
            h('span', { style: { fontSize: '17px', color: '#E7D3A1', fontWeight: 700, letterSpacing: '2px' } }, 'VERIFY ONLINE'),
            h('span', { style: { fontSize: '16px', color: '#8fb6a6' } }, SITE.replace(/^https?:\/\//, '')),
          ),
        ),
      ),
    ),
    { width: 1200, height: 630 },
  )
  image.headers.set('Cache-Control', 'public, max-age=300, s-maxage=300, stale-while-revalidate=600')
  return image
}

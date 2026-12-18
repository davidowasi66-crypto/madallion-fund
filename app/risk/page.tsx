import type { Metadata } from 'next'
import LegalPage from '@/components/legal-page'
export default function RiskPage() { return <LegalPage title="Risk disclosure" label="Important information" sections={['All investments involve risk, including the possible loss of principal. Returns can vary and may be lower than illustrations shown on this site.','Liquidity, market conditions, business performance, and operational events can affect outcomes. Do not invest money you cannot afford to lose.','This site is informational and does not constitute personal financial advice. Consider your circumstances and seek independent advice where appropriate.']} /> }

export const metadata: Metadata = {
  title: 'Risk disclosure — Madallion Fund',
  description: 'Important risk information about structured USDT and crypto yield, capital risk, and plan terms.',
  alternates: { canonical: '/risk' },
}

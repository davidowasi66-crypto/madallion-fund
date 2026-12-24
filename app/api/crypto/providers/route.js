import { NextResponse } from 'next/server'
import ledgerCore from '../../../../ledger-core.js'
import nowpaymentsModule from '../../../../nowpayments-client.js'

const { getConfig } = ledgerCore
const { createNowPaymentsClient, MULTI_COINS } = nowpaymentsModule

export async function GET() {
  const cfg = getConfig()
  const nowpayments = createNowPaymentsClient()
  const cryptapiTickers = cfg.cryptapi.tickerByAssetNetwork ?? {}
  const cryptapiNetworks = Object.entries(cryptapiTickers)
    .map(([key, ticker]) => {
      const [asset, network] = String(key).split(':')
      return { asset, network, ticker }
    })
    .filter((item) => item.asset && item.network && item.ticker)

  return NextResponse.json(
    {
      directDefaultNetwork: 'BEP20',
      cryptapiNetworks,
      nowpaymentsEnabled: nowpayments.configured,
      multiCoins: MULTI_COINS,
    },
    { headers: { 'Cache-Control': 'no-store' } },
  )
}

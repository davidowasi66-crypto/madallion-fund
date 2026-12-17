import { NextResponse } from 'next/server'
import ledgerCore from '../../../../ledger-core.js'
import oxapayModule from '../../../../oxapay-client.js'

const { getConfig } = ledgerCore
const { createOxaPayClient, MULTI_COINS } = oxapayModule

export async function GET() {
  const cfg = getConfig()
  const oxapay = createOxaPayClient()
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
      oxapayEnabled: oxapay.configured,
      multiCoins: MULTI_COINS,
    },
    { headers: { 'Cache-Control': 'no-store' } },
  )
}

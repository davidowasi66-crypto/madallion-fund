import { NextResponse } from 'next/server'
import ledgerCore from '../../../../../ledger-core.js'
import cryptoChiefClientModule from '../../../../../crypto-chief-client.js'
import { getXanoSessionUser, isAdminRole } from '../../../../../lib/xano-session'

const { getConfig, coldWalletAddressFor, hotWalletAddressFor, cryptoChiefNetworkFor, usdtContractFor } = ledgerCore
const { createCryptoChiefClient } = cryptoChiefClientModule

const RAILS = [
  { network: 'BSC', label: 'BEP20 · BNB Chain' },
  { network: 'TRON', label: 'TRC20 · Tron' },
]

const errorMessage = (cause) => (cause instanceof Error ? cause.message : String(cause))

async function readBalance(client, cfg, network, address) {
  if (!address) return { address: null, balance: null, error: 'Wallet address is not configured.' }
  const chain = cryptoChiefNetworkFor(cfg, network)
  const contract = usdtContractFor(cfg, network)
  if (!chain) return { address, balance: null, error: `No Crypto Chief chain configured for ${network}.` }
  try {
    return { address, balance: Number(await client.getBalance({ address, chain, contract })), error: null }
  } catch (cause) {
    return { address, balance: null, error: errorMessage(cause) }
  }
}

function totalOf(values) {
  return values.some((value) => value != null) ? values.reduce((sum, value) => sum + Number(value ?? 0), 0) : null
}

export async function GET(request) {
  const session = await getXanoSessionUser(request)
  if (!session) return NextResponse.json({ error: 'Admin session required' }, { status: 401 })
  if (!isAdminRole(session.user.role)) return NextResponse.json({ error: 'Admin access required' }, { status: 403 })

  let cfg
  let client
  try {
    cfg = getConfig()
    client = createCryptoChiefClient(cfg)
  } catch (cause) {
    return NextResponse.json({
      generated_at: Date.now(),
      configured: false,
      rails: RAILS.map((rail) => ({
        ...rail,
        hot: { address: null, balance: null },
        cold: { address: null, balance: null },
        total: null,
        error: null,
      })),
      totals: { hot: null, cold: null, total: null },
      errors: [errorMessage(cause)],
    })
  }

  const rails = await Promise.all(
    RAILS.map(async (rail) => {
      const hotAddress = hotWalletAddressFor(cfg, rail.network)
      const coldAddress = coldWalletAddressFor(cfg, rail.network)
      const [hot, cold] = await Promise.all([
        readBalance(client, cfg, rail.network, hotAddress),
        readBalance(client, cfg, rail.network, coldAddress),
      ])
      return {
        ...rail,
        hot,
        cold,
        total: totalOf([hot.balance, cold.balance]),
        error: [hot.error, cold.error].filter(Boolean).join(' ') || null,
      }
    }),
  )

  const errors = rails.flatMap((rail) => (rail.error ? [`${rail.label}: ${rail.error}`] : []))
  return NextResponse.json(
    {
      generated_at: Date.now(),
      configured: true,
      rails,
      totals: {
        hot: totalOf(rails.map((rail) => rail.hot.balance)),
        cold: totalOf(rails.map((rail) => rail.cold.balance)),
        total: totalOf(rails.map((rail) => rail.total)),
      },
      errors,
    },
    { headers: { 'Cache-Control': 'no-store' } },
  )
}

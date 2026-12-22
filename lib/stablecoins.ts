export const STABLECOINS = ['USDT', 'USDC'] as const
export type Stablecoin = (typeof STABLECOINS)[number]

export const CRYPTO_NETWORKS = ['TRC20', 'ERC20', 'BEP20', 'SOLANA', 'POLYGON', 'BASE'] as const
export type CryptoNetwork = (typeof CRYPTO_NETWORKS)[number]

export const NETWORK_LABELS: Record<CryptoNetwork, string> = {
  TRC20: 'Tron (TRC20)',
  ERC20: 'Ethereum (ERC20)',
  BEP20: 'BNB Smart Chain (BEP20)',
  SOLANA: 'Solana',
  POLYGON: 'Polygon',
  BASE: 'Base',
}

/** Conservative finality thresholds shown to members before they send funds. */
/** Compact labels for select controls, where long chain names would truncate. */
export const NETWORK_SELECT_LABELS: Record<CryptoNetwork, string> = {
  TRC20: 'TRC20 · Tron',
  ERC20: 'ERC20 · Ethereum',
  BEP20: 'BEP20 · BNB Chain',
  SOLANA: 'SOLANA · Solana',
  POLYGON: 'POLYGON · Polygon',
  BASE: 'BASE · Base',
}

export const NETWORK_CONFIRMATIONS: Record<CryptoNetwork, number> = {
  TRC20: 19,
  ERC20: 12,
  BEP20: 15,
  SOLANA: 32,
  POLYGON: 128,
  BASE: 12,
}

export const NETWORK_SEND_HINTS: Record<CryptoNetwork, string> = {
  TRC20: 'TRON addresses start with T. Only send USDT on TRC20.',
  ERC20: 'Ethereum addresses start with 0x. Only send USDT or USDC on ERC20.',
  BEP20: 'BNB Smart Chain addresses start with 0x. Only send USDT or USDC on BEP20.',
  SOLANA: 'Solana addresses are base58. Only send USDT or USDC on Solana.',
  POLYGON: 'Polygon addresses start with 0x. Only send USDT or USDC on Polygon.',
  BASE: 'Base addresses start with 0x. Only send USDT or USDC on Base.',
}

/** USDC is not supported on Tron; keep this map conservative so a wrong network cannot be saved silently. */
export const ASSET_NETWORKS: Record<Stablecoin, readonly CryptoNetwork[]> = {
  USDT: ['TRC20', 'ERC20', 'BEP20', 'SOLANA', 'POLYGON', 'BASE'],
  USDC: ['ERC20', 'BEP20', 'SOLANA', 'POLYGON', 'BASE'],
}

/** Payout rails accepted by the withdrawal processor and Crypto Chief payout route. */
export const PAYOUT_SUPPORTED_ASSETS = ['USDT'] as const
export type PayoutSupportedAsset = (typeof PAYOUT_SUPPORTED_ASSETS)[number]
export const PAYOUT_SUPPORTED_NETWORKS = ['BEP20', 'POLYGON', 'TRC20'] as const
export type PayoutSupportedNetwork = (typeof PAYOUT_SUPPORTED_NETWORKS)[number]

export const isPayoutSupportedAsset = (asset: string): asset is PayoutSupportedAsset =>
  (PAYOUT_SUPPORTED_ASSETS as readonly string[]).includes(asset.toUpperCase())

export const isPayoutSupportedNetwork = (network: string): network is PayoutSupportedNetwork =>
  (PAYOUT_SUPPORTED_NETWORKS as readonly string[]).includes(network.toUpperCase())

export const isPayoutDestinationSupported = (destination: { asset: string; network: string }): boolean =>
  isPayoutSupportedAsset(destination.asset) && isPayoutSupportedNetwork(destination.network)

export const isStablecoin = (value: unknown): value is Stablecoin =>
  typeof value === 'string' && (STABLECOINS as readonly string[]).includes(value.toUpperCase())

export const isCryptoNetwork = (value: unknown): value is CryptoNetwork =>
  typeof value === 'string' && (CRYPTO_NETWORKS as readonly string[]).includes(value.toUpperCase())

const NETWORK_ALIASES: Record<string, CryptoNetwork> = {
  tron: 'TRC20',
  trc20: 'TRC20',
  ethereum: 'ERC20',
  erc20: 'ERC20',
  bsc: 'BEP20',
  bnb: 'BEP20',
  bep20: 'BEP20',
  solana: 'SOLANA',
  sol: 'SOLANA',
  polygon: 'POLYGON',
  matic: 'POLYGON',
  base: 'BASE',
}

export function resolveCryptoNetwork(value: unknown): CryptoNetwork | null {
  if (typeof value !== 'string') return null
  const raw = value.trim()
  if (!raw) return null
  const upper = raw.toUpperCase()
  if (isCryptoNetwork(upper)) return upper
  return NETWORK_ALIASES[raw.toLowerCase()] ?? null
}

export function networksForAsset(asset: Stablecoin): readonly CryptoNetwork[] {
  return ASSET_NETWORKS[asset]
}

/** CryptAPI tickers enabled for automated checkout. Server env vars can override the values. */
export const CRYPTAPI_TICKERS: Record<string, string> = {
  'USDT:TRC20': 'trc20/usdt',
  'USDT:ERC20': 'erc20/usdt',
  'USDT:BEP20': 'bep20/usdt',
  'USDT:POLYGON': 'polygon/usdt',
  'USDC:BEP20': 'bep20/usdc',
  'USDC:POLYGON': 'polygon/usdc',
}

export function cryptapiTickerFor(asset: Stablecoin, network: CryptoNetwork): string | null {
  return CRYPTAPI_TICKERS[`${asset}:${network}`] ?? null
}

export function supportsAutomatedCryptApi(asset: Stablecoin, network: CryptoNetwork): boolean {
  return Boolean(cryptapiTickerFor(asset, network))
}

export function automatedNetworksForAsset(asset: Stablecoin): CryptoNetwork[] {
  return networksForAsset(asset).filter((network) => supportsAutomatedCryptApi(asset, network))
}

export function isNetworkAllowed(asset: Stablecoin, network: CryptoNetwork): boolean {
  return ASSET_NETWORKS[asset].includes(network)
}

/** Returns a member-facing error, or null when the address shape matches the selected network. */
export function validateCryptoAddress(network: CryptoNetwork, address: string): string | null {
  const value = address.trim()
  if (!value) return 'Enter the wallet address.'
  if (network === 'TRC20') {
    if (!/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(value)) return 'Enter a valid Tron (TRC20) address.'
    return null
  }
  if (network === 'SOLANA') {
    if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(value)) return 'Enter a valid Solana address.'
    return null
  }
  if (!/^0x[a-fA-F0-9]{40}$/.test(value)) return `Enter a valid ${NETWORK_LABELS[network]} address.`
  return null
}

export function maskCryptoAddress(address: string): string {
  const value = address.trim()
  if (value.length <= 12) return value
  return `${value.slice(0, 6)}…${value.slice(-4)}`
}

export type PayoutDestinationInput = {
  asset: Stablecoin
  network: CryptoNetwork
  address: string
  memo?: string
}

const EXPLORERS: Record<CryptoNetwork, string> = {
  TRC20: 'https://tronscan.org/#/transaction/',
  ERC20: 'https://etherscan.io/tx/',
  BEP20: 'https://bscscan.com/tx/',
  SOLANA: 'https://solscan.io/tx/',
  POLYGON: 'https://polygonscan.com/tx/',
  BASE: 'https://basescan.org/tx/',
}

export function explorerTxUrl(network: CryptoNetwork, txHash: string): string {
  return `${EXPLORERS[network]}${encodeURIComponent(txHash.trim())}`
}

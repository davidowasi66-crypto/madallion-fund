'use strict'

const DAY_MS = 24 * 60 * 60 * 1000
const EARLY_WITHDRAWAL_FEE_RATE = 0.05
const EARLY_WITHDRAWAL_FEE_BPS = 500

const round6 = (value) => Number(Number(value).toFixed(6))

function envNumber(env, key, fallback) {
  const raw = env[key]
  if (raw == null || raw === '') return fallback
  const n = Number(raw)
  if (!Number.isFinite(n)) throw new Error(`${key} must be a number, got ${JSON.stringify(raw)}`)
  return n
}

function getConfig(env = process.env) {
  const feeRate = EARLY_WITHDRAWAL_FEE_RATE
  const lockDays = envNumber(env, 'LOCK_PERIOD_DAYS', 30)
  if (lockDays < 0) throw new Error('LOCK_PERIOD_DAYS must be >= 0')
  const coldSplit = envNumber(env, 'CRYPTAPI_COLD_SPLIT', 0.8)
  const hotSplit = envNumber(env, 'CRYPTAPI_HOT_SPLIT', 0.2)
  if (coldSplit < 0 || hotSplit < 0 || Math.abs(coldSplit + hotSplit - 1) > 1e-6) {
    throw new Error('CRYPTAPI_COLD_SPLIT and CRYPTAPI_HOT_SPLIT must be non-negative and sum to 1.0')
  }
  return {
    feeRate,
    lockDays,
    cryptoChief: {
      merchantId: env.CRYPTO_CHIEF_MERCHANT_ID,
      apiKey: env.CRYPTO_CHIEF_API_KEY,
      baseUrl: (env.CRYPTO_CHIEF_BASE_URL || 'https://api-processing.crypto-chief.com').replace(/\/+$/, ''),
      coin: env.CRYPTO_CHIEF_COIN || 'USDT',
      networkByNetwork: {
        BSC: env.CRYPTO_CHIEF_NETWORK_BSC || 'BSC_MAINNET',
        TRON: env.CRYPTO_CHIEF_NETWORK_TRON || 'TRON_MAINNET',
        ERC20: env.CRYPTO_CHIEF_NETWORK_ERC20 || 'ETH_MAINNET',
        POLYGON: env.CRYPTO_CHIEF_NETWORK_POLYGON || 'POLYGON_MAINNET',
      },
      usdtContractByNetwork: {
        BSC: env.CRYPTO_CHIEF_USDT_CONTRACT_BSC || '0x55d398326f99059fF775485246999027B3197955',
        TRON: env.CRYPTO_CHIEF_USDT_CONTRACT_TRON || 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t',
        ERC20: env.CRYPTO_CHIEF_USDT_CONTRACT_ERC20 || '0xdAC17F958D2ee523a2206206994597C13D831ec7',
        POLYGON: env.CRYPTO_CHIEF_USDT_CONTRACT_POLYGON || '0xc2132D05D31c914a87C6611C10748AEb04B58e8F',
      },
      usdcContractByNetwork: {
        BSC: env.CRYPTO_CHIEF_USDC_CONTRACT_BSC || '0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d',
        ERC20: env.CRYPTO_CHIEF_USDC_CONTRACT_ERC20 || '0xA0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
        POLYGON: env.CRYPTO_CHIEF_USDC_CONTRACT_POLYGON || '0x3c499c542cef5e3811e1192ce70d8cc03d5c3359',
      },
      walletAddress: env.WALLET_ADDRESS,
      vaultAddress: env.CC_VAULT_ADDRESS,
      vaultAddressByNetwork: {
        BSC: env.CC_VAULT_ADDRESS_BSC,
        TRON: env.CC_VAULT_ADDRESS_TRON,
        ERC20: env.CC_VAULT_ADDRESS_ERC20,
        POLYGON: env.CC_VAULT_ADDRESS_POLYGON,
      },
    },
    cryptapi: {
      baseUrl: (env.CRYPTAPI_BASE_URL || 'https://api.cryptapi.io').replace(/\/+$/, ''),
      callbackUrl: env.CRYPTAPI_CALLBACK_URL,
      confirmations: envNumber(env, 'CRYPTAPI_CONFIRMATIONS', 3),
      creditField: env.CRYPTAPI_CREDIT_FIELD || 'value_forwarded_coin',
      publicKey: env.CRYPTAPI_PUBLIC_KEY,
      coldWalletAddress: env.CRYPTAPI_COLD_WALLET_ADDRESS,
      coldWalletByNetwork: {
        BSC: env.CRYPTAPI_COLD_WALLET_BSC,
        TRON: env.CRYPTAPI_COLD_WALLET_TRON,
        ERC20: env.CRYPTAPI_COLD_WALLET_ERC20 || env.CRYPTAPI_COLD_WALLET_ETHEREUM,
        POLYGON: env.CRYPTAPI_COLD_WALLET_POLYGON,
      },
      hotWalletByNetwork: {
        BSC: env.CRYPTAPI_HOT_WALLET_BSC || env.CC_VAULT_ADDRESS_BSC,
        TRON: env.CRYPTAPI_HOT_WALLET_TRON || env.CC_VAULT_ADDRESS_TRON,
        ERC20: env.CRYPTAPI_HOT_WALLET_ERC20 || env.CC_VAULT_ADDRESS_ERC20,
        POLYGON: env.CRYPTAPI_HOT_WALLET_POLYGON || env.CC_VAULT_ADDRESS_POLYGON,
      },
      coldSplit,
      hotSplit,
      tickerByNetwork: {
        BSC: env.CRYPTAPI_TICKER_BSC || 'bep20/usdt',
        TRON: env.CRYPTAPI_TICKER_TRON || 'trc20/usdt',
        ERC20: env.CRYPTAPI_TICKER_ERC20 || 'erc20/usdt',
        POLYGON: env.CRYPTAPI_TICKER_POLYGON || 'polygon/usdt',
      },
      tickerByAssetNetwork: {
        'USDT:BSC': env.CRYPTAPI_TICKER_BSC || 'bep20/usdt',
        'USDT:TRON': env.CRYPTAPI_TICKER_TRON || 'trc20/usdt',
        'USDT:ERC20': env.CRYPTAPI_TICKER_ERC20 || 'erc20/usdt',
        'USDT:POLYGON': env.CRYPTAPI_TICKER_POLYGON || 'polygon/usdt',
        'USDC:BSC': env.CRYPTAPI_TICKER_BSC_USDC || 'bep20/usdc',
        'USDC:POLYGON': env.CRYPTAPI_TICKER_POLYGON_USDC || 'polygon/usdc',
      },
    },
    xano: {
      baseUrl: env.XANO_BASE_URL,
      serviceToken: env.XANO_SERVICE_TOKEN,
    },
    adminAlertWebhook: env.ADMIN_ALERT_WEBHOOK,
  }
}

function requireConfig(value, name) {
  if (value == null || value === '') throw new Error(`${name} is not configured`)
  return value
}

const NETWORK_KEYS = {
  BSC: 'BSC',
  BEP20: 'BSC',
  BNB: 'BSC',
  TRON: 'TRON',
  TRC20: 'TRON',
  ERC20: 'ERC20',
  ETHEREUM: 'ERC20',
  POLYGON: 'POLYGON',
  MATIC: 'POLYGON',
  POL: 'POLYGON',
}

function networkKey(network) {
  if (!network) return null
  const key = String(network).toUpperCase()
  return NETWORK_KEYS[key] ?? key
}

function vaultAddressFor(cfg, network) {
  const key = networkKey(network)
  const byNetwork = cfg.cryptoChief.vaultAddressByNetwork ?? {}
  if (key && byNetwork[key]) return byNetwork[key]
  const fallback = cfg.cryptoChief.vaultAddress || cfg.cryptoChief.walletAddress || null
  if (!key) return fallback
  // TRON and Polygon must use their own vault; a generic EVM vault is not a safe fallback.
  if (key === 'TRON' || key === 'POLYGON') return null
  return key === 'BSC' || key === 'ERC20' ? fallback : null
}

function chainSafeFallback(key, fallback) {
  if (!key) return fallback
  // TRON and Polygon must use their own wallet; a generic EVM address is unsafe.
  return key === 'BSC' || key === 'ERC20' ? fallback : null
}

function coldWalletAddressFor(cfg, network) {
  const key = networkKey(network)
  const byNetwork = cfg.cryptapi.coldWalletByNetwork ?? {}
  return (key && byNetwork[key]) || chainSafeFallback(key, cfg.cryptapi.coldWalletAddress)
}

function hotWalletAddressFor(cfg, network) {
  const key = networkKey(network)
  const byNetwork = cfg.cryptapi.hotWalletByNetwork ?? {}
  return (key && byNetwork[key]) || chainSafeFallback(key, cfg.cryptoChief.vaultAddress || cfg.cryptoChief.walletAddress)
}

function cryptapiPayoutAddress(cfg, network) {
  const cold = coldWalletAddressFor(cfg, network)
  const hot = hotWalletAddressFor(cfg, network)
  if (cold && hot && cold !== hot) {
    const coldValue = Number(cfg.cryptapi.coldSplit ?? 0.8)
    const hotValue = Number(cfg.cryptapi.hotSplit ?? 0.2)
    if (!Number.isFinite(coldValue) || !Number.isFinite(hotValue) || Math.abs(coldValue + hotValue - 1) > 1e-6) {
      throw new Error('CRYPTAPI_COLD_SPLIT and CRYPTAPI_HOT_SPLIT must sum to 1.0')
    }
    return `${coldValue.toFixed(4)}@${cold}|${hotValue.toFixed(4)}@${hot}`
  }
  return cold || hot || vaultAddressFor(cfg, network)
}

function cryptapiTickerFor(cfg, network, asset = 'USDT') {
  const key = networkKey(network)
  if (!key) return null
  const assetKey = `${String(asset || 'USDT').toUpperCase()}:${key}`
  const byAssetNetwork = cfg.cryptapi.tickerByAssetNetwork ?? {}
  if (byAssetNetwork[assetKey]) return byAssetNetwork[assetKey]
  if (String(asset || 'USDT').toUpperCase() !== 'USDT') return null
  const byNetwork = cfg.cryptapi.tickerByNetwork ?? {}
  return byNetwork[key] || null
}

function cryptoChiefNetworkFor(cfg, network) {
  const key = networkKey(network)
  const byNetwork = cfg.cryptoChief.networkByNetwork ?? {}
  return (key && byNetwork[key]) || null
}

function tokenContractFor(cfg, network, asset = 'USDT') {
  const key = networkKey(network)
  if (!key) return null
  const assetKey = String(asset || 'USDT').toUpperCase()
  const byNetwork = assetKey === 'USDC'
    ? cfg.cryptoChief.usdcContractByNetwork ?? {}
    : cfg.cryptoChief.usdtContractByNetwork ?? {}
  return byNetwork[key] || null
}

function usdtContractFor(cfg, network) {
  return tokenContractFor(cfg, network, 'USDT')
}

function computeLockUntil(nowMs, lockDays) {
  return new Date(nowMs + lockDays * DAY_MS)
}

function lockMs(lockUntil) {
  if (lockUntil == null || lockUntil === '') return null
  const t = lockUntil instanceof Date ? lockUntil.getTime() : new Date(lockUntil).getTime()
  return Number.isFinite(t) ? t : null
}

/**
 * The lock runs to the plan's maturity. Prefer an explicit maturity timestamp,
 * then the plan duration, and fall back to LOCK_PERIOD_DAYS only when the
 * deposit carries no plan information.
 */
function resolveLockUntil(payload = {}, nowMs, lockDays) {
  const maturity = lockMs(payload.maturity_at ?? payload.matures_at ?? payload.plan_maturity_at ?? payload.ends_at)
  if (maturity != null && maturity > nowMs) return new Date(maturity)

  const durationDays = Number(payload.duration_days ?? payload.plan_duration_days ?? payload.term_days)
  if (Number.isFinite(durationDays) && durationDays > 0) return new Date(nowMs + durationDays * DAY_MS)

  return computeLockUntil(nowMs, lockDays)
}

function normalizeTranche(t) {
  return {
    id: t.id ?? t.tranche_id ?? null,
    amount: round6(t.amount_remaining ?? t.remaining ?? t.amount ?? 0),
    lockUntil: lockMs(t.lock_until ?? t.lockUntil),
  }
}

/**
 * Two lock models, selected by whether the user carries tranches.
 *
 * - No tranches: one lock on the principal balance. Missing lock_until means
 *   the position is not locked, so no early fee. Accrued interest is unlocked
 *   and is drawn before locked principal, so the fee applies only to the
 *   principal portion of an early withdrawal.
 * - Tranches: each principal slice has its own lock. Slices are drawn FIFO
 *   (earliest lock first) and the fee is charged only on slices still locked.
 *   Any remainder beyond the tranches comes from accrued interest, which is
 *   not locked and carries no fee.
 */
function computeWithdrawal({ requestedAmount, nowMs, lockUntil, tranches, accrued = 0, feeRate }) {
  const requested = round6(requestedAmount)
  const slices = []

  if (Array.isArray(tranches) && tranches.length > 0) {
    const sources = tranches
      .map(normalizeTranche)
      .filter((t) => t.amount > 0)
      .sort((a, b) => (a.lockUntil ?? Infinity) - (b.lockUntil ?? Infinity))

    let left = requested
    let rawFee = 0
    for (const t of sources) {
      if (left <= 0) break
      const take = round6(Math.min(t.amount, left))
      const early = t.lockUntil != null && nowMs < t.lockUntil
      const sliceFee = early ? take * feeRate : 0
      rawFee += sliceFee
      slices.push({ source: 'principal', tranche_id: t.id, amount: take, isEarly: early, fee: round6(sliceFee) })
      left = round6(left - take)
    }

    const fromAccrued = round6(Math.min(round6(accrued), left))
    if (fromAccrued > 0) {
      slices.push({ source: 'accrued', tranche_id: null, amount: fromAccrued, isEarly: false, fee: 0 })
      left = round6(left - fromAccrued)
    }

    const fee = round6(rawFee)
    return {
      requested,
      isEarly: fee > 0,
      fee,
      net: round6(requested - fee),
      slices,
      shortfall: left > 0 ? left : 0,
    }
  }

  const until = lockMs(lockUntil)
  const locked = until != null && nowMs < until
  const fromAccrued = locked ? round6(Math.min(Math.max(0, Number(accrued) || 0), requested)) : 0
  const fromPrincipal = round6(requested - fromAccrued)
  const fee = locked ? round6(fromPrincipal * feeRate) : 0
  if (fromAccrued > 0) {
    slices.push({ source: 'accrued', tranche_id: null, amount: fromAccrued, isEarly: false, fee: 0 })
  }
  if (fromPrincipal > 0) {
    slices.push({ source: 'principal', tranche_id: null, amount: fromPrincipal, isEarly: fee > 0, fee })
  }
  return { requested, isEarly: fee > 0, fee, net: round6(requested - fee), slices, shortfall: 0 }
}

function buildWithdrawalRows(net, fee) {
  const rows = [{ type: 'withdrawal', amount: round6(-net) }]
  if (fee > 0) rows.push({ type: 'early_withdrawal_fee', amount: round6(-fee) })
  return rows
}

module.exports = {
  DAY_MS,
  EARLY_WITHDRAWAL_FEE_RATE,
  EARLY_WITHDRAWAL_FEE_BPS,
  round6,
  getConfig,
  requireConfig,
  computeLockUntil,
  resolveLockUntil,
  networkKey,
  vaultAddressFor,
  coldWalletAddressFor,
  hotWalletAddressFor,
  cryptapiPayoutAddress,
  cryptapiTickerFor,
  cryptoChiefNetworkFor,
  usdtContractFor,
  tokenContractFor,
  computeWithdrawal,
  buildWithdrawalRows,
}

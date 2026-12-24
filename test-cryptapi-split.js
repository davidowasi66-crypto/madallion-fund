'use strict'

const assert = require('node:assert')
const crypto = require('node:crypto')
const { getConfig, coldWalletAddressFor, hotWalletAddressFor, cryptapiPayoutAddress, cryptapiTickerFor, cryptoChiefNetworkFor, tokenContractFor, vaultAddressFor } = require('./ledger-core')
const { createCryptApiClient } = require('./cryptapi-client')
const { createOrderStore } = require('./crypto-orders')
const { MULTI_COINS, findPayCurrency, isPaidStatus, verifyWebhookSignature } = require('./nowpayments-client')

async function main() {
const baseEnv = {
  CRYPTAPI_BASE_URL: 'https://api.cryptapi.io',
  CRYPTAPI_CALLBACK_URL: 'https://example.com/api/crypto/webhook',
  CRYPTAPI_TICKER_BSC: 'bep20/usdt',
  CRYPTAPI_TICKER_TRON: 'trc20/usdt',
  CRYPTAPI_TICKER_ERC20: 'erc20/usdt',
  CRYPTAPI_TICKER_POLYGON: 'polygon/usdt',
  CRYPTAPI_TICKER_BSC_USDC: 'bep20/usdc',
  CRYPTAPI_TICKER_POLYGON_USDC: 'polygon/usdc',
  CC_VAULT_ADDRESS_BSC: '0xHOTBSC',
  CC_VAULT_ADDRESS_TRON: 'THOTTRON',
  CC_VAULT_ADDRESS_POLYGON: '0xHOTPOLY',
  CRYPTAPI_COLD_WALLET_BSC: '0xCOLDBSC',
  CRYPTAPI_COLD_WALLET_TRON: 'TCOLDTRON',
  CRYPTAPI_COLD_WALLET_POLYGON: '0xCOLDPOLY',
  CRYPTAPI_HOT_WALLET_POLYGON: '0xHOTPOLY',
  CRYPTAPI_COLD_SPLIT: '0.8',
  CRYPTAPI_HOT_SPLIT: '0.2',
}

const cfg = getConfig(baseEnv)
assert.equal(coldWalletAddressFor(cfg, 'BEP20'), '0xCOLDBSC')
assert.equal(hotWalletAddressFor(cfg, 'BEP20'), '0xHOTBSC')
assert.equal(cryptapiPayoutAddress(cfg, 'BEP20'), '0.8000@0xCOLDBSC|0.2000@0xHOTBSC')
assert.equal(cryptapiPayoutAddress(cfg, 'TRC20'), '0.8000@TCOLDTRON|0.2000@THOTTRON')
assert.equal(cryptapiPayoutAddress(cfg, 'POLYGON'), '0.8000@0xCOLDPOLY|0.2000@0xHOTPOLY')
console.log('PASS split address built from cold/hot env')

assert.throws(
  () => getConfig({ ...baseEnv, CRYPTAPI_COLD_SPLIT: '0.9', CRYPTAPI_HOT_SPLIT: '0.2' }),
  /sum to 1/,
)
assert.equal(vaultAddressFor(cfg, 'ERC20'), null)
assert.equal(hotWalletAddressFor(cfg, 'ERC20'), null)
console.log('PASS split percentages must sum to 1 and ERC20 does not reuse a BSC vault')

assert.equal(cryptapiTickerFor(cfg, 'BEP20', 'USDT'), 'bep20/usdt')
assert.equal(cryptapiTickerFor(cfg, 'TRC20', 'USDT'), 'trc20/usdt')
assert.equal(cryptapiTickerFor(cfg, 'ERC20', 'USDT'), 'erc20/usdt')
assert.equal(cryptapiTickerFor(cfg, 'POLYGON', 'USDT'), 'polygon/usdt')
assert.equal(cryptapiTickerFor(cfg, 'BEP20', 'USDC'), 'bep20/usdc')
assert.equal(cryptapiTickerFor(cfg, 'POLYGON', 'USDC'), 'polygon/usdc')
assert.equal(cryptapiTickerFor(cfg, 'TRC20', 'USDC'), null)
console.log('PASS asset-aware tickers resolve')

assert.equal(cryptoChiefNetworkFor(cfg, 'ERC20'), 'ETH_MAINNET')
assert.equal(cryptoChiefNetworkFor(cfg, 'POLYGON'), 'POLYGON_MAINNET')
assert.equal(tokenContractFor(cfg, 'POLYGON', 'USDC'), '0x3c499c542cef5e3811e1192ce70d8cc03d5c3359')
assert.equal(tokenContractFor(cfg, 'POLYGON', 'USDT'), '0xc2132D05D31c914a87C6611C10748AEb04B58e8F')
assert.equal(tokenContractFor(cfg, 'ERC20', 'USDT'), '0xdAC17F958D2ee523a2206206994597C13D831ec7')
assert.equal(vaultAddressFor(cfg, 'POLYGON'), '0xHOTPOLY')
console.log('PASS Polygon and ERC20 payout rails resolve')

const noPolygonVault = getConfig({ ...baseEnv, CC_VAULT_ADDRESS_POLYGON: '', CC_VAULT_ADDRESS: '0xGENERIC' })
assert.equal(vaultAddressFor(noPolygonVault, 'POLYGON'), null)
assert.equal(vaultAddressFor(noPolygonVault, 'BEP20'), '0xHOTBSC')
const noTronVault = getConfig({ ...baseEnv, CC_VAULT_ADDRESS_TRON: '', CC_VAULT_ADDRESS: '0xGENERIC' })
assert.equal(vaultAddressFor(noTronVault, 'TRC20'), null)
console.log('PASS TRON and Polygon refuse generic EVM vault fallbacks')

const noTronHot = getConfig({ ...baseEnv, CC_VAULT_ADDRESS_TRON: '', CRYPTAPI_HOT_WALLET_TRON: '', CC_VAULT_ADDRESS: '0xGENERIC' })
assert.equal(hotWalletAddressFor(noTronHot, 'TRC20'), null)
assert.equal(cryptapiPayoutAddress(noTronHot, 'TRC20'), 'TCOLDTRON')
const noPolygonHot = getConfig({ ...baseEnv, CC_VAULT_ADDRESS_POLYGON: '', CRYPTAPI_HOT_WALLET_POLYGON: '', CC_VAULT_ADDRESS: '0xGENERIC' })
assert.equal(hotWalletAddressFor(noPolygonHot, 'POLYGON'), null)
assert.equal(cryptapiPayoutAddress(noPolygonHot, 'POLYGON'), '0xCOLDPOLY')
console.log('PASS TRON and Polygon refuse generic hot-wallet fallbacks')

const npPayload = { payment_status: 'finished', order_id: 'np_test', payment_id: '123' }
const npRaw = JSON.stringify(npPayload)
const npSecret = 'test-secret'
const npSorted = Object.keys(npPayload).sort().reduce((acc, key) => { acc[key] = npPayload[key]; return acc }, {})
const npSignature = crypto.createHmac('sha512', npSecret).update(JSON.stringify(npSorted)).digest('hex')
assert.equal(verifyWebhookSignature(npRaw, npSignature, npSecret), true)
assert.equal(verifyWebhookSignature(JSON.stringify({ ...npPayload, payment_status: 'confirmed' }), npSignature, npSecret), false)
assert.equal(findPayCurrency('USDT', 'TRC20').network.pay_currency, 'usdttrc20')
assert.equal(findPayCurrency('USDC', 'POL').network.pay_currency, 'usdcpolygon')
assert.ok(MULTI_COINS.length >= 15)
assert.equal(isPaidStatus('sending'), false)
assert.equal(isPaidStatus('confirmed'), false)
assert.equal(isPaidStatus('finished'), true)
console.log('PASS NOWPayments IPN HMAC-SHA512, final-status gating, and 15+ coin catalogue')

const noCold = getConfig({ ...baseEnv, CRYPTAPI_COLD_WALLET_BSC: '', CRYPTAPI_COLD_WALLET_TRON: '' })
assert.equal(cryptapiPayoutAddress(noCold, 'BEP20'), '0xHOTBSC')
assert.equal(cryptapiPayoutAddress(noCold, 'TRC20'), 'THOTTRON')
console.log('PASS missing cold wallet falls back to hot')

const same = getConfig({ ...baseEnv, CRYPTAPI_COLD_WALLET_BSC: '0xHOTBSC', CRYPTAPI_COLD_WALLET_TRON: 'THOTTRON' })
assert.equal(cryptapiPayoutAddress(same, 'BEP20'), '0xHOTBSC')
assert.equal(cryptapiPayoutAddress(same, 'TRC20'), 'THOTTRON')
console.log('PASS identical cold/hot avoids a pointless split')

let captured = ''
const fakeFetch = async (url) => {
  captured = url
  return {
    ok: true,
    text: async () => JSON.stringify({
      address_in: '0xIN',
      address_out: '0.8@0xCOLDBSC|0.2@0xHOTBSC',
      minimum_transaction_coin: '1',
    }),
  }
}

const client = createCryptApiClient(cfg, fakeFetch)
const created = await client.createDepositAddress({
  network: 'BEP20',
  userId: '58',
  nonce: 'abc',
  callbackUrl: 'https://example.com/cb',
})
assert.ok(captured.includes(encodeURIComponent('0.8000@0xCOLDBSC|0.2000@0xHOTBSC')), captured)
assert.equal(created.address_in, '0xIN')
console.log('PASS CryptAPI create receives the 80/20 split')

await client.createDepositAddress({
  network: 'POLYGON',
  asset: 'USDT',
  userId: '58',
  nonce: 'abc',
  callbackUrl: 'https://example.com/cb',
})
assert.ok(captured.includes('/polygon/usdt/create/'), captured)
console.log('PASS Polygon USDT uses polygon/usdt')

await client.createDepositAddress({
  network: 'BEP20',
  asset: 'USDC',
  userId: '58',
  nonce: 'abc',
  callbackUrl: 'https://example.com/cb',
})
assert.ok(captured.includes('/bep20/usdc/create/'), captured)
console.log('PASS BEP20 USDC uses bep20/usdc')

assert.throws(
  () => createOrderStore({ NODE_ENV: 'production' }),
  /refusing to use the in-memory store in production/,
)
console.log('PASS production refuses the in-memory order store')

console.log('CRYPTAPI SPLIT CHECKS PASSED')
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})

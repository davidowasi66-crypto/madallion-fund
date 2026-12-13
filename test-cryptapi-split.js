'use strict'

const assert = require('node:assert')
const { getConfig, coldWalletAddressFor, hotWalletAddressFor, cryptapiPayoutAddress } = require('./ledger-core')
const { createCryptApiClient } = require('./cryptapi-client')

async function main() {
const baseEnv = {
  CRYPTAPI_BASE_URL: 'https://api.cryptapi.io',
  CRYPTAPI_CALLBACK_URL: 'https://example.com/api/crypto/webhook',
  CRYPTAPI_TICKER_BSC: 'bep20/usdt',
  CRYPTAPI_TICKER_TRON: 'trc20/usdt',
  CC_VAULT_ADDRESS_BSC: '0xHOTBSC',
  CC_VAULT_ADDRESS_TRON: 'THOTTRON',
  CRYPTAPI_COLD_WALLET_BSC: '0xCOLDBSC',
  CRYPTAPI_COLD_WALLET_TRON: 'TCOLDTRON',
  CRYPTAPI_COLD_SPLIT: '0.8',
  CRYPTAPI_HOT_SPLIT: '0.2',
}

const cfg = getConfig(baseEnv)
assert.equal(coldWalletAddressFor(cfg, 'BEP20'), '0xCOLDBSC')
assert.equal(hotWalletAddressFor(cfg, 'BEP20'), '0xHOTBSC')
assert.equal(cryptapiPayoutAddress(cfg, 'BEP20'), '0.8000@0xCOLDBSC|0.2000@0xHOTBSC')
assert.equal(cryptapiPayoutAddress(cfg, 'TRC20'), '0.8000@TCOLDTRON|0.2000@THOTTRON')
console.log('PASS split address built from cold/hot env')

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

console.log('CRYPTAPI SPLIT CHECKS PASSED')
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})

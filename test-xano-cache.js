const assert = require('node:assert/strict')
const { cacheKey, invalidateReadCache } = require('./lib/xano-read-cache.js')

let checks = 0
function check(name, condition) {
  checks += 1
  if (!condition) throw new Error(`FAIL ${name}`)
  console.log(`PASS ${name}`)
}

function entry() {
  return { at: Date.now(), status: 200, headers: [], body: new ArrayBuffer(0) }
}

const cache = new Map()
function add(group, target, token) {
  const key = cacheKey(group, target, token)
  cache.set(key, entry())
  return key
}

const callerKey = add('ledger-api', 'https://xano.example/api:ledger-api/accounts?email=alice@example.com&secret=abc', 'token-a')
check('cache key does not retain the raw token', !callerKey.includes('token-a'))
check('cache key does not retain query values', !callerKey.includes('alice') && !callerKey.includes('secret=abc'))
check('cache key is stable for the same caller and target', cacheKey('ledger-api', 'https://xano.example/api:ledger-api/accounts?email=alice@example.com&secret=abc', 'token-a') === callerKey)

add('ledger-api', 'https://xano.example/api:ledger-api/transactions', 'token-a')
add('ledger-api', 'https://xano.example/api:ledger-api/accounts', 'token-b')
add('ledger-api', 'https://xano.example/api:ledger-api/public/plans', 'public')
add('ledger-api', 'https://xano.example/api:ledger-api/accounts', undefined)
add('yYNRHo4K', 'https://xano.example/api:yYNRHo4K/admin/payment-endpoints', 'token-a')
add('yYNRHo4K', 'https://xano.example/api:yYNRHo4K/public/plans', 'public')
add('dKuEO75q', 'https://xano.example/api:dKuEO75q/payments/status', 'token-a')
add('dKuEO75q', 'https://xano.example/api:dKuEO75q/public/rates', 'public')

invalidateReadCache(cache, 'ledger-api', ['transactions'], 'token-a')
check('a member write clears that member\'s cached reads', ![...cache.keys()].some((key) => key === callerKey))
check('a member write keeps another member\'s cache', [...cache.keys()].some((key) => key === cacheKey('ledger-api', 'https://xano.example/api:ledger-api/accounts', 'token-b')))
check('a member write keeps public cache', [...cache.keys()].some((key) => key === cacheKey('ledger-api', 'https://xano.example/api:ledger-api/public/plans', 'public')))
check('a member write keeps another group\'s cache', [...cache.keys()].some((key) => key === cacheKey('yYNRHo4K', 'https://xano.example/api:yYNRHo4K/admin/payment-endpoints', 'token-a')))

invalidateReadCache(cache, 'ledger-api', ['admin', 'fee-settings'], 'token-a')
check('an admin write clears public cache in the same group', ![...cache.keys()].some((key) => key === cacheKey('ledger-api', 'https://xano.example/api:ledger-api/public/plans', 'public')))
check('an admin write does not clear another group\'s public cache', [...cache.keys()].some((key) => key === cacheKey('yYNRHo4K', 'https://xano.example/api:yYNRHo4K/public/plans', 'public')))

invalidateReadCache(cache, 'yYNRHo4K', ['admin', 'payment-endpoints'], 'token-a')
check('an admin write clears that admin\'s cache', ![...cache.keys()].some((key) => key === cacheKey('yYNRHo4K', 'https://xano.example/api:yYNRHo4K/admin/payment-endpoints', 'token-a')))
check('an admin write clears public cache in its group', ![...cache.keys()].some((key) => key === cacheKey('yYNRHo4K', 'https://xano.example/api:yYNRHo4K/public/plans', 'public')))
check('an admin write does not clear another group\'s caller cache', [...cache.keys()].some((key) => key === cacheKey('dKuEO75q', 'https://xano.example/api:dKuEO75q/payments/status', 'token-a')))

invalidateReadCache(cache, 'ledger-api', ['accounts'], undefined)
check('an anonymous write clears anonymous cache', ![...cache.keys()].some((key) => key === cacheKey('ledger-api', 'https://xano.example/api:ledger-api/accounts', undefined)))

console.log(`\nALL ${checks} CACHE CHECKS PASSED`)

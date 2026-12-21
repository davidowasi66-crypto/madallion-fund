const { createHash } = require('node:crypto')

const READ_CACHE_TTL_MS = 60_000
const STALE_READ_CACHE_MS = 30 * 60_000
const READ_CACHE_MAX = 200

function cacheScope(identity) {
  return createHash('sha256').update(identity ?? 'anon').digest('hex')
}

function cacheKey(group, target, token) {
  return `${group}:${cacheScope(token)}:${createHash('sha256').update(target).digest('hex')}`
}

function pruneReadCache(cache, now = Date.now()) {
  for (const [key, entry] of cache) {
    if (now - entry.at >= STALE_READ_CACHE_MS) cache.delete(key)
  }
  while (cache.size > READ_CACHE_MAX) {
    const oldest = cache.keys().next().value
    if (oldest == null) break
    cache.delete(oldest)
  }
}

function invalidateReadCache(cache, group, path, token) {
  const callerPrefix = `${group}:${cacheScope(token)}:`
  for (const key of cache.keys()) {
    if (key.startsWith(callerPrefix)) cache.delete(key)
  }
  const publicWrite = ['yYNRHo4K', 'ledger-api'].includes(group)
    && (path[0] === 'admin' || path[0]?.startsWith('fn_admin') || path[0] === 'fee-policy' || path[0] === 'public')
  if (publicWrite) {
    const publicPrefix = `${group}:${cacheScope('public')}:`
    for (const key of cache.keys()) {
      if (key.startsWith(publicPrefix)) cache.delete(key)
    }
  }
}

module.exports = {
  READ_CACHE_TTL_MS,
  STALE_READ_CACHE_MS,
  READ_CACHE_MAX,
  cacheScope,
  cacheKey,
  pruneReadCache,
  invalidateReadCache,
}

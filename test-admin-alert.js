'use strict'

const http = require('node:http')
const assert = require('node:assert/strict')
const {
  buildTopupAlert,
  verifyAdminAlert,
  sendAdminAlert,
  storeAdminAlert,
} = require('./admin-alert')

const SECRET = `test-secret-${Date.now()}`
const payload = buildTopupAlert({
  requestId: 'wd-test-1',
  userId: 58,
  asset: 'USDT',
  net: 475,
  fee: 25,
  vaultBalance: 100,
})

assert.equal(payload.type, 'withdrawal.queued_for_topup')
assert.equal(payload.shortfall, 375)

function startServer(handler) {
  return new Promise((resolve) => {
    const server = http.createServer(handler)
    server.listen(0, '127.0.0.1', () => resolve(server))
  })
}

async function main() {
  let received = null
  const receiver = await startServer((req, res) => {
    let body = ''
    req.on('data', (chunk) => {
      body += chunk
    })
    req.on('end', () => {
      const signature = req.headers['x-admin-alert-signature']
      const timestamp = req.headers['x-admin-alert-timestamp']
      const ok = verifyAdminAlert(body, signature, SECRET, timestamp)
      received = { ok, body, signature, timestamp }
      res.writeHead(ok ? 200 : 401, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ ok }))
    })
  })
  const { port } = receiver.address()
  const result = await sendAdminAlert(payload, {
    ADMIN_ALERT_WEBHOOK: `http://127.0.0.1:${port}/alert`,
    ADMIN_ALERT_SECRET: SECRET,
    ADMIN_ALERT_TIMEOUT_MS: '2000',
  })
  assert.equal(result.ok, true)
  assert.equal(received.ok, true)
  assert.equal(received.body, JSON.stringify(payload))
  assert.equal(verifyAdminAlert(`${received.body}x`, received.signature, SECRET, received.timestamp), false)
  assert.equal(verifyAdminAlert(received.body, received.signature, SECRET, String(Date.now() - 10 * 60 * 1000)), false)
  console.log('sender/receiver signature: PASS')
  console.log('tamper rejection: PASS')
  console.log('replay window rejection: PASS')

  let xanoRequest = null
  const xano = await startServer((req, res) => {
    let body = ''
    req.on('data', (chunk) => {
      body += chunk
    })
    req.on('end', () => {
      xanoRequest = {
        method: req.method,
        url: req.url,
        auth: req.headers.authorization,
        body: JSON.parse(body),
      }
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ id: 999 }))
    })
  })
  const xanoPort = xano.address().port
  const stored = await storeAdminAlert(payload, {
    XANO_ADMIN_URL: `http://127.0.0.1:${xanoPort}`,
    XANO_ADMIN_TOKEN: 'test-token',
  })
  assert.equal(stored.ok, true)
  assert.equal(xanoRequest.method, 'POST')
  assert.equal(xanoRequest.url, '/api:yYNRHo4K/admin/alerts')
  assert.equal(xanoRequest.auth, 'Bearer test-token')
  assert.equal(xanoRequest.body.event_type, 'withdrawal.queued_for_topup')
  assert.equal(xanoRequest.body.provider, 'crypto_chief')
  assert.equal(xanoRequest.body.reference, 'wd-test-1')
  assert.equal(xanoRequest.body.amount, 47500)
  assert.equal(xanoRequest.body.status, 'exception')
  assert.equal(xanoRequest.body.payload.requestId, 'wd-test-1')
  console.log('xano payment_events storage: PASS')

  receiver.close()
  xano.close()
  console.log('ADMIN ALERT CHECKS PASSED')
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})

import test from 'node:test'
import assert from 'node:assert/strict'
import { isTrustedLoopback } from '../lib/guard.js'

const req = (headers) => ({ headers })

test('accepts loopback Host without Origin', () => {
  assert.equal(isTrustedLoopback(req({ host: '127.0.0.1:57492' })), true)
  assert.equal(isTrustedLoopback(req({ host: 'localhost:57492' })), true)
  assert.equal(isTrustedLoopback(req({ host: '[::1]:57492' })), true)
  assert.equal(isTrustedLoopback(req({ host: 'example.com:57492' })), false)
})

test('rejects a loopback Origin on another port', () => {
  const headers = { host: '127.0.0.1:57492', origin: 'http://127.0.0.1:9999' }
  assert.equal(isTrustedLoopback(req(headers)), false)
  assert.equal(isTrustedLoopback(req({ ...headers, origin: 'http://127.0.0.1:57492' })), true)
  assert.equal(isTrustedLoopback(req({ page: 'x', host: '127.0.0.1:57492', origin: 'http://localhost:57492' })), true)
  assert.equal(isTrustedLoopback(req({ host: '127.0.0.1:57492', origin: 'https://example.com' })), false)
})

test('validates Sec-Fetch-Site for state-changing routes', () => {
  const base = { host: '127.0.0.1:57492' }
  assert.equal(isTrustedLoopback(req(base), { requireSameOrigin: true }), true)
  assert.equal(isTrustedLoopback(req({ ...base, 'sec-fetch-site': 'same-origin' }), { requireSameOrigin: true }), true)
  assert.equal(isTrustedLoopback(req({ ...base, 'sec-fetch-site': 'none' }), { requireSameOrigin: true }), true)
  assert.equal(isTrustedLoopback(req({ ...base, 'sec-fetch-site': 'same-site' }), { requireSameOrigin: true }), false)
  assert.equal(isTrustedLoopback(req({ ...base, 'sec-fetch-site': 'cross-site' }), { requireSameOrigin: true }), false)
})

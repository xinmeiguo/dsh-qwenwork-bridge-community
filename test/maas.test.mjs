import test from 'node:test'
import assert from 'node:assert/strict'
import { MaasKeyStore } from '../lib/maas.js'

const okResponse = (token, expiresAtMs) => ({
  ok: true,
  status: 200,
  text: async () => JSON.stringify({
    access_token: token,
    base_url: 'https://api.example.test',
    expires_at_ms: expiresAtMs,
  }),
})

test('shares one in-flight mint per token', async (t) => {
  const originalFetch = globalThis.fetch
  t.after(() => { globalThis.fetch = originalFetch })
  let calls = 0
  let resolveFetch
  globalThis.fetch = () => {
    calls += 1
    return new Promise((resolve) => { resolveFetch = () => resolve(okResponse('A', Date.now() + 3600_000)) })
  }
  const store = new MaasKeyStore({ gatewayOrigin: 'https://gateway.example.test' })
  const p1 = store.key('token-a')
  const p2 = store.key('token-a')
  assert.equal(calls, 1)
  resolveFetch()
  const [a, b] = await Promise.all([p1, p2])
  assert.equal(a.accessToken, 'A')
  assert.equal(b.accessToken, 'A')
  assert.equal(store.snapshot().hasKey, true)
})

test('does not let a late mint for an old token overwrite the new account', async (t) => {
  const originalFetch = globalThis.fetch
  t.after(() => { globalThis.fetch = originalFetch })
  const pending = []
  globalThis.fetch = (url, options) => new Promise((resolve) => {
    pending.push({ auth: options.headers.authorization, resolve })
  })
  const store = new MaasKeyStore({ gatewayOrigin: 'https://gateway.example.test' })
  const pA = store.key('token-a')
  const pB = store.key('token-b')
  const b = pending.find((entry) => entry.auth === 'Bearer token-b')
  b.resolve(okResponse('B', Date.now() + 3600_000))
  await pB
  const a = pending.find((entry) => entry.auth === 'Bearer token-a')
  a.resolve(okResponse('A', Date.now() + 3600_000))
  await pA
  assert.equal(store.current.accessToken, 'B')
  assert.equal(store.boundToken, 'token-b')
  assert.equal(store.current.accessToken, 'B')
})

test('times out a hung mint and allows a forced retry', async (t) => {
  const originalFetch = globalThis.fetch
  t.after(() => { globalThis.fetch = originalFetch })
  let calls = 0
  globalThis.fetch = (url, options) => {
    calls += 1
    if (calls === 1) {
      return new Promise((resolve, reject) => {
        options.signal.addEventListener('abort', () => reject(options.signal.reason), { once: true })
      })
    }
    return Promise.resolve(okResponse('C', Date.now() + 3600_000))
  }
  const store = new MaasKeyStore({ gatewayOrigin: 'https://gateway.example.test', mintTimeoutMs: 20 })
  await assert.rejects(store.key('token-c'), /mint request failed|timeout|aborted/i)
  const key = await store.key('token-c', true)
  assert.equal(key.accessToken, 'C')
  assert.equal(calls, 2)
})

test('invalidate() discards in-flight mints from the previous epoch', async (t) => {
  const originalFetch = globalThis.fetch
  t.after(() => { globalThis.fetch = originalFetch })
  let resolveFetch
  globalThis.fetch = () => new Promise((resolve) => { resolveFetch = () => resolve(okResponse('A', Date.now() + 3600_000)) })
  const store = new MaasKeyStore({ gatewayOrigin: 'https://gateway.example.test' })
  const pending = store.key('token-a')
  store.invalidate()
  resolveFetch()
  await pending
  assert.equal(store.snapshot().hasKey, false)
  assert.equal(store.current, undefined)
})

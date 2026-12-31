import test from 'node:test'
import assert from 'node:assert/strict'
import {
  classifyKeyFailure,
  createQwenworkShim,
  describeUpstream,
  mapUpstreamStatus,
} from '../lib/shim.js'

test('maps upstream statuses and key failures', () => {
  assert.equal(mapUpstreamStatus(401), 401)
  assert.equal(mapUpstreamStatus(429), 402)
  assert.equal(mapUpstreamStatus(503), 502)
  assert.equal(mapUpstreamStatus(404), 404)
  assert.equal(classifyKeyFailure(Object.assign(new Error('engine key mint rejected (401): expired'), { status: 401 })).status, 401)
  assert.equal(classifyKeyFailure(Object.assign(new Error('engine key mint rejected (402): quota'), { status: 402 })).status, 402)
  assert.equal(classifyKeyFailure(new Error('engine key mint request failed: fetch failed')).status, 502)
  assert.equal(classifyKeyFailure(new Error('千问办公 is not signed in (no auth-v2.dat)')).status, 401)
  assert.equal(describeUpstream('{"error":{"message":"bad"}}'), 'bad')
  assert.equal(describeUpstream('').length > 0, true)
})

test('shim requires its bearer and serves /v1/models', async () => {
  const shim = createQwenworkShim({
    resolveCredential: async () => ({ credential: { token: 'jwt' } }),
    keystore: { key: async () => ({ accessToken: 'upstream', baseUrl: 'http://127.0.0.1:1' }) },
    catalog: { current: () => [{ id: 'm1', name: 'M1' }] },
  })
  await shim.ready
  try {
    const base = shim.baseUrl()
    const unauthorized = await fetch(`${base}/v1/models`)
    assert.equal(unauthorized.status, 401)
    const authorized = await fetch(`${base}/v1/models`, {
      headers: { authorization: `Bearer ${shim.token()}` },
    })
    assert.equal(authorized.status, 200)
    const body = await authorized.json()
    assert.deepEqual(body.data.map((model) => model.id), ['m1'])
  } finally {
    await shim.close()
  }
})

test('key failure classification is reflected in the chat error response', async () => {
  const shim = createQwenworkShim({
    resolveCredential: async () => ({ credential: { token: 'jwt' } }),
    keystore: { key: async () => { throw Object.assign(new Error('engine key mint rejected (401): JWT is expired'), { status: 401 }) } },
    catalog: { current: () => [] },
  })
  await shim.ready
  try {
    const response = await fetch(`${shim.baseUrl()}/v1/chat/completions`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${shim.token()}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ model: 'm1', messages: [] }),
    })
    assert.equal(response.status, 401)
    const body = await response.json()
    assert.equal(body.error.type, 'authentication_error')
  } finally {
    await shim.close()
  }
})

import test from 'node:test'
import assert from 'node:assert/strict'
import {
  beijingDayKey,
  claimCheckin,
  msUntilNextBeijingMidnight,
  normalizeCheckinStatus,
} from '../lib/checkin.js'

test('only AVAILABLE enables automatic check-in', () => {
  assert.deepEqual(
    (({ enable, checkedIn }) => ({ enable, checkedIn }))(normalizeCheckinStatus({ data: { dailyCheckIn: { status: 'AVAILABLE', checkedIn: false } } })),
    { enable: true, checkedIn: false },
  )
  assert.equal(normalizeCheckinStatus({ data: { dailyCheckIn: { status: 'DISABLED' } } }).enable, false)
  assert.equal(normalizeCheckinStatus({ data: { dailyCheckIn: { status: '' } } }).enable, false)
  assert.equal(normalizeCheckinStatus({}).enable, false)
  assert.equal(normalizeCheckinStatus({ data: { dailyCheckIn: { status: 'CLAIMED' } } }).checkedIn, true)
})

test('claim only succeeds on explicit success/claimed flags', async (t) => {
  const originalFetch = globalThis.fetch
  t.after(() => { globalThis.fetch = originalFetch })
  const variant = { gatewayOrigin: 'https://gateway.example.test' }
  const credential = { token: 'jwt' }

  globalThis.fetch = async () => ({
    status: 200,
    text: async () => JSON.stringify({ data: { dailyCheckInClaim: { rewardCredits: 5, success: false } } }),
  })
  const notClaimed = await claimCheckin(variant, credential)
  assert.equal(notClaimed.ok, false)
  assert.equal(notClaimed.reward, 5)

  globalThis.fetch = async () => ({
    status: 200,
    text: async () => JSON.stringify({ data: { dailyCheckInClaim: { success: true } } }),
  })
  assert.equal((await claimCheckin(variant, credential)).ok, true)

  globalThis.fetch = async () => ({ status: 404, text: async () => '' })
  assert.equal((await claimCheckin(variant, credential)).supported, false)
})

test('beijing day and next midnight', () => {
  assert.equal(beijingDayKey(Date.parse('2026-01-01T15:59:00Z')), '20260101')
  assert.equal(beijingDayKey(Date.parse('2026-01-01T16:00:00Z')), '20260102')
  assert.equal(
    msUntilNextBeijingMidnight(Date.parse('2026-01-01T15:59:00Z')),
    65_000,
  )
})

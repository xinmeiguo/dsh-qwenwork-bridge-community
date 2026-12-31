import test from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import { decryptOscrypt, tokenExpirySeconds } from '../lib/credential.js'

test('decrypts a v10 AES-GCM payload', () => {
  const key = crypto.randomBytes(32)
  const nonce = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv('aes-256-gcm', key, nonce)
  const plain = Buffer.from('{"token":"abc"}', 'utf8')
  const encrypted = Buffer.concat([cipher.update(plain), cipher.final()])
  const tag = cipher.getAuthTag()
  const blob = Buffer.concat([Buffer.from('v10'), nonce, encrypted, tag])
  assert.equal(decryptOscrypt(blob, key).toString('utf8'), plain.toString('utf8'))

  const tampered = Buffer.from(blob)
  tampered[tampered.length - 1] ^= 0xff
  assert.throws(() => decryptOscrypt(tampered, key))
})

test('reads exp from a JWT payload', () => {
  const payload = Buffer.from(JSON.stringify({ exp: 1234567890 })).toString('base64url')
  assert.equal(tokenExpirySeconds(`header.${payload}.signature`), 1234567890)
  assert.equal(tokenExpirySeconds('not-a-jwt'), undefined)
  assert.equal(tokenExpirySeconds('a.%%%.c'), undefined)
})

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { authEmailConfig } from './auth-config'

test('signup email uses the requested visible sender', () => {
  assert.equal(authEmailConfig.from.address, 'noreply@thecosign.app')
})
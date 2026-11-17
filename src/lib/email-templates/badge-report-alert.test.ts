import { test } from 'node:test'
import assert from 'node:assert/strict'
import { template } from './badge-report-alert'

test('safety report emails target the admin inbox', () => {
  assert.equal(template.to, 'admin@thecosign.app')
})
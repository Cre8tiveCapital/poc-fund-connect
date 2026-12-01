import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isSamePerson, signReferralCookie, verifyReferralCookie, REFERRAL_WINDOW_MS } from './referral-cookie'

const SECRET = 'unit-test-secret'
const T0 = 1_800_000_000_000

test('a referral link is honoured for 30 days and rejected after', async () => {
  const cookie = await signReferralCookie('abc12345', SECRET, T0)
  assert.deepEqual(await verifyReferralCookie(cookie, SECRET, T0 + REFERRAL_WINDOW_MS), { code: 'abc12345', capturedAt: T0 })
  assert.equal(await verifyReferralCookie(cookie, SECRET, T0 + REFERRAL_WINDOW_MS + 1), null)
})

test('an edited timestamp, edited code, unsigned value or wrong secret is rejected', async () => {
  const cookie = await signReferralCookie('abc12345', SECRET, T0)
  const [code, , sig] = cookie.split('.')
  const later = T0 + REFERRAL_WINDOW_MS + 1000
  assert.equal(await verifyReferralCookie(`${code}.${later}.${sig}`, SECRET, later), null)
  assert.equal(await verifyReferralCookie(`zzz99999.${T0}.${sig}`, SECRET, T0), null)
  assert.equal(await verifyReferralCookie('abc12345', SECRET, T0), null)
  assert.equal(await verifyReferralCookie(cookie, 'other-secret', T0), null)
})

test('a referrer never earns on their own donation, matched by account or by email', () => {
  assert.equal(isSamePerson({ userId: 'u1', email: 'a@x.com' }, { userIds: ['u1'], emails: [] }), true)
  assert.equal(isSamePerson({ userId: 'u1', email: 'A@x.com' }, { userIds: [null], emails: [' a@X.com '] }), true)
  assert.equal(isSamePerson({ userId: 'u1', email: 'a@x.com' }, { userIds: ['u2'], emails: ['b@x.com'] }), false)
})

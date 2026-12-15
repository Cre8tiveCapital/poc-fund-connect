import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { template } from './badge-report-alert'

test('badge report emails target safety@thecosign.app', () => {
  assert.equal(template.to, 'safety@thecosign.app')
})

test('the badge reporting action sends its fixed alert to safety@thecosign.app', () => {
  const source = readFileSync(new URL('../thread.functions.ts', import.meta.url), 'utf8')
  assert.match(source, /sendTemplateEmail\(\s*"badge-report-alert",\s*"safety@thecosign\.app"/)
})

test('the badge reporting action retains the three-open-report threshold', () => {
  const source = readFileSync(new URL('../thread.functions.ts', import.meta.url), 'utf8')
  assert.match(source, /if \(open\.length >= 3\)/)
})

test('the admin badge-report test sends alerts to safety@thecosign.app', () => {
  const source = readFileSync(new URL('../test-suite.functions.ts', import.meta.url), 'utf8')
  const badgeAction = source.split('export const testFileBadgeReport')[1]?.split('// List admin')[0]
  assert.ok(badgeAction)
  assert.match(badgeAction, /to: "safety@thecosign\.app"/)
})
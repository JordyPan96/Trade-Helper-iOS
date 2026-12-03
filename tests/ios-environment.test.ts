import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const script = fileURLToPath(new URL('../scripts/check-ios-environment.mjs', import.meta.url))
const fixture = {
  TRADE_HELPER_BUNDLE_ID: 'com.example.tradehelper',
  EXPO_PUBLIC_SUPABASE_URL: 'https://backend.example.test',
  EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test_key',
  APP_STORE_APPLE_ID: '12345678',
  EXPO_PUBLIC_SUPPORT_EMAIL: 'support@example.test',
  EXPO_PUBLIC_PRIVACY_URL: 'https://example.test/privacy',
}

function run({
  overrides = {}, testflight = true, internal = false, apple = true, journalStatus = 401, journalCode = '42501', journalFailures = 0,
}: {
  overrides?: Record<string, string>; testflight?: boolean; internal?: boolean; apple?: boolean; journalStatus?: number; journalCode?: string;
  journalFailures?: number;
} = {}) {
  const body = `
    let journalFailures = ${journalFailures}
    globalThis.fetch = async (url, options) => {
      if (url.origin !== 'https://backend.example.test' ||
          options.headers.apikey !== 'sb_publishable_test_key' || options.redirect !== 'error') {
        throw new Error('Unrecognized request')
      }
      if (url.pathname === '/auth/v1/settings') return Response.json({ external: { apple: ${apple} } })
      if (url.pathname === '/rest/v1/rpc/journal_sync_state') {
        if (journalFailures-- > 0) throw new DOMException('Timed out', 'TimeoutError')
        return Response.json({ code: ${JSON.stringify(journalCode)} }, { status: ${journalStatus} })
      }
      throw new Error('Unrecognized request path')
    }
  `
  return spawnSync(process.execPath, ['--import', 'data:text/javascript,' + encodeURIComponent(body), script,
    ...(testflight ? [internal ? '--testflight-internal' : '--testflight'] : [])],
  { encoding: 'utf8', env: { ...process.env, ...fixture, ...overrides } })
}

test('TestFlight validates Apple and authenticated-only sync before signing', () => {
  const result = run()
  assert.equal(result.status, 0, result.stderr)
  assert.match(result.stdout, /TestFlight backend preflight passed/)
  const unfinished = run({ apple: false, journalStatus: 404, journalCode: 'PGRST202' })
  assert.equal(unfinished.status, 1)
  assert.match(unfinished.stderr, /Enable Sign in with Apple/)
  assert.match(unfinished.stderr, /Apply the journal database migrations/)
  assert.doesNotMatch(unfinished.stderr, /sb_publishable_test_key/)
  const exposed = run({ journalStatus: 200, journalCode: '' })
  assert.equal(exposed.status, 1)
  assert.match(exposed.stderr, /Anonymous callers can access journal sync/)
  const gateway = run({ journalStatus: 401, journalCode: '' })
  assert.equal(gateway.status, 1)
  assert.match(gateway.stderr, /Could not verify journal sync permissions/)
})

test('TestFlight retries transient journal connectivity and still requires a permissions response', () => {
  const recovered = run({ journalFailures: 1 })
  assert.equal(recovered.status, 0, recovered.stderr)
  assert.match(recovered.stderr, /Supabase journal sync attempt 1 failed \(TimeoutError\)/)
  assert.match(recovered.stdout, /anonymous journal sync is denied/)

  const offline = run({ journalFailures: 3 })
  assert.equal(offline.status, 1)
  assert.match(offline.stderr, /Supabase journal sync could not be reached after 3 attempts/)
  assert.doesNotMatch(offline.stderr, /sb_publishable_test_key/)
})

test('TestFlight reports invalid release metadata before contacting its backend', () => {
  for (const [name, value] of [
    ['APP_STORE_APPLE_ID', 'not-numeric'],
    ['EXPO_PUBLIC_SUPPORT_EMAIL', 'missing-domain'],
    ['EXPO_PUBLIC_PRIVACY_URL', 'http://example.test/privacy'],
  ]) {
    const result = run({ overrides: { [name]: value } })
    assert.equal(result.status, 1)
    assert.ok(result.stderr.includes('Set ' + name), result.stderr)
  }
})

test('internal TestFlight can verify Apple and sync before public contact details are available', () => {
  const overrides = { EXPO_PUBLIC_SUPPORT_EMAIL: '', EXPO_PUBLIC_PRIVACY_URL: '' }
  const result = run({ internal: true, overrides })
  assert.equal(result.status, 0, result.stderr)
  assert.match(result.stdout, /TestFlight backend preflight passed/)

  const unauthorized = run({ internal: true, overrides, apple: false })
  assert.equal(unauthorized.status, 1)
  assert.match(unauthorized.stderr, /Enable Sign in with Apple/)

  const invalid = run({ internal: true, overrides: { ...overrides, EXPO_PUBLIC_PRIVACY_URL: 'http://example.test/privacy' } })
  assert.equal(invalid.status, 1)
  assert.match(invalid.stderr, /Set EXPO_PUBLIC_PRIVACY_URL/)
})

test('development checks accept a project being configured and reject a service key', () => {
  const result = run({ testflight: false, apple: false, overrides: { APP_STORE_APPLE_ID: '' } })
  assert.equal(result.status, 0, result.stderr)
  assert.doesNotMatch(result.stdout, /TestFlight backend preflight/)
  const unauthorized = run({ testflight: false, overrides: { EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_secret_test' } })
  assert.equal(unauthorized.status, 1)
  assert.match(unauthorized.stderr, /publishable or legacy anon key/)
  assert.doesNotMatch(unauthorized.stderr, /sb_secret_test/)
})

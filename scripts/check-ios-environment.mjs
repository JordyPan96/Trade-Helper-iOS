import { setTimeout as delay } from 'node:timers/promises'

const { env } = process
const bundleId = env.TRADE_HELPER_BUNDLE_ID
const supabaseUrl = URL.parse(env.EXPO_PUBLIC_SUPABASE_URL ?? '')
const publicKey = env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? ''

function isLegacyAnonKey(key) {
  const parts = key.split('.')
  if (parts.length !== 3 || parts.some(part => !/^[\w-]+$/.test(part))) return false
  try {
    return JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')).role === 'anon'
  } catch {
    return false
  }
}

function isHttpsUrl(url) {
  return url?.protocol === 'https:' && !url.username && !url.password
}

if (!bundleId || !/^[a-z\d-]+(?:\.[a-z\d-]+)+$/i.test(bundleId)) {
  throw new Error('Set TRADE_HELPER_BUNDLE_ID to the registered Apple bundle ID.')
}
if (!isHttpsUrl(supabaseUrl) || supabaseUrl.pathname !== '/' || supabaseUrl.search || supabaseUrl.hash) {
  throw new Error('Set EXPO_PUBLIC_SUPABASE_URL to the HTTPS project URL.')
}
const legacyAnonKey = isLegacyAnonKey(publicKey)
if (!/^sb_publishable_[\w-]+$/.test(publicKey) && !legacyAnonKey) {
  throw new Error('Use a Supabase publishable or legacy anon key in EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY.')
}
console.log('iOS bundle ID and public backend configuration are valid.')

const internalTestFlight = process.argv.includes('--testflight-internal')
if (internalTestFlight || process.argv.includes('--testflight')) {
  if (!/^[1-9]\d*$/.test(env.APP_STORE_APPLE_ID ?? '')) {
    throw new Error('Set APP_STORE_APPLE_ID to the numeric app ID from App Store Connect.')
  }
  const supportEmail = env.EXPO_PUBLIC_SUPPORT_EMAIL ?? ''
  const privacyUrl = env.EXPO_PUBLIC_PRIVACY_URL ?? ''
  if ((!internalTestFlight || supportEmail) && !/^[^\s@/?&#]+@[^\s@/?&#]+\.[^\s@/?&#]+$/.test(supportEmail)) {
    throw new Error('Set EXPO_PUBLIC_SUPPORT_EMAIL to the public support email address.')
  }
  if ((!internalTestFlight || privacyUrl) && !isHttpsUrl(URL.parse(privacyUrl))) {
    throw new Error('Set EXPO_PUBLIC_PRIVACY_URL to the public HTTPS privacy policy URL.')
  }

  async function supabaseGet(path, label) {
    const headers = { apikey: publicKey }
    if (legacyAnonKey) headers.Authorization = 'Bearer ' + publicKey
    const url = new URL(path, supabaseUrl)
    const maxAttempts = 3
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      let failure
      try {
        const response = await fetch(url, {
          headers, redirect: 'error', signal: AbortSignal.timeout(15000),
        })
        const body = await response.json().catch(() => null)
        const temporary = response.status === 408 || response.status === 429 || response.status >= 500
        if (!temporary || attempt === maxAttempts) return { status: response.status, ok: response.ok, body }
        failure = `HTTP ${response.status}`
      } catch (error) {
        const code = error?.cause?.code ?? error?.name
        failure = /^[a-z0-9_]{1,32}$/i.test(code ?? '') ? code : 'network error'
        if (attempt === maxAttempts) throw new Error(`Supabase ${label} could not be reached after ${maxAttempts} attempts (${failure}).`)
      }
      console.warn(`Supabase ${label} attempt ${attempt} failed (${failure}). Retrying.`)
      await delay(500 * attempt)
    }
  }

  const [auth, journal] = await Promise.all([
    supabaseGet('/auth/v1/settings', 'Auth settings'),
    supabaseGet('/rest/v1/rpc/journal_sync_state', 'journal sync'),
  ])
  const problems = []
  if (!auth.ok) problems.push('The public key could not read Supabase Auth settings (HTTP ' + auth.status + ').')
  else if (auth.body?.external?.apple !== true) problems.push('Enable Sign in with Apple in the linked Supabase project.')
  if (journal.status === 404) problems.push('Apply the journal database migrations to the linked Supabase project.')
  else if (journal.ok) problems.push('Anonymous callers can access journal sync. Review the deployed permissions.')
  else if ((journal.status !== 401 && journal.status !== 403) || journal.body?.code !== '42501') {
    problems.push('Could not verify journal sync permissions (HTTP ' + journal.status + ').')
  }
  if (problems.length) throw new Error(problems.join('\n'))
  console.log('TestFlight backend preflight passed. Apple is enabled and anonymous journal sync is denied.')
}

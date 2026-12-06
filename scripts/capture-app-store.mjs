import { readFileSync } from 'node:fs'
import { copyFile, mkdir, mkdtemp, readdir, rm } from 'node:fs/promises'
import { createPrivateKey, sign } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const { APP_STORE_APPLE_ID, APP_STORE_CONNECT_KEY_IDENTIFIER, APP_STORE_CONNECT_ISSUER_ID,
  APP_STORE_CONNECT_PRIVATE_KEY, TRADE_HELPER_BUNDLE_ID } = process.env
const [device, out] = process.argv.slice(2)
const verify = device === '--verify'
if (!APP_STORE_APPLE_ID || !APP_STORE_CONNECT_KEY_IDENTIFIER || !APP_STORE_CONNECT_ISSUER_ID ||
    !APP_STORE_CONNECT_PRIVATE_KEY || !TRADE_HELPER_BUNDLE_ID || !device || (!verify && !out)) {
  throw new Error('Run from the Codemagic screenshot workflow with the App Store Connect integration enabled.')
}

const b64 = value => Buffer.from(JSON.stringify(value)).toString('base64url')
const now = Math.floor(Date.now() / 1000)
const header = b64({ alg: 'ES256', kid: APP_STORE_CONNECT_KEY_IDENTIFIER, typ: 'JWT' })
const payload = b64({ aud: 'appstoreconnect-v1', iss: APP_STORE_CONNECT_ISSUER_ID, iat: now, exp: now + 120 })
const unsigned = `${header}.${payload}`
const key = APP_STORE_CONNECT_PRIVATE_KEY.includes('BEGIN PRIVATE KEY')
  ? APP_STORE_CONNECT_PRIVATE_KEY.replaceAll('\\n', '\n')
  : readFileSync(APP_STORE_CONNECT_PRIVATE_KEY.replace(/^@file:/, ''))
const signature = sign('sha256', Buffer.from(unsigned), { key: createPrivateKey(key), dsaEncoding: 'ieee-p1363' })
const authorization = `Bearer ${unsigned}.${signature.toString('base64url')}`

async function read(path) {
  const response = await fetch(`https://api.appstoreconnect.apple.com/v1/${path}`, {
    headers: { Authorization: authorization }, signal: AbortSignal.timeout(15000),
  })
  if (!response.ok) throw new Error(`Could not read the selected review draft (HTTP ${response.status}).`)
  return (await response.json()).data
}

const version = (await read(`apps/${APP_STORE_APPLE_ID}/appStoreVersions?filter[platform]=IOS`))
  .find(({ attributes }) => ['PREPARE_FOR_SUBMISSION', 'READY_FOR_REVIEW', 'REJECTED', 'DEVELOPER_REJECTED']
    .includes(attributes.appStoreState))
if (!version) throw new Error('An editable iOS version with a configured review account is required.')
const { demoAccountName, demoAccountPassword } = (await read(`appStoreVersions/${version.id}/appStoreReviewDetail`))?.attributes ?? {}
if (!demoAccountName || !demoAccountPassword) throw new Error('The review account must be saved before screenshot capture.')
if (verify) {
  console.log('The App Store Connect integration can read the configured review account.')
  process.exit(0)
}

const driverEnv = Object.fromEntries(['PATH', 'HOME', 'USER', 'JAVA_HOME', 'DEVELOPER_DIR', 'TMPDIR', 'LANG']
  .filter(name => name in process.env).map(name => [name, process.env[name]]))
const sessionOutput = await mkdtemp(join(tmpdir(), 'trade-helper-maestro-'))
try {
  const test = spawnSync('maestro', ['--device', device, 'test', 'tests/app-store-screenshots.yaml', '--test-output-dir', sessionOutput], {
    env: { ...driverEnv, MAESTRO_APP_ID: TRADE_HELPER_BUNDLE_ID, MAESTRO_EMAIL: demoAccountName, MAESTRO_PASSWORD: demoAccountPassword },
    encoding: 'utf8', timeout: 360000,
  })
  const redact = text => (text ?? '').replaceAll(demoAccountName, '[review email]').replaceAll(demoAccountPassword, '[review password]')
  process.stdout.write(redact(test.stdout))
  process.stderr.write(redact(test.stderr))
  const filenames = ['01-overview.png', '02-trade-workflow.png', '03-trade-record.png', '04-trade-sizing.png', '05-strategies.png']
  const outputs = await readdir(sessionOutput, { recursive: true, withFileTypes: true })
  await mkdir(out, { recursive: true })
  for (const filename of filenames) {
    const matches = outputs.filter(entry => entry.isFile() && entry.name === filename)
    if (!matches.length && (test.error || test.status !== 0)) continue
    if (matches.length !== 1) throw new Error(`Expected one native capture named ${filename}.`)
    await copyFile(join(matches[0].parentPath, filename), join(out, filename))
  }
  if (test.error || test.status !== 0) throw new Error(`Native App Store screenshot capture failed${test.error?.code ? ` (${test.error.code})` : ''}.`)
} finally {
  await rm(sessionOutput, { recursive: true, force: true })
}

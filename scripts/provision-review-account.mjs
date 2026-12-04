import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { writeFile } from 'node:fs/promises'
import { isAbsolute, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createClient } from '@supabase/supabase-js'

const url = new URL(process.env.EXPO_PUBLIC_SUPABASE_URL ?? '')
const publicKey = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY
const serviceKey = process.env.TRADE_HELPER_REVIEW_SERVICE_KEY
const output = process.argv[2]
assert.match(url.origin, /^https:\/\/[a-z0-9]{20}\.supabase\.co$/)
assert.equal(url.hostname.split('.')[0], process.env.TRADE_HELPER_REVIEW_PROJECT, 'Confirm the intended Supabase project.')
assert.ok(publicKey && serviceKey && publicKey !== serviceKey, 'Use separate publishable and service keys.')
assert.ok(output && isAbsolute(output), 'Provide an absolute path outside the repository for the generated credentials.')
const fromRepository = relative(fileURLToPath(new URL('..', import.meta.url)), output)
assert.ok(isAbsolute(fromRepository) || fromRepository.split(/[\\/]/)[0] === '..', 'Keep the credentials outside the repository.')

const auth = { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
const admin = createClient(url.origin, serviceKey, { auth })
const client = createClient(url.origin, publicKey, { auth })
const email = `trade-helper-review-${randomBytes(6).toString('hex')}@example.test`
const password = randomBytes(24).toString('hex')
const must = (result, operation) => {
  if (result.error) throw new Error(`${operation} failed (${result.error.code ?? result.error.status ?? 'unknown error'}).`)
  return result.data
}
const commit = async command => must(await client.rpc('journal_command', { command }), command.kind)
const user = must(await admin.auth.admin.createUser({ email, password, email_confirm: true }), 'Create review account').user
try {
  must(await client.auth.signInWithPassword({ email, password }), 'Sign in to the review account')
  must(await client.rpc('initialize_journal', { zone: 'Australia/Sydney', full_name: 'Trade Helper Demo' }), 'Initialise review journal')
  await commit({ kind: 'account', patch: { balance: '10000' } })

  const condition = { id: randomUUID(), title: 'Market Structure', type: 'text', required: true, options: [] }
  const setups = ['Pin Bar Reversal', 'Range Breakout'].map((name, index) => {
    const strategy = { id: randomUUID(), name, icon: 'layers', conditions: [condition], risk: null }
    return { strategy, market: { id: randomUUID(), symbol: index ? 'EUR/USD' : 'XAU/USD',
      name: index ? 'Euro / US Dollar' : 'Gold / US Dollar', strategyIds: [strategy.id] } }
  })
  for (const { strategy, market } of setups) {
    await commit({ kind: 'strategy', strategy })
    await commit({ kind: 'market', market })
  }

  const idea = index => ({ id: randomUUID(), marketId: setups[index].market.id, strategyId: setups[index].strategy.id,
    side: 'buy', entry: index ? '1.085' : '2310', stop: index ? '1.082' : '2305',
    target: index ? '1.091' : '2320', answers: { [condition.id]: 'Uptrend' } })
  const results = [156, -50, 192, 84, -65, 210]
  for (const [index, pnl] of results.entries()) {
    const currency = index % 2
    const trade = idea(currency)
    await commit({ kind: 'activate', trade })
    await commit({ kind: 'condition', id: trade.id, conditionId: condition.id, met: true })
    for (const expected of ['idea', 'conditions_met', 'order_placed']) await commit({ kind: 'advance', id: trade.id, expected })
    const closedAt = new Date(Date.now() - (26 - index * 4) * 86400000).toISOString()
    const exit = pnl < 0 ? trade.stop : currency ? '1.09' : '2318'
    await commit({ kind: 'close', id: trade.id, exit, pnl: String(pnl), closedAt, notes: 'Reviewed the setup and recorded the exit.' })
  }
  await commit({ kind: 'activate', trade: idea(0) })
  await commit({ kind: 'activate', trade: idea(1) })
  await commit({ kind: 'draft', trade: idea(0) })

  const trades = must(await client.from('journal_trades').select('status'), 'Verify sample journal')
  assert.equal(trades.filter(({ status }) => status === 'closed').length, results.length)
  await writeFile(output, JSON.stringify({ email, password, userId: user.id }) + '\n', { flag: 'wx', mode: 0o600 })
  console.log('Review account provisioned and its sample journal verified. Credentials saved to the requested local file.')
} catch (error) {
  must(await admin.auth.admin.deleteUser(user.id), 'Remove incomplete review account')
  throw error
}

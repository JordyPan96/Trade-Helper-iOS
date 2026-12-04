import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import Decimal from 'decimal.js'

const url = new URL(process.env.EXPO_PUBLIC_SUPABASE_URL ?? '')
const publicKey = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY
const serviceKey = process.env.TRADE_HELPER_SMOKE_SERVICE_KEY
assert.match(url.origin, /^https:\/\/[a-z0-9]{20}\.supabase\.co$/)
assert.equal(process.env.TRADE_HELPER_SMOKE_PROJECT, url.hostname.split('.')[0], 'Confirm the test project.')
assert.ok(publicKey && serviceKey && publicKey !== serviceKey, 'Provide the public key and separate service key.')
const options = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } }
const admin = createClient(url.origin, serviceKey, options)
const users = []
const objects = []

function must(result, action) {
  if (result.error) {
    const code = result.error.code ?? result.error.context?.status ?? result.error.status ?? result.error.name
    throw new Error(action + ' failed (' + code + ').')
  }
  return result.data
}

async function fixtureAccount() {
  const email = 'trade-helper-smoke-' + randomUUID() + '@example.test'
  const password = randomUUID() + randomUUID()
  const created = must(await admin.auth.admin.createUser({ email, password, email_confirm: true }), 'Create test account')
  users.push(created.user.id)
  return { id: created.user.id, email, password, client: await login({ email, password }) }
}

async function login({ email, password }) {
  const client = createClient(url.origin, publicKey, options)
  must(await client.auth.signInWithPassword({ email, password }), 'Sign in test account')
  return client
}

const run = async (client, command) => must(await client.rpc('journal_command', { command }), command.kind)
const setup = async (client) => must(await client.rpc('initialize_journal', { zone: 'Australia/Sydney' }), 'Initialize journal')
const readOne = async (client, table, id) => must(await client.from(table).select('data').eq('id', id).maybeSingle(), 'Read ' + table)?.data

try {
  const first = await fixtureAccount()
  const { client } = first
  const second = await fixtureAccount()
  assert.equal(await setup(client), false)
  assert.equal(await setup(second.client), false)
  assert.deepEqual(must(await client.from('journal_trades').select('id'), 'Read empty journal'), [])
  await run(client, { kind: 'account', patch: { balance: '10000', monthlyLimit: 1 } })
  const strategy = { id: randomUUID(), name: 'Cloud Gold Setup', icon: 'candles', risk: null,
    conditions: [{ id: randomUUID(), title: 'Market Structure', type: 'single', options: ['Uptrend', 'Reversal'], required: true }] }
  const emptyStrategy = { ...strategy, conditions: [] }
  const saveEmptyStrategy = () => client.rpc('journal_command', { command: { kind: 'strategy', strategy: emptyStrategy } })
  assert.match((await saveEmptyStrategy()).error?.message ?? '', /Add at least one condition/)
  assert.equal(await readOne(client, 'journal_strategies', strategy.id), undefined)
  const market = { id: randomUUID(), name: 'Gold', symbol: 'XAU/USD', strategyIds: [strategy.id] }
  await run(client, { kind: 'strategy', strategy: { ...strategy, name: 'Initial Gold Setup' } })
  await run(client, { kind: 'strategy', strategy })
  assert.match((await saveEmptyStrategy()).error?.message ?? '', /Add at least one condition/)
  assert.deepEqual((await readOne(client, 'journal_strategies', strategy.id)).conditions, strategy.conditions)
  await run(client, { kind: 'market', market })
  await run(client, { kind: 'market', market: { ...market, name: 'Gold Review' } })
  const savedMarket = await readOne(client, 'journal_markets', market.id)
  assert.equal(savedMarket.name, 'Gold Review')
  assert.deepEqual(savedMarket.strategyIds, [strategy.id])
  const linkedStrategy = { ...strategy, id: randomUUID(), name: 'Added from trade form' }
  const createAttached = { kind: 'strategy', strategy: linkedStrategy, assignToMarket: market.id }
  const attached = await run(client, createAttached)
  assert.ok(attached.strategies.some(item => item.id === linkedStrategy.id))
  assert.deepEqual(attached.markets.find(item => item.id === market.id).strategyIds, [strategy.id, linkedStrategy.id])
  assert.deepEqual((await run(client, createAttached)).markets.find(item => item.id === market.id).strategyIds, [strategy.id, linkedStrategy.id])
  const rejectedLink = { ...createAttached, strategy: { ...linkedStrategy, id: randomUUID() } }
  assert.match((await second.client.rpc('journal_command', { command: rejectedLink })).error?.message ?? '', /market is no longer available/i)
  assert.equal(await readOne(second.client, 'journal_strategies', rejectedLink.strategy.id), undefined)
  await run(client, { kind: 'deleteStrategy', id: linkedStrategy.id })
  console.log('Hosted strategy creation atomically appended the link, preserved existing assignments, and rejected a cross-account link.')
  const trade = { id: randomUUID(), marketId: market.id, strategyId: strategy.id, side: 'buy',
    entry: '2310', stop: '2305', target: '', answers: { [strategy.conditions[0].id]: 'Uptrend' } }

  const draft = await run(client, { kind: 'draft', trade })
  assert.equal(draft.trade.status, 'draft')
  const resumed = await login(first)
  assert.equal((await readOne(resumed, 'journal_trades', trade.id)).answers[strategy.conditions[0].id], 'Uptrend')
  const editedTrade = { ...trade, target: '2320' }
  assert.equal((await run(client, { kind: 'draft', trade: editedTrade })).trade.target, '2320')
  const spare = { ...trade, id: randomUUID() }
  await run(client, { kind: 'draft', trade: spare })
  await run(client, { kind: 'deleteTrade', id: spare.id, expected: 'draft' })
  assert.equal(await readOne(client, 'journal_trades', spare.id), undefined)
  await run(client, { kind: 'activate', trade: spare })
  await run(client, { kind: 'deleteTrade', id: spare.id, expected: 'idea' })
  assert.equal(await readOne(client, 'journal_trades', spare.id), undefined)

  const quote = must(await client.rpc('journal_fx', { from_code: 'USD', to_code: 'AUD' }), 'Read USD/AUD')
  const cross = must(await client.rpc('journal_fx', { from_code: 'JPY', to_code: 'AUD' }), 'Read JPY/AUD')
  const snapshot = must(await admin.from('journal_ecb_rates').select('code,rate,date')
    .in('code', ['AUD', 'JPY', 'USD']).in('date', [quote.date, cross.date]), 'Read the persisted ECB snapshot')
  const cached = (code, date) => snapshot.find(row => row.code === code && row.date === date)?.rate
  const crossAud = cached('AUD', cross.date)
  const crossJpy = cached('JPY', cross.date)
  assert.ok(crossAud && crossJpy, 'Both sides of the cross rate must share a quote date.')
  assert.ok(new Decimal(cross.rate).minus(new Decimal(crossAud).div(crossJpy)).abs().lt('0.000000000001'))
  assert.equal(quote.source, 'ECB')
  assert.equal(cross.source, 'ECB')
  assert.ok(new Decimal(quote.rate).minus(new Decimal(cached('AUD', quote.date)).div(cached('USD', quote.date))).abs().lt('0.000000000001'))
  assert.equal(must(await client.rpc('journal_fx', { from_code: 'USD', to_code: 'XOF' }), 'Confirm unlisted currency'), null)
  const source = new URL('https://api.frankfurter.dev/v2/providers/ecb/rates')
  source.searchParams.set('date', cross.date)
  const response = await fetch(source, { signal: AbortSignal.timeout(15_000) })
  assert.ok(response.ok, 'Read ECB rates for the corresponding quote date.')
  const provider = await response.json()
  for (const [code, saved] of [['AUD', crossAud], ['JPY', crossJpy]]) {
    const live = provider.find(row => row.date === cross.date && row.quote === code)?.rate
    assert.ok(live > 0, 'Read the provider quote for ' + code)
    console.log(code + ' on ' + cross.date + ': cached ' + saved + ', provider now ' + live)
  }
  for (const [risk, amount, percent] of [
    [{ mode: 'percentage', value: '2.5' }, 250, 2.5],
    [{ mode: 'fixed', value: '190', currency: 'AUD' }, 190, 1.9],
  ]) {
    await run(client, { kind: 'account', patch: { risk } })
    const { trade: riskExample } = await run(resumed, { kind: 'activate', trade: spare })
    assert.equal(Number(riskExample.estimate.risk), amount)
    assert.equal(Number(riskExample.estimate.percent), percent)
    await run(client, { kind: 'deleteTrade', id: spare.id, expected: 'idea' })
  }
  await run(client, { kind: 'account', patch: { risk: { mode: 'percentage', value: '1.5' } } })
  const idea = await run(client, { kind: 'activate', trade: editedTrade })
  assert.equal(idea.trade.status, 'idea')
  assert.deepEqual(idea.trade.estimate.rate, quote)
  assert.equal(idea.trade.estimate.lots, new Decimal(150).div(500).div(quote.rate).times(100).floor().div(100).toFixed(2))
  assert.equal(Number(idea.trade.estimate.ratio), 2)
  console.log('Hosted drafts, restore, edits, deletes and AUD lot sizing passed. The app cross-rate matched both saved quotes for ' + cross.date + '.')

  await assert.rejects(async () => {
    const r = await client.rpc('journal_command', { command: { kind: 'advance', id: trade.id, expected: 'idea' } })
    assert.match(r.error?.message ?? '', /required condition/i)
    must(r, 'Advance before required condition')
  }, /P0001/)
  assert.match((await client.rpc('journal_command', { command: { kind: 'account', patch: { currency: 'USD', balance: '10000' } } })).error?.message ?? '', /active trades/i)
  await run(client, { kind: 'condition', id: trade.id, conditionId: strategy.conditions[0].id, met: true })
  for (const [expected, status] of [['idea', 'conditions_met'], ['conditions_met', 'order_placed'], ['order_placed', 'in_trade']]) {
    assert.equal((await run(client, { kind: 'advance', id: trade.id, expected })).trade.status, status)
  }
  const close = { kind: 'close', id: trade.id, exit: '2305', pnl: '-238', closedAt: new Date(Date.now() - 60_000).toISOString(), notes: 'Exited at stop.' }
  const beforeClose = must(await client.rpc('journal_sync_state'), 'Read revision before close')
  const receipts = await Promise.all([run(client, close), run(resumed, close)])
  for (const recorded of receipts) {
    assert.equal(recorded.trade.status, 'closed')
    assert.equal(Number(recorded.trade.multiple), -1)
    assert.equal(Number(recorded.trade.pnl), -238)
    assert.equal(Number(recorded.account.balance), 9762)
  }
  const revisions = receipts.sort((left, right) => left.revision - right.revision)
  assert.equal(revisions[0].previousRevision, beforeClose.revision)
  assert.equal(revisions[1].previousRevision, revisions[0].revision)
  const afterClose = must(await resumed.rpc('journal_sync_state'), 'Read revision from second session')
  assert.equal(afterClose.revision, revisions[1].revision)
  const history = must(await resumed.from('journal_trades').select('data').eq('status', 'closed'), 'Read history from second session')
  assert.equal(history.length, 1)
  assert.deepEqual(history[0].data, revisions[0].trade)
  const account = must(await resumed.from('journal_accounts').select('data').single(), 'Read balance from second session')
  assert.equal(Number(account.data.balance), 9762)
  assert.equal(Number((await run(client, { ...close, pnl: '-999' })).account.balance), 9762)
  assert.match((await client.rpc('journal_command', { command: { kind: 'activate', trade: spare } })).error?.message ?? '', /monthly loss limit/i)
  assert.equal((await run(client, { kind: 'draft', trade: spare })).trade.status, 'draft')
  await run(client, { kind: 'account', patch: { monthlyLimit: 2 } })
  assert.equal((await run(resumed, { kind: 'activate', trade: spare })).trade.status, 'idea')
  await run(resumed, { kind: 'condition', id: spare.id, conditionId: strategy.conditions[0].id, met: true })
  await run(client, { kind: 'account', patch: { monthlyLimit: 1 } })
  const blockedAdvance = await resumed.rpc('journal_command', { command: { kind: 'advance', id: spare.id, expected: 'idea' } })
  assert.match(blockedAdvance.error?.message ?? '', /monthly loss limit/i)
  await run(resumed, { kind: 'deleteTrade', id: spare.id, expected: 'idea' })
  await run(client, { kind: 'account', patch: { monthlyLimit: 2 } })
  await run(client, { kind: 'activate', trade: spare })
  await run(client, { kind: 'condition', id: spare.id, conditionId: strategy.conditions[0].id, met: true })
  for (const expected of ['idea', 'conditions_met', 'order_placed']) await run(client, { kind: 'advance', id: spare.id, expected })
  const corrected = await run(client, { ...close, id: spare.id, exit: '2318', pnl: '156' })
  assert.equal(Number(corrected.account.balance), 9918)
  const deleteSpare = { kind: 'deleteTrade', id: spare.id, expected: 'closed' }
  const corrections = await Promise.all([run(client, deleteSpare), run(resumed, deleteSpare)])
  assert.deepEqual(corrections.map(receipt => Number(receipt.account.balance)), [9762, 9762])
  assert.equal(corrections.filter(receipt => receipt.revision > receipt.previousRevision).length, 1)
  assert.equal(await readOne(resumed, 'journal_trades', spare.id), undefined)
  await run(client, { kind: 'account', patch: { currency: 'USD', balance: '7000' } })
  assert.equal((await readOne(client, 'journal_trades', trade.id)).currency, 'AUD')
  assert.equal(await readOne(second.client, 'journal_trades', trade.id), undefined)
  assert.match((await second.client.rpc('journal_command', { command: close })).error?.message ?? '', /unavailable/i)
  await run(client, { kind: 'deleteStrategy', id: strategy.id })
  assert.equal(await readOne(client, 'journal_strategies', strategy.id), undefined)
  assert.deepEqual((await readOne(client, 'journal_markets', market.id)).strategyIds, [])
  await run(client, { kind: 'deleteMarket', id: market.id })
  assert.equal(await readOne(client, 'journal_markets', market.id), undefined)
  assert.equal((await readOne(client, 'journal_trades', trade.id)).strategyName, strategy.name)
  console.log('Hosted saved percentage and fixed risk, changed monthly limits across sessions, ordered stage locks, concurrent close, currency switch and account isolation passed.')

  const bucket = client.storage.from('trade-screenshots')
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aYJYAAAAASUVORK5CYII=', 'base64')
  const upload = async () => {
    const path = first.id + '/' + trade.id + '/' + randomUUID()
    objects.push(path)
    must(await bucket.upload(path, png, { contentType: 'image/png' }), 'Upload screenshot')
    const receipt = await run(client, { kind: 'screenshot', id: trade.id, path })
    assert.equal(receipt.trade.screenshot, path)
    return { path, previous: receipt.previousScreenshot }
  }
  const original = await upload()
  must(await bucket.createSignedUrl(original.path, 60), 'Read own screenshot')
  assert.ok((await second.client.storage.from('trade-screenshots').createSignedUrl(original.path, 60)).error)
  const replacement = await upload()
  assert.equal(replacement.previous, original.path)
  must(await bucket.remove([original.path]), 'Remove the replaced object')
  const removed = await run(client, { kind: 'screenshot', id: trade.id, path: null })
  assert.equal(removed.trade.screenshot, null)
  assert.equal(removed.previousScreenshot, replacement.path)
  must(await bucket.remove([replacement.path]), 'Remove the detached screenshot')
  assert.deepEqual(must(await bucket.list(first.id + '/' + trade.id), 'Verify detached screenshots are gone'), [])
  const finalPhoto = await upload()
  const deleteOldCurrency = { kind: 'deleteTrade', id: trade.id, expected: 'closed' }
  assert.match((await second.client.rpc('journal_command', { command: deleteOldCurrency })).error?.message ?? '', /unavailable/i)
  const removedTrade = await run(client, deleteOldCurrency)
  assert.equal(removedTrade.trade, null)
  assert.equal(removedTrade.previousScreenshot, finalPhoto.path)
  assert.equal(Number(removedTrade.account.balance), 7000)
  must(await bucket.remove([removedTrade.previousScreenshot]), 'Remove the deleted trade screenshot')
  assert.deepEqual(must(await bucket.list(first.id + '/' + trade.id), 'Verify deleted trade screenshot is gone'), [])
  assert.equal(await readOne(resumed, 'journal_trades', trade.id), undefined)
  console.log('Hosted history deletion corrected a current-currency settlement once across two sessions, preserved the replacement balance after a currency switch, and removed the attached file.')
  const deleted = must(await client.functions.invoke('apple-account', { body: { action: 'delete' } }), 'Delete account through deployed function')
  assert.equal(deleted.deleted, true)
  assert.equal(deleted.appleRevoked, false)
  const remaining = await admin.auth.admin.getUserById(first.id)
  assert.equal(remaining.error?.code, 'user_not_found')
  assert.equal(await readOne(admin, 'journal_trades', trade.id), undefined)
  const screenshots = must(await admin.storage.from('trade-screenshots').list(first.id + '/' + trade.id), 'Verify screenshot removal')
  assert.deepEqual(screenshots, [])
  console.log('Hosted screenshot privacy, replacement, removal and account deletion passed with a disposable account without an Apple grant.')
} finally {
  const cleanupFailures = []
  if (objects.length) {
    const removed = await admin.storage.from('trade-screenshots').remove(objects)
    if (removed.error && removed.error.statusCode !== '404') cleanupFailures.push('screenshot')
  }
  for (const user of users) {
    const removed = await admin.auth.admin.deleteUser(user)
    if (removed.error && removed.error.code !== 'user_not_found') cleanupFailures.push('test account')
  }
  if (cleanupFailures.length) throw new Error('Hosted test cleanup failed for: ' + cleanupFailures.join(', '))
}

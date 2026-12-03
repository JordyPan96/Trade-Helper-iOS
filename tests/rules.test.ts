import { test } from 'node:test'
import assert from 'node:assert/strict'
import { applyPreview, emptyPreview } from '../src/domain/preview'
import { capacity, dateFilter, exportCsv, metrics, sizing, validateTrade } from '../src/domain/rules'
import { performanceReport } from '../src/domain/performance'
import { catalog, searchMatches } from '../src/domain/catalog'
import type { Journal, Strategy, TradeInput } from '../src/domain/types'

const now = new Date('2026-03-31T10:00:00+11:00')
const strategy: Strategy = { id: 'strategy', name: 'Pin Bar', icon: 'candles', risk: null, conditions: [
  { id: 'check', title: 'Retest', type: 'boolean', options: [], required: true },
] }
const form: TradeInput = { id: 'trade', marketId: 'market', strategyId: 'strategy', side: 'buy', entry: '2310', stop: '2305', target: '2320', answers: { check: false } }

function journal(): Journal {
  return {
    ...emptyPreview(),
    account: { ...emptyPreview().account, timezone: 'Australia/Sydney', balance: '10000' },
    strategies: [strategy], markets: [{ ...catalog[0], id: 'market', strategyIds: ['strategy'] }],
  }
}

test('market lookup accepts a symbol without its slash', () => {
  assert.equal(searchMatches('xauusd', 'XAU/USD Gold'), true)
  assert.equal(searchMatches(' Hong Kong ', 'HKD Hong Kong Dollar'), true)
  assert.equal(searchMatches('HKG', 'HKD Hong Kong Dollar'), false)
})

test('gold, yen and EUR apply different units and quote conversion', () => {
  const j = journal()
  assert.deepEqual(sizing(j, form, { rate: '1.53', date: '2026-03-30' }, now), {
    risk: '150.00', percent: '1.50', lots: '0.19', ratio: '2', belowMinimum: false,
    rate: { rate: '1.53', date: '2026-03-30' },
  })
  assert.equal(sizing(j, form, null, now).lots, null)
  j.account.currency = 'USD'
  assert.equal(sizing(j, form, null, now).lots, '0.30')
  j.markets[0] = { ...catalog.find(x => x.symbol === 'GBP/JPY')!, id: 'market', strategyIds: ['strategy'] }
  const yen = { ...form, entry: '190', stop: '189.50', target: '' }
  assert.equal(sizing(j, yen, { rate: '0.006', date: '2026-03-30' }, now).lots, '0.50')
  j.account.currency = 'AUD'
  assert.equal(sizing(j, yen, { rate: '0.0102', date: '2026-03-29' }, now).lots, '0.29')
  j.account.currency = 'USD'
  j.markets[0] = { ...catalog.find(x => x.symbol === 'EUR/USD')!, id: 'market', strategyIds: ['strategy'] }
  const euro = { ...form, entry: '1.09', stop: '1.085', target: '' }
  assert.equal(sizing(j, euro, null, now).lots, '0.30')
  // Published Myfxbook EUR/USD example: $10,000, 0.5% risk and a 25-pip stop.
  j.account.risk = { mode: 'percentage', value: '0.5' }
  const publishedExample = sizing(j, { ...euro, stop: '1.0875' }, null, now)
  assert.equal(publishedExample.risk, '50.00')
  assert.equal(publishedExample.lots, '0.20')
  j.account.risk = { mode: 'percentage', value: '1.5' }
  j.markets[0].step = '0.1'
  assert.equal(sizing(j, { ...euro, stop: '1.084' }, null, now).lots, '0.2')
})

test('a fixed risk amount is converted before account cap and lot rounding', () => {
  const j = journal()
  j.account.risk = { mode: 'fixed', value: '100', currency: 'USD' }
  const rate = { rate: '1.53', date: '2026-03-30' }
  assert.equal(sizing(j, form, rate, now).risk, null)
  const estimated = sizing(j, form, rate, now, rate)
  assert.equal(estimated.risk, '153.00')
  assert.equal(estimated.lots, '0.20')
  assert.equal(estimated.rate?.date, '2026-03-30')
})

test('condition false is a real answer and optional take profit may be empty', () => {
  assert.equal(validateTrade({ ...form, target: '' }, strategy, true), null)
  assert.equal(validateTrade({ ...form, answers: {} }, strategy, true), 'Complete Retest.')
  assert.match(validateTrade({ ...form, stop: '2400' }, strategy, true)!, /loss side/)
})

test('structured conditions validate text, numbers, single choices, and multiple choices', () => {
  const extra: Strategy = { ...strategy, conditions: [
    { id: 'note', title: 'Note', type: 'text', required: true, options: [] },
    { id: 'level', title: 'Level', type: 'number', required: true, options: [] },
    { id: 'direction', title: 'Direction', type: 'single', required: true, options: ['up', 'down'] },
    { id: 'signals', title: 'Signals', type: 'multi', required: true, options: ['support', 'volume'] },
    ...strategy.conditions,
  ] }
  const answers = { note: 'Price stayed above support', level: '2309.5', direction: 'up', signals: ['support','volume'], check: false }
  assert.equal(validateTrade({ ...form, answers }, extra, true), null)
  assert.equal(validateTrade({ ...form, answers: { ...answers, level: '1e3' } }, extra, true), 'Check Level.')
  assert.equal(validateTrade({ ...form, answers: { ...answers, signals: ['not configured'] } }, extra, true), 'Check Signals.')
})

test('one record moves from draft to closed and a repeated close settles once', () => {
  let j = applyPreview(journal(), { kind: 'draft', trade: form }, now)
  assert.equal(j.trades[0].status, 'draft')
  j = applyPreview(j, { kind: 'activate', trade: form }, now)
  assert.equal(j.trades.length, 1)
  assert.throws(() => applyPreview(j, { kind: 'advance', id: 'trade', expected: 'idea' }, now), /required/)
  j = applyPreview(j, { kind: 'condition', id: 'trade', conditionId: 'check', met: true }, now)
  for (const stage of ['idea', 'conditions_met', 'order_placed'] as const) {
    j = applyPreview(j, { kind: 'advance', id: 'trade', expected: stage }, now)
  }
  assert.throws(() => applyPreview(j, { kind: 'account', patch: { currency: 'USD', balance: '5000' } }, now), /active trades/)
  const command = { kind: 'close', id: 'trade', exit: '2318', pnl: '156', closedAt: now.toISOString(), notes: 'Said "close", then\nwaited.' } as const
  j = applyPreview(applyPreview(j, command, now), command, now)
  assert.equal(j.trades.length, 1)
  assert.equal(j.trades[0].status, 'closed')
  assert.equal(j.account.balance, '10156.00')
  assert.equal(j.trades[0].multiple, '1.60')
  const closed = dateFilter(j.trades, j.account.timezone, '2026-03-31', '2026-03-31')
  assert.equal(metrics(closed).net, '156.00')
  assert.match(exportCsv(closed), /156.00,AUD,1.60,"Said ""close"", then\nwaited\."/)
  j = applyPreview(j, { kind: 'account', patch: { currency: 'USD', balance: '7000' } }, now)
  assert.equal(j.trades[0].currency, 'AUD')
})

test('performance filters consistently select calendar dates, strategy, market and original currency', () => {
  const source = applyPreview(journal(), { kind: 'activate', trade: form }, now).trades[0]
  const closed = [
    { id: 'before', closedAt: '2026-02-27T12:59:00Z', pnl: '200' },
    { id: 'first', closedAt: '2026-02-27T13:00:00Z', pnl: '150' },
    { id: 'second', closedAt: '2026-03-05T07:00:00Z', pnl: '-60' },
    { id: 'euro', closedAt: '2026-03-07T07:00:00Z', pnl: '-90', symbol: 'EUR/USD' },
    { id: 'usd', closedAt: '2026-03-08T07:00:00Z', pnl: '-50', currency: 'USD' },
    { id: 'other', closedAt: '2026-03-15T07:00:00Z', pnl: '30', strategyName: 'Range Breakout' },
    { id: 'last', closedAt: '2026-03-31T12:59:00Z', pnl: '-30' },
    { id: 'after', closedAt: '2026-03-31T13:00:00Z', pnl: '997' },
  ].map(item => ({ ...source, strategyName: 'Pin Bar Reversal', status: 'closed' as const, ...item })).reverse()
  const filters = { period: '1m' as const, symbol: '', strategy: '', currency: '' }
  const run = (next = filters) => performanceReport(closed, 'Australia/Sydney', next, 'AUD', '2026-03-31')
  const allAud = run()
  assert.deepEqual([allAud.net, allAud.count, allAud.winRate, allAud.ratio, allAud.drawdown],
    ['0.00', 5, '40.0', '1.50', '150.00'])
  const filtered = run({ ...filters, symbol: 'XAU/USD', strategy: 'Pin Bar Reversal' })
  assert.deepEqual(filtered, {
    currency: 'AUD', from: '2026-02-28', to: '2026-03-31', net: '60.00', count: 3,
    winRate: '33.3', ratio: '3.33', drawdown: '90.00',
    timeline: [{ elapsed: 1 / 32, net: 150 }, { elapsed: 6 / 32, net: 90 }, { elapsed: 1, net: 60 }],
  })
  const usd = run({ ...filters, currency: 'USD' })
  assert.deepEqual([usd.net, usd.count, usd.winRate, usd.ratio, usd.drawdown], ['-50.00', 1, '0.0', null, '50.00'])
})

test('month rollover, simultaneous limits and adjustment cap', () => {
  const j = journal()
  j.account.monthlyLimit = 1
  j.account.lossFactor = '75'
  j.account.risk = { mode: 'percentage', value: '2' }
  let state = applyPreview(j, { kind: 'activate', trade: form }, now)
  state = applyPreview(state, { kind: 'condition', id: 'trade', conditionId: 'check', met: true }, now)
  for (const stage of ['idea','conditions_met','order_placed'] as const) {
    state = applyPreview(state, { kind: 'advance', id: 'trade', expected: stage }, now)
  }
  state = applyPreview(state, { kind: 'close', id: 'trade', exit: '2305', pnl: '-100', closedAt: now.toISOString(), notes: '' }, now)
  state.trades.push(...Array.from({ length: 50 }, (_, index) => ({ ...state.trades[0], id: String(index), status: 'idea' as const, closedAt: null })))
  assert.deepEqual(capacity(state, now), { active: 50, drafts: 0, losses: 1, monthlyReached: true })
  assert.equal(sizing(state, form, null, now).percent, '1.50')
  assert.equal(capacity(state, new Date('2026-04-01T00:00:01+11:00')).monthlyReached, false)
  assert.equal(sizing(state, form, null, new Date('2026-04-01T00:00:01+11:00')).percent, '2.00')
  state.account.lossFactor = '400'
  assert.equal(sizing(state, form, null, now).percent, '5.00')
})

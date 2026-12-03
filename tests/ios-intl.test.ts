import assert from 'node:assert/strict'
import { test } from 'node:test'

test('the currency and market catalogs load without Intl.DisplayNames', async ({ mock }) => {
  mock.method(Intl, 'DisplayNames', () => {
    throw new TypeError('Intl.DisplayNames is unavailable')
  })
  const { catalog, currencies, favoriteCurrencies, searchMatches } = await import('../src/domain/catalog')
  assert.deepEqual(currencies.slice(0, favoriteCurrencies.length).map(currency => currency.code), favoriteCurrencies)
  assert.deepEqual(currencies.find(currency => searchMatches('Hong Kong Dollar', currency.name)),
    { code: 'HKD', name: 'Hong Kong Dollar' })
  assert.equal(currencies.find(currency => currency.code === 'MYR')?.name, 'Malaysian Ringgit')
  assert.equal(catalog.find(market => market.symbol === 'GBP/AUD')?.name, 'British Pound / Australian Dollar')
})

test('calendar boundaries work without using the platform date-parts implementation', async ({ mock }) => {
  mock.method(Intl.DateTimeFormat.prototype, 'formatToParts', () => {
    throw new TypeError('Date parts are unavailable')
  })
  const { localDay } = await import('../src/domain/rules')
  const midnight = '2026-03-31T13:00:00.000Z'
  assert.equal(localDay('2026-03-31T12:59:59.999Z', 'Australia/Sydney'), '2026-03-31')
  assert.equal(localDay(midnight, 'Australia/Sydney'), '2026-04-01')
  assert.equal(localDay(midnight, 'America/New_York'), '2026-03-31')
  assert.equal(localDay('2026-11-01T04:00:00.000Z', 'America/New_York'), '2026-11-01')
})

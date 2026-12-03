import { test } from 'node:test'
import assert from 'node:assert/strict'
import { refreshUsdRates, usdRatesUrl, type UsdRate } from '../supabase/functions/refresh-fx/rates'

test('daily refresh asks for one week of USD rates across UTC month boundaries', () => {
  const actual = usdRatesUrl(new Date('2026-04-01T01:00:00+11:00'))
  assert.equal(actual.href, 'https://api.frankfurter.dev/v2/rates?base=USD&from=2026-03-24')
})

test('a failed refresh leaves the existing cache intact and a partial refresh only writes valid rows', async () => {
  const earlier = { code: 'AUD', date: '2026-03-29', rate: 1.53 }
  const cache: UsdRate[] = [earlier]
  const persist = async (rows: UsdRate[]) => { cache.push(...rows) }
  await assert.rejects(refreshUsdRates(async () => new Response(null, { status: 502 }), persist), /502/)
  assert.deepEqual(cache, [earlier])
  const payload = [
    { base: 'USD', quote: 'JPY', date: '2026-03-30', rate: 150 },
    { base: 'USD', quote: 'SGD', date: '2026-02-31', rate: 1.2 },
    { base: 'USD', quote: 'CAD', date: '2026-03-30', rate: 0 },
  ]
  assert.equal(await refreshUsdRates(async () => Response.json(payload), persist), 1)
  assert.deepEqual(cache, [earlier, { code: 'JPY', date: '2026-03-30', rate: 150 }])
})

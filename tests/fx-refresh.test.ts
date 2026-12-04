import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ecbRatesUrl, refreshEcbRates, type EcbRate } from '../supabase/functions/refresh-fx/rates'

test('daily refresh asks Frankfurter for one week of ECB rates across UTC month boundaries', () => {
  const actual = ecbRatesUrl(new Date('2026-04-01T01:00:00+11:00'))
  assert.equal(actual.href, 'https://api.frankfurter.dev/v2/providers/ecb/rates?from=2026-03-24')
})

test('FX refresh only saves rates confirmed by the ECB and leaves its cache intact on failure', async () => {
  const earlier = { code: 'AUD', date: '2026-03-29', rate: 1.53 }
  const cache: EcbRate[] = [earlier]
  const persist = async (rows: EcbRate[]) => { cache.push(...rows) }
  const ecb = async () => new Response('<Cube time="2026-03-30"><Cube currency="JPY" rate="150"/><Cube currency="USD" rate="1.1"/></Cube>')
  const failure = async () => new Response(null, { status: 502 })
  await assert.rejects(refreshEcbRates(failure, ecb, persist), /Frankfurter returned 502/)
  await assert.rejects(refreshEcbRates(async () => Response.json([]), failure, persist), /ECB returned 502/)
  assert.deepEqual(cache, [earlier])
  const payload = [
    { base: 'EUR', quote: 'JPY', date: '2026-03-30', rate: 150 },
    { base: 'EUR', quote: 'USD', date: '2026-03-30', rate: 1.15 },
    { base: 'EUR', quote: 'XOF', date: '2026-03-30', rate: 658 },
    { base: 'USD', quote: 'USD', date: '2026-03-30', rate: 1.1 },
    { base: 'EUR', quote: 'JPY', date: '2026-03-29', rate: 150 },
  ]
  await assert.rejects(refreshEcbRates(async () => Response.json(payload.slice(1)), ecb, persist), /No reference rates matched/)
  assert.deepEqual(cache, [earlier])
  assert.equal(await refreshEcbRates(async () => Response.json(payload), ecb, persist), 2)
  assert.deepEqual(cache, [earlier, { code: 'JPY', date: '2026-03-30', rate: 150 }, { code: 'EUR', date: '2026-03-30', rate: 1 }])
})

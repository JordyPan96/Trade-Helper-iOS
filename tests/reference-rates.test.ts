import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createReferenceRates } from '../src/data/referenceRates'

test('simultaneous FX reads share one request and a failed refresh keeps the newest known quote', async () => {
  const saved = { rate: '1.53', date: '2026-03-30' }
  const latest = { rate: '1.25', date: '2026-03-31' }
  let reads = 0
  const rates = createReferenceRates(async () => {
    switch (++reads) {
      case 1: return saved
      case 2: throw new Error('Offline')
      case 3: return { rate: '1.49', date: '2026-03-29' }
      case 4: return null
      default: return latest
    }
  })
  const first = rates.refresh('USD', 'AUD')
  assert.equal(rates.refresh('USD', 'AUD'), first)
  assert.deepEqual(await first, { rate: saved, failed: false })
  assert.equal(reads, 1)
  assert.deepEqual(await rates.refresh('USD', 'AUD'), { rate: saved, failed: true })
  assert.deepEqual(await rates.refresh('USD', 'AUD'), { rate: saved, failed: false })
  assert.deepEqual(await rates.refresh('USD', 'AUD'), { rate: saved, failed: true })
  assert.deepEqual(await rates.refresh('USD', 'AUD'), { rate: latest, failed: false })
  assert.deepEqual(rates.get('USD', 'AUD'), latest)
  assert.equal(rates.get('JPY', 'AUD'), null)
  assert.equal(rates.get('AUD', 'USD'), null)
})

test('a first request without a quote cannot use a different pair as a fallback', async () => {
  const rates = createReferenceRates(async (from) => {
    if (from === 'USD') return { rate: '1.53', date: '2026-03-30' }
    throw new Error('Offline')
  })
  await rates.refresh('USD', 'AUD')
  assert.deepEqual(await rates.refresh('JPY', 'AUD'), { rate: null, failed: true })
})

export type UsdRate = { code: string; date: string; rate: number }

export function usdRatesUrl(now = new Date()) {
  const earliest = new Date(now)
  earliest.setUTCDate(earliest.getUTCDate() - 7)
  const url = new URL('https://api.frankfurter.dev/v2/rates')
  url.searchParams.set('base', 'USD')
  url.searchParams.set('from', earliest.toISOString().slice(0, 10))
  return url
}

export async function refreshUsdRates(
  read: () => Promise<Response>,
  persist: (rows: UsdRate[]) => Promise<void>,
) {
  const response = await read()
  if (!response.ok) throw new Error('Frankfurter returned ' + response.status)
  const input: unknown = await response.json()
  if (!Array.isArray(input)) throw new Error('Unexpected reference rate response.')
  const byDate = new Map<string, UsdRate>()
  for (const row of input) {
    if (!row || row.base !== 'USD' || typeof row.quote !== 'string' || !/^[A-Z]{3}$/.test(row.quote) ||
      typeof row.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(row.date) ||
      !Number.isFinite(Date.parse(row.date)) || !new Date(row.date).toISOString().startsWith(row.date) ||
      typeof row.rate !== 'number' || !Number.isFinite(row.rate) || row.rate <= 0) continue
    byDate.set(row.quote + ':' + row.date, { code: row.quote, date: row.date, rate: row.rate })
  }
  const rates = [...byDate.values()]
  if (!rates.length) throw new Error('No valid reference rates returned.')
  await persist(rates)
  return rates.length
}

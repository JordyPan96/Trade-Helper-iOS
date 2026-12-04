export type EcbRate = { code: string; date: string; rate: number }

export const ecbOfficialRatesUrl = 'https://www.ecb.europa.eu/stats/eurofxref/eurofxref-hist-90d.xml'

export function ecbRatesUrl(now = new Date()) {
  const earliest = new Date(now)
  earliest.setUTCDate(earliest.getUTCDate() - 7)
  const url = new URL('https://api.frankfurter.dev/v2/providers/ecb/rates')
  url.searchParams.set('from', earliest.toISOString().slice(0, 10))
  return url
}

function officialRates(xml: string) {
  const byDate = new Map<string, Map<string, number>>()
  for (const [, date, quotes] of xml.matchAll(/<Cube time="(\d{4}-\d{2}-\d{2})">([\s\S]*?)<\/Cube>/g)) {
    const rates = new Map<string, number>()
    for (const [, code, rate] of quotes.matchAll(/<Cube currency="([A-Z]{3})" rate="([\d.]+)"\s*\/>/g)) {
      if (Number(rate) > 0) rates.set(code, Number(rate))
    }
    if (rates.size) byDate.set(date, rates)
  }
  return byDate
}

export async function refreshEcbRates(
  readProvider: () => Promise<Response>,
  readOfficial: () => Promise<Response>,
  persist: (rows: EcbRate[]) => Promise<void>,
) {
  const [provider, official] = await Promise.all([readProvider(), readOfficial()])
  if (!provider.ok) throw new Error('Frankfurter returned ' + provider.status)
  if (!official.ok) throw new Error('ECB returned ' + official.status)
  const input: unknown = await provider.json()
  if (!Array.isArray(input)) throw new Error('Unexpected reference rate response.')
  const reference = officialRates(await official.text())
  const byDate = new Map<string, EcbRate>()
  for (const row of input) {
    const rate = row && reference.get(row.date)?.get(row.quote)
    if (!rate || row.base !== 'EUR' || row.rate !== rate) continue
    byDate.set(row.quote + ':' + row.date, { code: row.quote, date: row.date, rate: row.rate })
    byDate.set('EUR:' + row.date, { code: 'EUR', date: row.date, rate: 1 })
  }
  const rates = [...byDate.values()]
  if (!rates.length) throw new Error('No reference rates matched the official ECB feed.')
  await persist(rates)
  return rates.length
}

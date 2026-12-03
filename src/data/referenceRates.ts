import type { Rate } from '../domain/types'

type Lookup = { rate: Rate | null; failed: boolean }

export function createReferenceRates(fetchRate: (from: string, to: string) => Promise<Rate | null>) {
  const rates = new Map<string, Rate>()
  const requests = new Map<string, Promise<Lookup>>()
  const keyFor = (from: string, to: string) => from + ':' + to

  return {
    get(from: string, to: string) {
      return rates.get(keyFor(from, to)) ?? null
    },
    refresh(from: string, to: string) {
      const key = keyFor(from, to)
      const pending = requests.get(key)
      if (pending) return pending

      const request = Promise.resolve().then(() => fetchRate(from, to)).then(fresh => {
        const previous = rates.get(key)
        if (fresh && (!previous || fresh.date >= previous.date)) rates.set(key, fresh)
        return { rate: rates.get(key) ?? null, failed: !fresh && !!previous }
      }, () => ({ rate: rates.get(key) ?? null, failed: true })).finally(() => requests.delete(key))
      requests.set(key, request)
      return request
    },
  }
}

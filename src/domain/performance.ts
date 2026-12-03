import { dateFilter, localDay, metrics } from './rules'
import type { Trade } from './types'

export const performancePeriods = [
  { value: '1m', label: '1M' }, { value: '3m', label: '3M' }, { value: '1y', label: '1Y' }, { value: 'all', label: 'All' },
] as const

export type PerformanceFilters = {
  period: (typeof performancePeriods)[number]['value']
  symbol: string
  strategy: string
  currency: string
}

export type PerformancePoint = { elapsed: number; net: number }

const dayMs = 86_400_000

function periodStart(today: string, period: PerformanceFilters['period']) {
  if (period === 'all') return ''
  const [year, month, day] = today.split('-').map(Number)
  const months = period === '1y' ? 12 : period === '3m' ? 3 : 1
  const lastDay = new Date(Date.UTC(year, month - months, 0)).getUTCDate()
  return new Date(Date.UTC(year, month - months - 1, Math.min(day, lastDay))).toISOString().slice(0, 10)
}

export function performanceReport(trades: Trade[], zone: string, filters: PerformanceFilters, accountCurrency: string, to = localDay(new Date(), zone)) {
  const currency = filters.currency || accountCurrency
  const period = periodStart(to, filters.period)
  const matching = trades.filter(trade => trade.currency === currency &&
    (!filters.symbol || trade.symbol === filters.symbol) && (!filters.strategy || trade.strategyName === filters.strategy))
  const { curve, ...totals } = metrics(dateFilter(matching, zone, period, to))
  const from = period || (curve.length ? localDay(curve[0].closedAt, zone) : to)
  const start = Date.parse(from)
  const duration = Date.parse(to) + dayMs - start
  const timeline = curve.map(({ closedAt, net }) => ({
    elapsed: (Date.parse(localDay(closedAt, zone)) + dayMs - start) / duration,
    net,
  }))
  return { ...totals, currency, from, to, timeline }
}

import Decimal from 'decimal.js'
import { stages, type Account, type Journal, type Rate, type Strategy, type Trade, type TradeInput } from './types'

const D = Decimal.clone({ precision: 30, rounding: Decimal.ROUND_HALF_UP })
const numberPattern = /^-?(?:\d+(?:\.\d*)?|\.\d+)$/

export const strategyConditionRequired = 'Add at least one condition to save this strategy.'

export function decimal(value: string | null | undefined) {
  const cleaned = value?.trim()
  return cleaned && /^[\d.\-]{1,36}$/.test(cleaned) && numberPattern.test(cleaned) ? new D(cleaned) : null
}

const dayFormatters = new Map<string, Intl.DateTimeFormat>()
export function localDay(instant: Date | string, timeZone: string) {
  let format = dayFormatters.get(timeZone)
  if (!format) {
    format = new Intl.DateTimeFormat('en-US', { timeZone, calendar: 'gregory', year: 'numeric', month: '2-digit', day: '2-digit' })
    dayFormatters.set(timeZone, format)
  }
  // The explicit en-US locale puts the numeric fields in month/day/year order.
  const [month, day, year] = format.format(new Date(instant)).split(/\D+/)
  return `${year.padStart(4, '0')}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`
}

export function dateFilter(trades: Trade[], zone: string, from = '', to = '') {
  return trades.filter(trade => {
    if (trade.status !== 'closed' || !trade.closedAt) return false
    if (!from && !to) return true
    const day = localDay(trade.closedAt, zone)
    return (!from || day >= from) && (!to || day <= to)
  })
}

export function monthly(trades: Trade[], zone: string, now = new Date()) {
  const month = localDay(now, zone).slice(0, 7)
  const closed = dateFilter(trades, zone, month + '-01', localDay(now, zone))
    .sort((left, right) => Date.parse(right.closedAt!) - Date.parse(left.closedAt!) || right.id.localeCompare(left.id))
  const losses = closed.filter(trade => decimal(trade.pnl)?.lt(0))
  return { last: closed[0], losses: losses.length }
}

export function capacity(journal: Journal, now = new Date()) {
  const active = journal.trades.filter(trade => stages.some(stage => stage === trade.status)).length
  const drafts = journal.trades.filter(trade => trade.status === 'draft').length
  const { losses } = monthly(journal.trades, journal.account.timezone, now)
  return { active, drafts, losses, monthlyReached: losses >= journal.account.monthlyLimit }
}

export function validateTrade(trade: TradeInput, strategy: Strategy | undefined, permitted: boolean) {
  if (!trade.marketId || !strategy || !permitted) return 'Select a market and one of its assigned strategies.'
  const entry = decimal(trade.entry)
  const stop = decimal(trade.stop)
  const target = decimal(trade.target)
  if (!entry?.gt(0) || !stop?.gt(0)) return 'Enter an entry price and a stop loss.'
  if (trade.side === 'buy' ? stop.gte(entry) : stop.lte(entry)) return 'Stop loss must be on the loss side of entry.'
  if (trade.target.trim() && (!target?.gt(0) || (trade.side === 'buy' ? target.lte(entry) : target.gte(entry)))) {
    return 'Take profit must be on the profit side of entry.'
  }
  for (const condition of strategy.conditions) {
    const answer = trade.answers[condition.id]
    if (answer === undefined || answer === '' || (Array.isArray(answer) && !answer.length)) {
      if (condition.required) return 'Complete ' + condition.title + '.'
      continue
    }
    const valid = {
      text: () => typeof answer === 'string' && !!answer.trim() && answer.length <= 2000,
      number: () => typeof answer === 'string' && decimal(answer) !== null,
      single: () => typeof answer === 'string' && condition.options.includes(answer),
      multi: () => Array.isArray(answer) && answer.every(option => condition.options.includes(option)),
      boolean: () => typeof answer === 'boolean',
    }
    if (!valid[condition.type]()) return 'Check ' + condition.title + '.'
  }
  return null
}

export function sizing(journal: Journal, trade: TradeInput, rate: Rate | null, now = new Date(), fixedRate: Rate | null = null) {
  const account = journal.account
  const strategy = journal.strategies.find(item => item.id === trade.strategyId)
  const market = journal.markets.find(item => item.id === trade.marketId)
  const base = strategy?.risk ?? account.risk
  const balance = decimal(account.balance)
  const value = decimal(base.value)
  const result = { risk: null as string | null, percent: null as string | null, lots: null as string | null,
    ratio: null as string | null, belowMinimum: false, rate }
  const entry = decimal(trade.entry)
  const stop = decimal(trade.stop)
  const target = decimal(trade.target)
  const distance = entry && stop ? entry.minus(stop).abs() : null
  const direction = trade.side === 'buy' ? 1 : -1
  if (distance?.gt(0) && target && entry && target.minus(entry).times(direction).gt(0)) {
    result.ratio = target.minus(entry).abs().div(distance).toDecimalPlaces(2).toString()
  }
  const fixedCurrency = base.currency ?? account.currency
  const fixedConversion = base.mode === 'fixed' && fixedCurrency !== account.currency ? decimal(fixedRate?.rate) : new D(1)
  if (!balance || !value?.gt(0) || !fixedConversion?.gt(0)) return result
  const usableBalance = D.max(balance, 0)
  const last = decimal(monthly(journal.trades, account.timezone, now).last?.pnl)
  const factor = decimal(last?.lt(0) ? account.lossFactor : last?.gt(0) ? account.winFactor : '100') ?? new D(100)
  const risk = D.min((base.mode === 'percentage' ? usableBalance.times(value).div(100) : value.times(fixedConversion)).times(factor).div(100), usableBalance.times(0.05))
    .toDecimalPlaces(2, D.ROUND_DOWN)
  if (base.mode === 'fixed' && fixedCurrency !== account.currency) Object.assign(result, { riskRate: fixedRate })
  result.risk = risk.toFixed(2)
  result.percent = balance.gt(0) ? risk.div(balance).times(100).toFixed(2) : '0.00'
  const units = decimal(market?.units)
  const step = decimal(market?.step ?? account.lotStep)
  const fx = market?.quote === account.currency ? new D(1) : decimal(rate?.rate)
  const stopCorrect = entry && stop && entry.minus(stop).times(direction).gt(0)
  if (!stopCorrect || !distance?.gt(0) || !units?.gt(0) || !fx?.gt(0) || !step?.gt(0)) return result
  const lots = risk.div(distance.times(units).times(fx)).div(step).floor().times(step)
  const minimum = decimal(market?.minimum) ?? step
  result.belowMinimum = lots.lt(minimum)
  if (!result.belowMinimum) result.lots = lots.toFixed(step.decimalPlaces())
  return result
}

export function metrics(trades: Trade[]) {
  let net = new D(0)
  let peak = new D(0)
  let drawdown = new D(0)
  let wins = 0
  let losses = 0
  let totalWin = new D(0)
  let totalLoss = new D(0)
  const curve: { closedAt: string; net: number }[] = []
  for (const trade of [...trades].sort((a, b) => Date.parse(a.closedAt!) - Date.parse(b.closedAt!) || a.id.localeCompare(b.id))) {
    const pnl = decimal(trade.pnl)
    if (!pnl) continue
    if (pnl.gt(0)) { wins += 1; totalWin = totalWin.add(pnl) }
    if (pnl.lt(0)) { losses += 1; totalLoss = totalLoss.add(pnl.abs()) }
    net = net.add(pnl)
    peak = D.max(peak, net)
    drawdown = D.max(drawdown, peak.minus(net))
    curve.push({ closedAt: trade.closedAt!, net: net.toNumber() })
  }
  return {
    net: net.toFixed(2), curve, count: trades.length, drawdown: drawdown.toFixed(2),
    winRate: trades.length ? new D(wins).div(trades.length).times(100).toFixed(1) : null,
    ratio: wins && losses ? totalWin.div(wins).div(totalLoss.div(losses)).toFixed(2) : null,
  }
}

const header = ['Closed At', 'Instrument', 'Strategy', 'Side', 'Entry', 'Stop Loss', 'Take Profit', 'Exit', 'Lot Size', 'Net P&L', 'P&L Currency', 'R Multiple', 'Trade Notes']
function field(value: string | null | undefined, userText = false) {
  const raw = value ?? ''
  const safe = userText && /^[\s]*[=+\-@\t\r\n]/.test(raw) ? "'" + raw : raw
  return /[",\r\n]/.test(safe) ? '"' + safe.replaceAll('"', '""') + '"' : safe
}

export function exportCsv(trades: Trade[]) {
  const lines = [...trades].sort((a, b) => Date.parse(b.closedAt!) - Date.parse(a.closedAt!) || b.id.localeCompare(a.id))
    .map(trade => [
      field(trade.closedAt), field(trade.symbol, true), field(trade.strategyName, true),
      trade.side === 'buy' ? 'Buy' : 'Sell', field(trade.filled ?? trade.entry), field(trade.stop), field(trade.target),
      field(trade.exit), field(trade.estimate?.lots), field(trade.pnl), field(trade.currency), field(trade.multiple),
      field(trade.notes, true),
    ].join(','))
  return '\uFEFF' + [header.join(','), ...lines].join('\r\n') + '\r\n'
}

export const readyConditions = (trade: Trade) =>
  trade.conditions.every(condition => !condition.required || trade.met[condition.id] === true)

export function money(value: string | null | undefined, currency: string) {
  return value === null || value === undefined ? 'NA' : new Intl.NumberFormat('en', { style: 'currency', currency, currencyDisplay: 'symbol' }).format(Number(value))
}

export function validRisk(risk: Account['risk'], account: Account, rate?: Rate | null) {
  const value = decimal(risk.value)
  const conversion = !risk.currency || risk.currency === account.currency ? new D(1) : decimal(rate?.rate)
  return !!value?.gt(0) && (risk.mode === 'percentage'
    ? value.lte(5)
    : value.decimalPlaces() <= 2 && !!conversion?.gt(0) && !!decimal(account.balance)?.times(0.05).gte(value.times(conversion)))
}

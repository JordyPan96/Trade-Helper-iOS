import { capacity, dateFilter, decimal, readyConditions, sizing, strategyConditionRequired, validateTrade, validRisk } from './rules'
import { initialAccount, stages, type Command, type Journal, type Rate, type Trade } from './types'

export const previewRates: Record<string, Rate> = {
  'USD:AUD': { rate: '1.53', date: '2026-12-02' },
  'JPY:AUD': { rate: '0.009', date: '2026-12-02' },
  'JPY:USD': { rate: '0.0059', date: '2026-12-02' },
  'USD:HKD': { rate: '7.8', date: '2026-12-02' },
}

export const emptyPreview = (): Journal => ({
  account: { ...initialAccount(Intl.DateTimeFormat().resolvedOptions().timeZone), name: 'Preview User' },
  strategies: [], markets: [], trades: [],
})

type PreviewJournal = Journal & { settlementsSinceBalanceEdit?: string[] }

export function applyPreview(current: PreviewJournal, command: Command, now = new Date()): PreviewJournal {
  const state = structuredClone(current)
  const limits = capacity(state, now)
  const at = now.toISOString()
  const trade = 'id' in command ? state.trades.find(item => item.id === command.id) : undefined
  const getTrade = () => {
    if (!trade) throw new Error('This trade is unavailable.')
    return trade
  }

  switch (command.kind) {
    case 'account': {
      const next = { ...state.account, ...command.patch }
      if (next.currency !== state.account.currency && limits.active) throw new Error('Finish or remove your active trades before changing currency.')
      if (next.balance !== null && !decimal(next.balance)?.gte(0)) throw new Error('Enter a valid balance.')
      if (command.patch.risk && !validRisk(next.risk, next, previewRates[(next.risk.currency ?? next.currency) + ':' + next.currency])) throw new Error('Risk must be positive and within 5% of the balance.')
      if (!decimal(next.lotStep)?.gt(0) || !Number.isInteger(next.monthlyLimit) || next.monthlyLimit < 1 ||
        !decimal(next.lossFactor)?.gt(0) || !decimal(next.winFactor)?.gt(0)) throw new Error('Enter valid position sizing settings.')
      if (command.patch.balance !== undefined || next.currency !== state.account.currency) state.settlementsSinceBalanceEdit = []
      state.account = next
      break
    }
    case 'strategy': {
      const strategy = command.strategy
      if (strategy.conditions.length === 0) throw new Error(strategyConditionRequired)
      const exists = state.strategies.some(item => item.id === strategy.id)
      if (!exists && state.strategies.length >= 50) throw new Error('Strategy limit reached (50/50).')
      if (!strategy.name.trim() || strategy.conditions.length > 15 || (strategy.risk && !validRisk(strategy.risk, state.account, previewRates[(strategy.risk.currency ?? state.account.currency) + ':' + state.account.currency]))) throw new Error('Check your strategy settings.')
      if (command.assignToMarket) {
        const market = state.markets.find(item => item.id === command.assignToMarket)
        if (!market) throw new Error('This market is no longer available.')
        if (!market.strategyIds.includes(strategy.id)) market.strategyIds.push(strategy.id)
      }
      state.strategies = exists ? state.strategies.map(item => item.id === strategy.id ? strategy : item) : [...state.strategies, strategy]
      break
    }
    case 'deleteStrategy':
      state.strategies = state.strategies.filter(item => item.id !== command.id)
      state.markets = state.markets.map(market => ({ ...market, strategyIds: market.strategyIds.filter(id => id !== command.id) }))
      break
    case 'market': {
      const market = command.market
      const exists = state.markets.some(item => item.id === market.id)
      if (!exists && state.markets.length >= 50) throw new Error('Market limit reached (50/50).')
      if (state.markets.some(item => item.id !== market.id && item.symbol === market.symbol)) throw new Error('This market is already in your list.')
      state.markets = exists ? state.markets.map(item => item.id === market.id ? market : item) : [...state.markets, market]
      break
    }
    case 'deleteMarket':
      state.markets = state.markets.filter(item => item.id !== command.id)
      break
    case 'draft':
    case 'activate': {
      const input = command.trade
      const previous = state.trades.find(item => item.id === input.id)
      if (previous && previous.status !== 'draft') throw new Error('This trade is no longer a draft.')
      const market = state.markets.find(item => item.id === input.marketId)
      const strategy = state.strategies.find(item => item.id === input.strategyId)
      const error = validateTrade(input, strategy, !!market?.strategyIds.includes(input.strategyId))
      if (error || !market || !strategy) throw new Error(error ?? 'Invalid trade.')
      if (command.kind === 'draft' && !previous && limits.drafts >= 50) throw new Error('Draft limit reached (50/50).')
      if (command.kind === 'activate' && (limits.active >= 50 || limits.monthlyReached)) throw new Error('A trade limit has been reached.')
      const estimate = command.kind === 'activate'
        ? sizing(state, input, previewRates[market.quote + ':' + state.account.currency] ?? null, now,
          previewRates[((strategy.risk ?? state.account.risk).currency ?? state.account.currency) + ':' + state.account.currency] ?? null)
        : null
      const next: Trade = { ...input, status: command.kind === 'draft' ? 'draft' : 'idea',
        strategyName: strategy.name, symbol: market.symbol, conditions: strategy.conditions, met: {},
        currency: state.account.currency, estimate, filled: null, exit: null, pnl: null, multiple: null,
        notes: '', screenshot: null, closedAt: null, updatedAt: at }
      state.trades = previous ? state.trades.map(item => item.id === next.id ? next : item) : [...state.trades, next]
      break
    }
    case 'condition': {
      const item = getTrade()
      if (item.status !== 'idea' || !item.conditions.some(condition => condition.id === command.conditionId)) throw new Error('Condition cannot be updated.')
      item.met[command.conditionId] = command.met
      break
    }
    case 'advance': {
      const item = getTrade()
      const index = stages.indexOf(command.expected)
      if (item.status !== command.expected || index < 0 || index >= stages.length - 1) throw new Error('This trade has already moved.')
      if (limits.monthlyReached) throw new Error('Monthly loss limit reached.')
      if (item.status === 'idea' && !readyConditions(item)) throw new Error('Mark every required condition as met.')
      item.status = stages[index + 1]
      if (item.status === 'in_trade') item.filled = item.entry
      break
    }
    case 'filled': {
      const item = getTrade()
      if (item.status !== 'in_trade' || !decimal(command.value)?.gt(0)) throw new Error('Enter a valid filled entry.')
      item.filled = command.value
      break
    }
    case 'close': {
      const item = getTrade()
      if (item.status === 'closed') break
      const exit = decimal(command.exit)
      const pnl = decimal(command.pnl)
      const closed = Date.parse(command.closedAt)
      if (item.status !== 'in_trade' || !exit?.gt(0) || !pnl || !Number.isFinite(closed) || closed > now.getTime()) throw new Error('Enter valid close details.')
      const entry = decimal(item.filled ?? item.entry)!
      const distance = entry.minus(decimal(item.stop)!).abs()
      const balance = decimal(state.account.balance) ?? decimal('0')!
      state.account.balance = balance.add(pnl).toFixed(2)
      state.settlementsSinceBalanceEdit?.push(item.id)
      item.status = 'closed'
      item.exit = command.exit
      item.pnl = pnl.toFixed(2)
      item.multiple = distance.isZero() ? null : exit.minus(entry).times(item.side === 'buy' ? 1 : -1).div(distance).toFixed(2)
      item.closedAt = new Date(closed).toISOString()
      item.notes = command.notes
      break
    }
    case 'deleteTrade': {
      if (!trade && command.expected === 'closed') break
      const item = getTrade()
      if (item.status !== command.expected) throw new Error('This record cannot be removed.')
      if (item.status === 'closed' && item.currency === state.account.currency &&
        (state.settlementsSinceBalanceEdit?.includes(item.id) ?? true)) {
        const balance = decimal(state.account.balance)
        const pnl = decimal(item.pnl)
        if (balance && pnl) state.account.balance = balance.minus(pnl).toFixed(2)
      }
      state.settlementsSinceBalanceEdit = state.settlementsSinceBalanceEdit?.filter(id => id !== item.id)
      state.trades = state.trades.filter(record => record.id !== item.id)
      break
    }
    case 'screenshot': {
      const item = getTrade()
      if (item.status !== 'closed') throw new Error('Only closed trades can have a screenshot.')
      item.screenshot = command.path
      break
    }
  }
  if (trade && command.kind !== 'deleteTrade') trade.updatedAt = at
  return state
}

export function closedPreview(state: Journal, from: string, to: string) {
  return dateFilter(state.trades, state.account.timezone, from, to)
}

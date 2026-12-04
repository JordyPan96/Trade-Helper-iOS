export const stages = ['idea', 'conditions_met', 'order_placed', 'in_trade'] as const
export type Stage = (typeof stages)[number]
export type Status = 'draft' | Stage | 'closed'
export type Side = 'buy' | 'sell'
export type ConditionType = 'text' | 'single' | 'multi' | 'number' | 'boolean'
export type Risk = { mode: 'percentage' | 'fixed'; value: string; currency?: string }
export type Condition = { id: string; title: string; type: ConditionType; required: boolean; options: string[] }
export type ConditionValue = string | string[] | boolean
export type Strategy = { id: string; name: string; icon: string; conditions: Condition[]; risk: Risk | null }
export type Instrument = { symbol: string; name: string; quote: string | null; units: string | null; step: string | null; minimum: string | null; pip: string | null }
export type Market = Instrument & { id: string; strategyIds: string[] }
export type Account = {
  currency: string; balance: string | null; timezone: string; risk: Risk;
  lotStep: string; monthlyLimit: number; lossFactor: string; winFactor: string;
  name: string; phone: string;
}
export type TradeInput = {
  id: string;
  marketId: string;
  strategyId: string;
  side: Side;
  entry: string;
  stop: string;
  target: string;
  answers: Record<string, ConditionValue>;
}
export type Rate = { rate: string; date: string; source?: 'ECB' }
export type Estimates = { risk: string | null; percent: string | null; lots: string | null; ratio: string | null; rate: Rate | null; riskRate?: Rate | null; belowMinimum: boolean }
export type Trade = TradeInput & {
  status: Status;
  symbol: string;
  strategyName: string;
  conditions: Condition[];
  met: Record<string, boolean>;
  currency: string;
  estimate: Estimates | null;
  filled: string | null;
  exit: string | null;
  pnl: string | null;
  multiple: string | null;
  notes: string;
  screenshot: string | null;
  closedAt: string | null;
  updatedAt: string;
}
export type Journal = { account: Account; strategies: Strategy[]; markets: Market[]; trades: Trade[] }
export type JournalReceipt = {
  account: Account;
  previousRevision: number;
  revision: number;
  strategies?: Strategy[];
  markets?: Market[];
  tradeId?: string;
  trade?: Trade | null;
  previousScreenshot?: string | null;
}
export type Command =
  | { kind: 'account'; patch: Partial<Omit<Account, 'timezone'>> }
  | { kind: 'strategy'; strategy: Strategy; assignToMarket?: string }
  | { kind: 'deleteStrategy'; id: string }
  | { kind: 'market'; market: Market }
  | { kind: 'deleteMarket'; id: string }
  | { kind: 'draft' | 'activate'; trade: TradeInput }
  | { kind: 'deleteTrade'; id: string; expected: Status }
  | { kind: 'condition'; id: string; conditionId: string; met: boolean }
  | { kind: 'advance'; id: string; expected: Stage }
  | { kind: 'filled'; id: string; value: string }
  | { kind: 'close'; id: string; exit: string; pnl: string; closedAt: string; notes: string }
  | { kind: 'screenshot'; id: string; path: string | null };

export const stageLabels: Record<Status, string> = {
  draft: 'Draft', idea: 'Idea', conditions_met: 'Conditions Met',
  order_placed: 'Order Placed', in_trade: 'In Trade', closed: 'Closed',
}
export const initialAccount = (timezone: string): Account => ({
  currency: 'AUD', balance: null, timezone, risk: { mode: 'percentage', value: '1.5' },
  lotStep: '0.01', monthlyLimit: 5, lossFactor: '100', winFactor: '100', name: '', phone: '',
})

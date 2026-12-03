import { useState } from 'react'
import type { Trade } from '@/domain/types'
import { Button, CheckRow, Copy, Field, Row, Sheet } from './primitives'

export type HistoryFilters = { symbols: string[]; strategies: string[]; from: string; to: string }
export type Order = { field: 'date' | 'symbol' | 'strategy'; descending: boolean }
export const cleanFilters: HistoryFilters = { symbols: [], strategies: [], from: '', to: '' }
export const defaultOrder: Order = { field: 'date', descending: true }

export const dateValid = (value: string) => !value || (/^\d{4}-\d{2}-\d{2}$/.test(value) &&
   Number.isFinite(Date.parse(value)) && new Date(value).toISOString().startsWith(value))

export function orderTrades(trades: Trade[], order: Order) {
  return [...trades].sort((a, b) => {
    const date = Date.parse(b.closedAt!) - Date.parse(a.closedAt!) || b.id.localeCompare(a.id)
    if (order.field === 'date') return date * (order.descending ? 1 : -1)
    const field = order.field === 'symbol' ? a.symbol.localeCompare(b.symbol) : a.strategyName.localeCompare(b.strategyName)
    return field * (order.descending ? -1 : 1) || date
  })
}

export function MultiSheet({ title, choices, values, onClose, onApply }: {
  title: string; choices: string[]; values: string[]; onClose: () => void; onApply: (values: string[]) => void
}) {
  const [selected, setSelected] = useState(values)
  const [term, setTerm] = useState('')
  const filtered = [...choices].sort().filter(value => value.toLowerCase().includes(term.trim().toLowerCase()))
  return <Sheet title={title} onClose={onClose} footer={<Button title="Apply" onPress={() => onApply(selected)} />}>
    <Field title="Search" value={term} onChangeText={setTerm} placeholder="Search options" />
    <Button title="Clear" tone="quiet" onPress={() => setSelected([])} />
    {filtered.map(value => <CheckRow key={value} title={value} selected={selected.includes(value)}
      onPress={() => setSelected(previous => previous.includes(value) ? previous.filter(x => x !== value) : [...previous, value])} />)}
    {!filtered.length && <Copy>No options found.</Copy>}
  </Sheet>
}

export function SortSheet({ order, onClose, onApply }: { order: Order; onClose: () => void; onApply: (order: Order) => void }) {
  const [draft, setDraft] = useState(order)
  const labels = { date: 'Close Date', symbol: 'Instrument', strategy: 'Strategy' } as const
  const orderLabels = draft.field === 'date' ? ['Newest First', 'Oldest First'] : ['Z to A', 'A to Z']
  return <Sheet title="Sort History" onClose={onClose} footer={<Button title="Apply" onPress={() => onApply(draft)} />}>
    <Copy>Sort By</Copy>
    {(Object.keys(labels) as (keyof typeof labels)[]).map(field => <Row key={field} title={labels[field]}
      detail={field === draft.field ? 'Selected' : undefined} onPress={() => setDraft({ ...draft, field, descending: field === 'date' })} />)}
    <Copy>Order</Copy>
    {orderLabels.map((label, index) => <Row key={label} title={label} detail={draft.descending === (index === 0) ? 'Selected' : undefined}
      onPress={() => setDraft({ ...draft, descending: index === 0 })} />)}
  </Sheet>
}

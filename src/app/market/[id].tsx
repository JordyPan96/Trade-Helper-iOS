import { Redirect, useLocalSearchParams, useRouter } from 'expo-router'
import { useState } from 'react'
import { id, useJournal } from '@/data/useJournal'
import { catalog } from '@/domain/catalog'
import type { Market } from '@/domain/types'
import { Button, Card, CheckRow, Copy, Empty, Field, Group, Pick, Row, Screen, Segmented, confirm } from '@/ui/primitives'

const blank = (): Market => ({ id: id(), symbol: '', name: '', quote: null, units: null, step: null, minimum: null, pip: null, strategyIds: [] })

export default function MarketEditor() {
  const state = useJournal()
  const router = useRouter()
  const route = useLocalSearchParams<{ id: string; createId?: string }>()
  const existing = state.journal?.markets.find(item => item.id === route.id)
  const [mode, setMode] = useState<'catalog' | 'custom'>('catalog')
  const [form, setForm] = useState(() => existing ?? { ...blank(), ...(route.id === 'new' && route.createId ? { id: route.createId } : {}) })
  if (!state.journal) return <Redirect href="/sign-in" />
  const journal = state.journal
  const patch = (fields: Partial<Market>) => setForm(previous => ({ ...previous, ...fields }))
  const choices = catalog.filter(market => !journal.markets.some(saved => saved.symbol === market.symbol && saved.id !== form.id))
  const save = async () => {
    const symbol = form.symbol.trim().toUpperCase()
    const known = catalog.find(item => item.symbol === symbol)
    const instrument = known ?? { ...blank(), symbol, name: form.name.trim() }
    if (await state.commit({ kind: 'market', market: { ...instrument, id: form.id, strategyIds: form.strategyIds, name: form.name.trim() } })) router.back()
  }
  return <Screen title={existing ? 'Edit Market' : 'Add Market'} back={() => router.back()}>
    {existing ? <Card><Row title={existing.symbol} detail={existing.name} /></Card> : <>
      <Segmented value={mode} onChange={next => { setMode(next); patch({ symbol: '', name: '' }) }}
        items={[{ value: 'catalog', label: 'Search Catalog' }, { value: 'custom', label: 'Custom Market' }]} />
      {mode === 'catalog' ? <Pick title="Market" placeholder="Search by symbol or name" value={form.symbol} search
        searchPlaceholder="Search by symbol or name" emptyMessage="All catalog markets are already saved."
        noMatchesMessage="No catalog markets match your search."
        choices={choices.map(item => ({ value: item.symbol, label: item.symbol, detail: item.name }))}
        onChange={symbol => { const selected = catalog.find(item => item.symbol === symbol); if (selected) patch(selected) }} /> : <>
        <Field title="Symbol" placeholder="e.g. XAUUSD.m" value={form.symbol} autoCapitalize="characters" onChangeText={symbol => patch({ symbol })} maxLength={24} />
        <Field title="Display Name" value={form.name} onChangeText={name => patch({ name })} maxLength={80} />
        <Copy>Custom markets can be journaled. Automatic sizing is available for supported instruments.</Copy>
      </>}
    </>}
    <Group title="Assigned Strategies" accessory={<Copy>{form.strategyIds.length} selected</Copy>}>
      {!journal.strategies.length ? <Empty title="No strategies yet" detail="Create a strategy before assigning it to a market."
        action={<Button title="Create Strategy" onPress={() => router.push('/strategy/new')} />} /> :
        <Card>{journal.strategies.map(strategy => <CheckRow key={strategy.id} title={strategy.name} selected={form.strategyIds.includes(strategy.id)}
          onPress={() => patch({ strategyIds: form.strategyIds.includes(strategy.id)
            ? form.strategyIds.filter(value => value !== strategy.id) : [...form.strategyIds, strategy.id] })} />)}</Card>}
    </Group>
    <Button title="Save Market" loading={state.busy} disabled={!form.name.trim() || !/^[A-Z0-9][A-Z0-9./_-]{0,23}$/.test(form.symbol.trim().toUpperCase())} onPress={() => void save()} />
    {existing && <Button title="Delete Market" tone="danger" onPress={() => confirm('Remove Market?', 'Your trade records will stay in your journal.', 'Remove',
      () => { void state.commit({ kind: 'deleteMarket', id: existing.id }).then(ok => { if (ok) router.back() }) })} />}
  </Screen>
}

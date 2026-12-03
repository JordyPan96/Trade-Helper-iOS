import { useState } from 'react'
import { useRouter } from 'expo-router'
import { useJournal } from '@/data/useJournal'
import { icons, searchMatches } from '@/domain/catalog'
import { Button, Empty, Field, Row, Screen, Warning, confirm } from '@/ui/primitives'
import { SwipeRow } from '@/ui/SwipeRow'

export function CatalogList({ kind }: { kind: 'strategy' | 'market' }) {
  const router = useRouter()
  const state = useJournal()
  const [term, setTerm] = useState('')
  const strategy = kind === 'strategy'
  const name = strategy ? 'Strategy' : 'Market'
  const entries = strategy ? (state.journal?.strategies ?? []).map(item => ({
    id: item.id, title: (icons.find(icon => icon.value === item.icon)?.label ?? '▱') + '  ' + item.name,
    detail: item.conditions.length + ' conditions',
  })) : (state.journal?.markets ?? []).map(item => ({
    id: item.id, title: item.symbol, detail: item.name + ' · ' + item.strategyIds.length + ' assigned',
  }))
  const query = term.trim().toLowerCase()
  const list = entries.filter(item => searchMatches(query, item.title + ' ' + item.detail)).sort((a, b) => a.title.localeCompare(b.title))
  const add = () => strategy ? router.push('/strategy/new') : router.push('/market/new')
  const edit = (id: string) => strategy ? router.push({ pathname: '/strategy/[id]', params: { id } }) : router.push({ pathname: '/market/[id]', params: { id } })
  return <Screen title={strategy ? 'Strategies' : 'Markets'} action={<Button title="＋" accessibilityLabel={'New ' + name} tone="quiet" onPress={add} disabled={entries.length >= 50} />}>
    <Field title={strategy ? 'Search strategies' : 'Search my markets'} placeholder={strategy ? 'Search by name' : 'Search by symbol or name'} value={term} onChangeText={setTerm} />
    <Warning lines={entries.length >= 50 ? [name + ' limit reached (50/50)'] : []} />
    {!list.length && <Empty title={query ? 'No matches' : strategy ? 'No strategies yet' : 'No markets yet'}
      detail={query ? 'Try another search.' : strategy ? 'Create a strategy with the conditions you check before a trade.' : 'Add the markets you trade and assign your strategies.'}
      action={!query && <Button title={'Add ' + name} onPress={add} />} />}
    {list.map(item => <SwipeRow key={item.id} remove={() => confirm('Delete ' + name + '?', 'Existing trades keep their saved details.', 'Delete',
      () => void state.commit({ kind: strategy ? 'deleteStrategy' : 'deleteMarket', id: item.id }))}>
      <Row title={item.title} detail={item.detail} onPress={() => edit(item.id)} />
    </SwipeRow>)}
  </Screen>
}

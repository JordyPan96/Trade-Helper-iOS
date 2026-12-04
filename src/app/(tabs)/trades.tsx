import { useEffect, useMemo, useRef, useState } from 'react'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { FlatList, Pressable, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useJournal } from '@/data/useJournal'
import { dateFilter, decimal, localDay, money, readyConditions } from '@/domain/rules'
import { stages, stageLabels, type Stage, type Status, type Trade } from '@/domain/types'
import { Button, Card, Copy, DayField, Empty, ScreenHeading, Segmented, Sheet, Tag, Warning, confirm, styles } from '@/ui/primitives'
import { cleanFilters, dateValid, defaultOrder, MultiSheet, orderTrades, SortSheet } from '@/ui/Filters'
import { SwipeRow } from '@/ui/SwipeRow'
import { WorkflowStages } from '@/ui/WorkflowStages'
import { colors as c } from '@/ui/theme'

type Tab = 'active' | 'drafts' | 'history'

export default function Trades() {
  const router = useRouter()
  const state = useJournal()
  const params = useLocalSearchParams<{ section?: Tab; stage?: Stage }>()
  const tab = params.section === 'history' || params.section === 'drafts' ? params.section : 'active'
  const stage = params.stage && stages.includes(params.stage) ? params.stage : 'idea'
  const [filters, setFilters] = useState(cleanFilters)
  const [draftDates, setDraftDates] = useState({ from: '', to: '' })
  const list = useRef<FlatList<Trade>>(null)
  const [order, setOrder] = useState(defaultOrder)
  const [sheet, setSheet] = useState<'symbols' | 'strategies' | 'date' | 'sort' | null>(null)
  useEffect(() => { list.current?.scrollToOffset({ offset: 0, animated: false }) }, [tab, stage, filters, order])
  const trades = state.journal?.trades
  const timezone = state.journal?.account.timezone ?? 'UTC'
  const groups = useMemo(() => {
    const buckets: Partial<Record<Status, Trade[]>> = {}
    for (const trade of trades ?? []) (buckets[trade.status] ??= []).push(trade)
    return buckets
  }, [trades])
  const matching = useMemo(() => {
    if (tab !== 'history') {
      return [...(groups[tab === 'drafts' ? 'draft' : stage] ?? [])]
        .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
    }
    const instruments = new Set(filters.symbols)
    const strategies = new Set(filters.strategies)
    return orderTrades(dateFilter(groups.closed ?? [], timezone, filters.from, filters.to).filter(item =>
      (!instruments.size || instruments.has(item.symbol)) && (!strategies.size || strategies.has(item.strategyName))), order)
  }, [tab, groups, stage, filters, order, timezone])

  if (!state.journal) return null
  const activeCount = stages.reduce((total, item) => total + (groups[item]?.length ?? 0), 0)
  const draftCount = groups.draft?.length ?? 0
  const open = (trade: Trade) => router.push({ pathname: trade.status === 'draft' ? '/trade/form/[id]' : '/trade/detail/[id]', params: { id: trade.id } })
  const add = () => router.push('/trade/form/new')
  const header = <View style={{ gap: 16 }}>
    <ScreenHeading title="Trades" action={<Button title="＋" accessibilityLabel="Create Trade Idea" tone="quiet" onPress={add} />} />
    <Segmented value={tab} items={[{ value: 'active', label: 'Active' }, { value: 'drafts', label: 'Drafts' }, { value: 'history', label: 'History' }]} onChange={section => router.setParams({ section })} />
    {tab === 'active' && <View style={styles.group}>
      <Text style={styles.label}>Stage</Text>
      <WorkflowStages mode="filter" current={stage} count={item => groups[item]?.length ?? 0}
        onSelect={item => router.setParams({ stage: item })} />
    </View>}
    {tab === 'history' && <View style={{ flexDirection: 'row', gap: 5 }}>{[
      { label: '⇅', aria: 'Sort History', action: () => setSheet('sort') },
      { label: filters.symbols.length ? filters.symbols.length + ' Instruments' : 'All Instruments', action: () => setSheet('symbols') },
      { label: filters.strategies.length ? filters.strategies.length + ' Strategies' : 'All Strategies', action: () => setSheet('strategies') },
      { label: 'Date Range', action: () => { setDraftDates(filters); setSheet('date') } },
    ].map(item => <Pressable key={item.label} accessibilityRole="button" accessibilityLabel={item.aria ?? item.label} onPress={item.action}
      style={{ flex: item.aria ? 0 : 1, minHeight: 39, minWidth: 34, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4,
        borderWidth: 1, borderColor: '#B9CDF7', backgroundColor: c.paper, borderRadius: 9 }}>
      <Text style={{ fontSize: item.aria ? 15 : 11, fontWeight: '600', color: c.ink, textAlign: 'center' }}>{item.label}</Text>
    </Pressable>)}</View>}
    {tab === 'history' && (filters.from || filters.to) && <Copy>{filters.from || 'Any start'} – {filters.to || 'Any end'}</Copy>}
    <Warning lines={tab === 'active' && activeCount >= 50 ? ['Active trade limit reached (50/50)'] :
      tab === 'drafts' && draftCount >= 50 ? ['Draft limit reached (50/50)'] : []} />
  </View>
  const empty = <Empty title={tab === 'history' ? 'No closed trades' : tab === 'drafts' ? 'No drafts yet' : 'No trades in ' + stageLabels[stage]}
    detail={tab === 'history' ? 'Closed trades that match your filters appear here.' : 'Your trading journal updates as you save and advance ideas.'}
    action={tab !== 'history' && <Button title="New Trade Idea" onPress={add} />} />

  const renderTrade = ({ item: trade }: { item: Trade }) => {
    const closed = trade.status === 'closed'
    const remove = () => {
      if (state.busy) return
      confirm(closed ? 'Delete Trade Record?' : 'Delete Trade?', closed
        ? `Are you sure you want to delete this ${trade.symbol} trade record? Its results will be removed from your journal and your account balance may change.`
        : 'This trade will be removed from your journal.', 'Delete',
      () => void state.commit({ kind: 'deleteTrade', id: trade.id, expected: trade.status }))
    }
    const positive = (decimal(trade.pnl)?.gte(0) ?? true)
    const required = trade.conditions.filter(item => item.required)
    const headline = <Pressable accessibilityRole="button" accessibilityLabel={(trade.status === 'draft' ? 'Edit Draft ' : '') + trade.symbol} onPress={() => open(trade)}
      accessibilityActions={closed ? [{ name: 'deleteTrade', label: 'Delete Trade Record' }] : undefined}
      onAccessibilityAction={event => { if (event.nativeEvent.actionName === 'deleteTrade') remove() }}>
      <Card tone={trade.status === 'idea' && readyConditions(trade) ? 'green' : undefined}>
        <View style={styles.justify}><View style={styles.inline}>
          <Text style={styles.heading}>{trade.symbol}</Text>
          <Tag tone={trade.side === 'buy' ? 'green' : 'red'}>{trade.side === 'buy' ? 'Buy' : 'Sell'}</Tag>
          {trade.status !== 'closed' && <Tag>{stageLabels[trade.status]}</Tag>}
        </View><Text style={styles.chevron}>›</Text></View>
        <View style={styles.justify}><View style={{ flexShrink: 1 }}><Copy muted={false}>{trade.strategyName}</Copy>
          {trade.closedAt && <Copy muted={false}>{localDay(trade.closedAt, timezone)}</Copy>}
          {trade.status === 'draft' && <Copy>Edit Draft</Copy>}
          {trade.status === 'idea' && <Copy>{required.filter(item => trade.met[item.id]).length} of {required.length} required conditions met</Copy>}
          {trade.status === 'order_placed' && <Copy>Planned entry {trade.entry}</Copy>}
          {trade.status === 'in_trade' && <Copy>Filled at {trade.filled ?? trade.entry}</Copy>}
        </View>{trade.status === 'closed' && <View style={{ alignItems: 'flex-end' }}>
          <Text style={{ color: positive ? c.green : c.red, fontWeight: '700' }}>{positive && decimal(trade.pnl)?.gt(0) ? '+' : ''}{money(trade.pnl, trade.currency)}</Text>
          <Text style={{ color: positive ? c.green : c.red }}>{trade.multiple !== null ? (Number(trade.multiple) > 0 ? '+' : '') + trade.multiple + 'R' : 'NA'}</Text>
        </View>}</View>
      </Card>
    </Pressable>
    return <SwipeRow remove={remove} framed={!closed} disabled={state.busy}>{headline}</SwipeRow>
  }
  return <SafeAreaView edges={['top', 'left', 'right']} style={styles.shell}>
    <FlatList ref={list} data={matching} renderItem={renderTrade} keyExtractor={trade => trade.id}
      style={styles.flex} contentContainerStyle={[styles.page, { gap: 0 }]}
      ListHeaderComponent={header} ListHeaderComponentStyle={{ marginBottom: 16 }}
      ListEmptyComponent={empty} ItemSeparatorComponent={TradeSeparator} windowSize={7}
      keyboardShouldPersistTaps="handled" />
    {(sheet === 'symbols' || sheet === 'strategies') && <MultiSheet title={sheet === 'symbols' ? 'Instruments' : 'Strategies'} values={filters[sheet]}
      choices={[...new Set((groups.closed ?? []).map(item => sheet === 'symbols' ? item.symbol : item.strategyName))]} onClose={() => setSheet(null)}
      onApply={values => { setFilters({ ...filters, [sheet]: values }); setSheet(null) }} />}
    {sheet === 'sort' && <SortSheet order={order} onClose={() => setSheet(null)} onApply={next => { setOrder(next); setSheet(null) }} />}
    {sheet === 'date' && <Sheet title="Date Range" onClose={() => setSheet(null)} footer={<Button title="Apply" disabled={!dateValid(draftDates.from) ||
      !dateValid(draftDates.to) || !!(draftDates.from && draftDates.to && draftDates.from > draftDates.to)}
      onPress={() => { setFilters({ ...filters, ...draftDates }); setSheet(null) }} />}>
      <Copy>Filter by close date. Start and end dates are included.</Copy>
      <DayField title="From" value={draftDates.from} onChange={from => setDraftDates({ ...draftDates, from })} />
      <DayField title="To" value={draftDates.to} onChange={to => setDraftDates({ ...draftDates, to })} />
      <Button title="Clear" tone="quiet" onPress={() => setDraftDates({ from: '', to: '' })} />
    </Sheet>}
  </SafeAreaView>
}

function TradeSeparator() { return <View style={{ height: 16 }} /> }

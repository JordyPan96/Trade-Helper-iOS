import { Redirect, useLocalSearchParams, useRouter } from 'expo-router'
import { useEffect, useState } from 'react'
import { Text, View } from 'react-native'
import { id, useJournal } from '@/data/useJournal'
import { capacity, money, sizing, validateTrade } from '@/domain/rules'
import type { ConditionValue, Market, TradeInput } from '@/domain/types'
import { Button, Card, Copy, Field, Group, Pick, Row, Screen, Segmented, Warning, styles } from '@/ui/primitives'
import { MultiSheet } from '@/ui/Filters'
import { EcbRateSource, useCachedRate } from '@/ui/RiskFields'
import { useMonthReset } from '@/ui/useMonthReset'
import { colors as c } from '@/ui/theme'

const initial = (): TradeInput => ({ id: id(), marketId: '', strategyId: '', side: 'buy', entry: '', stop: '', target: '', answers: {} })

function selectMarket(form: TradeInput, market: Market): TradeInput {
  if (form.marketId === market.id) return form
  const keepStrategy = market.strategyIds.includes(form.strategyId)
  return { ...form, marketId: market.id, strategyId: keepStrategy ? form.strategyId : '', answers: keepStrategy ? form.answers : {} }
}

export default function TradeForm() {
  const router = useRouter()
  const state = useJournal()
  const journal = state.journal
  const { id: route } = useLocalSearchParams<{ id: string }>()
  const existing = journal?.trades.find(trade => trade.id === route && trade.status === 'draft')
  const [form, setForm] = useState<TradeInput>(() => existing ? { id: existing.id, marketId: existing.marketId, strategyId: existing.strategyId,
    side: existing.side, entry: existing.entry, stop: existing.stop, target: existing.target, answers: existing.answers } : initial())
  const [multi, setMulti] = useState('')
  const [creating, setCreating] = useState<{ marketId: string; strategyId?: string } | null>(null)
  useEffect(() => {
    if (!creating || !journal) return
    const createdMarket = journal.markets.find(item => item.id === creating.marketId)
    if (!createdMarket) return
    const strategyId = creating.strategyId
    if (strategyId) {
      if (!createdMarket.strategyIds.includes(strategyId) || !journal.strategies.some(item => item.id === strategyId)) return
      setForm(current => current.marketId === createdMarket.id ? { ...current, strategyId, answers: {} } : current)
    } else {
      setForm(current => selectMarket(current, createdMarket))
    }
    setCreating(null)
  }, [creating, journal])
  const reset = useMonthReset(journal?.account.timezone)
  const market = journal?.markets.find(item => item.id === form.marketId)
  const currency = journal?.account.currency
  const quote = market?.quote ?? null
  const available = journal?.strategies.filter(strategy => market?.strategyIds.includes(strategy.id)) ?? []
  const selected = available.find(strategy => strategy.id === form.strategyId)
  const base = selected?.risk ?? journal?.account.risk
  const quoteFx = useCachedRate(quote, currency)
  const { rate: fx } = quoteFx
  const riskFx = useCachedRate(base?.mode === 'fixed' ? base.currency : null, currency)
  if (!journal) return <Redirect href="/sign-in" />
  const limits = capacity(journal)
  const formError = validateTrade(form, selected, !!selected)
  const result = sizing(journal, form, fx, new Date(), riskFx.rate)
  const rateFailed = quoteFx.failed || riskFx.failed
  const usingLastRate = (quoteFx.failed && fx) || (riskFx.failed && riskFx.rate)
  const patch = (fields: Partial<TradeInput>) => setForm(previous => ({ ...previous, ...fields }))
  const answer = (key: string, value: ConditionValue) => setForm(current => ({ ...current, answers: { ...current.answers, [key]: value } }))
  const multiItem = selected?.conditions.find(item => item.id === multi)
  const save = async (kind: 'draft' | 'activate') => {
    const ok = await state.commit({ kind, trade: form })
    if (ok) router.dismissTo({ pathname: '/trades', params: kind === 'draft' ? { section: 'drafts' } : { section: 'active', stage: 'idea' } })
  }
  const addMarket = () => {
    const createId = id()
    setCreating({ marketId: createId })
    router.push({ pathname: '/market/[id]', params: { id: 'new', createId } })
  }
  const addStrategy = () => {
    if (!market) return
    const createId = id()
    setCreating({ marketId: market.id, strategyId: createId })
    router.push({ pathname: '/strategy/[id]', params: { id: 'new', marketId: market.id, createId } })
  }
  const assignStrategies = () => {
    if (market) router.push({ pathname: '/market/[id]', params: { id: market.id } })
  }
  const addMarketAction = { title: 'Add Market', onPress: addMarket, disabled: journal.markets.length >= 50 }
  const addStrategyAction = { title: 'Add Strategy', onPress: addStrategy, disabled: journal.strategies.length >= 50 }
  const assignAction = { title: 'Assign Strategies', onPress: assignStrategies }
  const canAssign = market && journal.strategies.some(item => !market.strategyIds.includes(item.id))
  if (route !== 'new' && !existing) return <Screen title="Draft Unavailable" back={() => router.back()}><Copy>This draft was removed or has already joined the workflow.</Copy></Screen>
  return <Screen title={existing ? 'Edit Trade Draft' : 'New Trade Idea'} back={() => router.back()}>
    <Pick title="Market" placeholder="Select market" value={form.marketId} search searchPlaceholder="Search saved markets"
      emptyMessage="Add your first market to use it here." noMatchesMessage="No saved markets match your search."
      actions={[addMarketAction]}
      choices={journal.markets.map(item => ({ value: item.id, label: item.symbol, detail: item.name }))}
      onChange={marketId => {
        const nextMarket = journal.markets.find(item => item.id === marketId)
        if (nextMarket) setForm(current => selectMarket(current, nextMarket))
      }} />
    {!journal.markets.length && <Button {...addMarketAction} tone="quiet" />}
    <Segmented value={form.side} items={[{ value: 'buy', label: 'Buy' }, { value: 'sell', label: 'Sell' }]} onChange={side => patch({ side })} />
    <Pick title="Strategy" placeholder="Select strategy" value={form.strategyId}
      emptyMessage={market ? journal.strategies.length ? 'No strategies are assigned to this market.' : 'Add your first strategy to use it here.' : 'Select a market first.'}
      actions={market ? [...(canAssign ? [assignAction] : []), addStrategyAction] : journal.markets.length ? [] : [addMarketAction]}
      choices={available.map(item => ({ value: item.id, label: item.name }))}
      onChange={strategyId => { if (strategyId !== form.strategyId) patch({ strategyId, answers: {} }) }} />
    {market && !available.length && <Button {...(canAssign ? assignAction : addStrategyAction)} tone="quiet" />}
    <View style={{ flexDirection: 'row', gap: 7 }}>
      {([{ title: 'Entry', key: 'entry' }, { title: 'Stop Loss', key: 'stop' }, { title: 'Take Profit', key: 'target' }] as const).map(field =>
        <View key={field.key} style={{ flex: 1 }}><Field title={field.title} required={field.key !== 'target'} placeholder="Enter price"
          value={form[field.key]} onChangeText={value => patch({ [field.key]: value })} keyboardType="decimal-pad" maxLength={24} /></View>)}
    </View>
    {(selected || market) && <Card tone="soft">
      <View style={{ flexDirection: 'row' }}>{[
        ['Risk Amount', money(result.risk, journal.account.currency)],
        ['Calculated Lot Size', result.lots ? result.lots + ' lots' : 'NA'],
        ['Risk / Reward', result.ratio ? '1:' + result.ratio : 'NA'],
      ].map(([label, value], index) => <View key={label} style={{ flex: 1, gap: 5, alignItems: 'center', paddingHorizontal: 5,
        borderLeftWidth: index ? 1 : 0, borderColor: c.border }}>
        <Text style={{ color: c.ink, fontSize: 11, fontWeight: '700', textAlign: 'center' }}>{label}</Text>
        <Text style={{ color: c.ink, fontSize: 15, fontWeight: '800', textAlign: 'center' }}>{value}</Text>
      </View>)}</View>
      <Text style={{ color: c.blueText, fontSize: 12, fontWeight: '600', textAlign: 'center' }}>
        {selected?.risk ? 'Strategy override' : 'Default risk'}{result.percent !== null ? ' · Final risk ' + result.percent + '%' : ''}
      </Text>
      {quoteFx.loading && !fx && <Copy>Loading the latest cached FX rate…</Copy>}
      {fx && <Copy>FX reference rate · {fx.date}</Copy>}
      {riskFx.rate && <Copy>Risk conversion rate · {riskFx.rate.date}</Copy>}
      {(fx?.source === 'ECB' || riskFx.rate?.source === 'ECB') && <EcbRateSource />}
      {base?.mode === 'fixed' && !!base.currency && base.currency !== currency && !riskFx.rate && !riskFx.failed &&
        <Copy>{riskFx.loading ? 'Loading risk conversion rate…' : 'No reference rate is available for the fixed risk currency.'}</Copy>}
      {result.belowMinimum && <Copy>Below minimum lot size.</Copy>}
      {rateFailed && <>
        <Copy>{usingLastRate ? 'Could not refresh FX. Showing the last available rate.' : 'Could not load the FX rate. Your trade can still be recorded.'}</Copy>
        <Button title="Retry FX Rate" small tone="quiet" disabled={quoteFx.loading || riskFx.loading}
          onPress={() => { quoteFx.retry(); riskFx.retry() }} />
      </>}
      {!quoteFx.loading && !quoteFx.failed && !!quote && quote !== currency && !fx && <Copy>No reference rate is available for this currency pair.</Copy>}
      {market && !market.units && <Copy>Automatic sizing is unavailable for this market.</Copy>}
    </Card>}
    {selected && selected.conditions.length > 0 && <Group title="Conditions">{selected.conditions.map(condition => {
      const value = form.answers[condition.id]
      const label = condition.title + (condition.required ? ' *' : '')
      if (condition.type === 'multi') return <Card key={condition.id}><Row title={label}
        detail={Array.isArray(value) && value.length ? value.join(', ') : 'Choose options'} onPress={() => setMulti(condition.id)} /></Card>
      if (condition.type === 'single') return <Pick key={condition.id} title={label} value={typeof value === 'string' ? value : ''}
        choices={condition.options.map(option => ({ value: option, label: option }))} onChange={option => answer(condition.id, option)} />
      if (condition.type === 'boolean') return <Pick key={condition.id} title={label} value={value === true ? 'yes' : value === false ? 'no' : ''}
        choices={[{ value: 'yes', label: 'Yes' }, { value: 'no', label: 'No' }]} onChange={value => answer(condition.id, value === 'yes')} />
      return <Field key={condition.id} title={condition.title} required={condition.required} value={typeof value === 'string' ? value : ''}
        keyboardType={condition.type === 'number' ? 'decimal-pad' : 'default'} maxLength={condition.type === 'number' ? 36 : 2000}
        onChangeText={value => answer(condition.id, value)} />
    })}</Group>}
    {selected && formError && <Copy>{formError}</Copy>}
    <Warning lines={[
      ...(limits.monthlyReached ? ['Monthly loss limit reached · Resets ' + reset] : []),
      ...(limits.active >= 50 ? ['Active trade limit reached (50/50)'] : []),
      ...(!existing && limits.drafts >= 50 ? ['Draft limit reached (50/50)'] : []),
    ]} />
    <Button title="Add New Trade Idea to Workflow" disabled={!!formError || limits.monthlyReached || limits.active >= 50 || state.busy}
      onPress={() => void save('activate')} />
    <Button title="Save Draft" tone="secondary" disabled={!!formError || (!existing && limits.drafts >= 50) || state.busy} onPress={() => void save('draft')} />
    {multiItem && <MultiSheet title={multiItem.title} choices={multiItem.options}
      values={Array.isArray(form.answers[multi]) ? form.answers[multi] as string[] : []}
      onClose={() => setMulti('')} onApply={values => { answer(multi, values); setMulti('') }} />}
  </Screen>
}

import { Redirect, useLocalSearchParams, useRouter } from 'expo-router'
import { useState } from 'react'
import { Switch, View } from 'react-native'
import { id, useJournal } from '@/data/useJournal'
import { conditionTypes, icons } from '@/domain/catalog'
import { useCachedRate, RiskConversionStatus, RiskFields } from '@/ui/RiskFields'
import { strategyConditionRequired, validRisk } from '@/domain/rules'
import type { Condition, Strategy } from '@/domain/types'
import { Button, Card, Copy, Field, Group, Pick, Row, Screen, Sheet, styles, confirm } from '@/ui/primitives'

const initial = (): Strategy => ({ id: id(), name: '', icon: 'layers', conditions: [], risk: null })
const newCondition = (): Condition => ({ id: id(), title: '', type: 'text', required: true, options: [] })

export default function StrategyEditor() {
  const state = useJournal()
  const { id: routeId, createId, marketId } = useLocalSearchParams<{ id: string; createId?: string; marketId?: string }>()
  const router = useRouter()
  const existing = state.journal?.strategies.find(item => item.id === routeId)
  const [form, setForm] = useState(() => existing ?? { ...initial(), ...(routeId === 'new' && createId ? { id: createId } : {}) })
  const [draft, setDraft] = useState<Condition | null>(null)
  const [option, setOption] = useState('')
  const [detail, setDetail] = useState('')
  const fx = useCachedRate(form.risk?.mode === 'fixed' ? form.risk.currency : null, state.journal?.account.currency)
  if (!state.journal) return <Redirect href="/sign-in" />
  const account = state.journal.account
  const assignToMarket = routeId === 'new' ? marketId : undefined
  const market = state.journal.markets.find(item => item.id === assignToMarket)
  const hasConditions = form.conditions.length > 0
  const canSave = !!form.name.trim() && hasConditions && (!assignToMarket || !!market)
  const patch = (value: Partial<Strategy>) => setForm(form => ({ ...form, ...value }))
  const save = async () => {
    if (!canSave) return
    if (form.risk && !validRisk(form.risk, account, fx.rate)) { setDetail('Enter a risk within 5% of your account balance.'); return }
    if (await state.commit({ kind: 'strategy', strategy: { ...form, name: form.name.trim() }, assignToMarket })) router.back()
  }
  const saveCondition = () => {
    if (!draft) return
    const choices = ['single', 'multi'].includes(draft.type)
    const value = { ...draft, title: draft.title.trim(), options: choices ? [...new Set([...draft.options, option.trim()].filter(Boolean))] : [] }
    if (!value.title || (choices && !value.options.length)) { setDetail('Enter a condition name and at least one option for a selection field.'); return }
    patch({ conditions: form.conditions.some(item => item.id === value.id)
      ? form.conditions.map(item => item.id === value.id ? value : item) : [...form.conditions, value] })
    setDraft(null)
    setDetail('')
  }
  const move = (index: number, delta: number) => {
    const next = [...form.conditions]
    const other = index + delta
    if (other < 0 || other >= next.length) return
    const item = next[index]
    next[index] = next[other]
    next[other] = item
    patch({ conditions: next })
  }
  const open = (item: Condition) => { setOption(''); setDetail(''); setDraft(item) }
  return <Screen title={existing ? 'Edit Strategy' : 'Add Strategy'} back={() => router.back()}>
    {assignToMarket && <Copy>{market ? `This strategy will be assigned to ${market.symbol}.` : 'This market is no longer available.'}</Copy>}
    <Field title="Strategy Name" value={form.name} onChangeText={name => patch({ name })} maxLength={80} placeholder="Enter a strategy name" />
    <Pick title="Icon" value={form.icon} choices={icons.map(item => ({ value: item.value, label: item.label + '  ' + item.value }))} onChange={icon => patch({ icon })} />
    <Group title="Conditions" accessory={<Copy>{form.conditions.length} of 15</Copy>}>
      {form.conditions.map((item, index) => <Card key={item.id}>
        <Row title={item.title} detail={conditionTypes.find(type => type.value === item.type)?.label + ' · ' + (item.required ? 'Required' : 'Optional')}
          onPress={() => open(item)} />
        <View style={styles.inline}>
          <Button title="↑ Up" tone="quiet" onPress={() => move(index, -1)} disabled={index === 0} />
          <Button title="↓ Down" tone="quiet" onPress={() => move(index, 1)} disabled={index === form.conditions.length - 1} />
        </View>
      </Card>)}
      <Button title="+ Add Condition" tone="secondary" disabled={form.conditions.length >= 15} onPress={() => open(newCondition())} />
      {!hasConditions && <Copy>{strategyConditionRequired}</Copy>}
    </Group>
    <Group title="Override Risk"><Card>
      <Row title="Override Risk" detail={form.risk ? 'Applies to this strategy' : 'Toggle on to override default risk'}
        trailing={<Switch accessibilityLabel="Override Risk" value={!!form.risk} onValueChange={enabled =>
          patch({ risk: enabled ? { mode: 'percentage', value: '1.5' } : null })} />} />
      {form.risk && <RiskFields risk={form.risk} currency={account.currency} onChange={risk => patch({ risk })} />}
      {form.risk?.mode === 'fixed' && form.risk.currency && form.risk.currency !== account.currency && <RiskConversionStatus lookup={fx} />}
    </Card></Group>
    {!!detail && !draft && <Copy>{detail}</Copy>}
    <Button title="Save Strategy" onPress={() => void save()} loading={state.busy} disabled={!canSave} />
    {existing && <Button title="Delete Strategy" tone="danger" onPress={() => confirm('Delete Strategy?', 'Existing trades keep their saved details.', 'Delete',
      () => { void state.commit({ kind: 'deleteStrategy', id: existing.id }).then(ok => { if (ok) router.back() }) })} />}
    {draft && <Sheet title={form.conditions.some(item => item.id === draft.id) ? 'Edit Condition' : 'Add Condition'} onClose={() => { setDetail(''); setDraft(null) }}
      footer={<Button title="Save Condition" onPress={saveCondition} />}>
      <Field title="Condition Name" value={draft.title} onChangeText={title => setDraft({ ...draft, title })} maxLength={80} />
      {conditionTypes.map(type => <Row key={type.value} title={type.label} detail={type.value === draft.type ? 'Selected' : undefined}
        onPress={() => setDraft({ ...draft, type: type.value })} />)}
      <Row title="Required" detail="Must be met before advancing."
        trailing={<Switch accessibilityLabel="Required condition" value={draft.required} onValueChange={required => setDraft({ ...draft, required })} />} />
      {['multi', 'single'].includes(draft.type) && <Group title="Options">
        {draft.options.map(text => <Row key={text} title={text} trailing={<Button title="Remove" tone="danger"
          onPress={() => setDraft({ ...draft, options: draft.options.filter(item => item !== text) })} />} />)}
        <Field title="New option" value={option} onChangeText={setOption} maxLength={80} />
        <Button title="Add Option" tone="secondary" disabled={!option.trim()} onPress={() => {
          setDraft({ ...draft, options: [...new Set([...draft.options, option.trim()])] }); setOption('')
        }} />
      </Group>}
      {!!detail && <Copy>{detail}</Copy>}
      {form.conditions.some(item => item.id === draft.id) && <Button title="Remove Condition" tone="danger" onPress={() => {
        patch({ conditions: form.conditions.filter(item => item.id !== draft.id) }); setDraft(null)
      }} />}
    </Sheet>}
  </Screen>
}

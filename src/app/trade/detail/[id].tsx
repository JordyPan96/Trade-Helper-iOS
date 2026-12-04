import { Redirect, useLocalSearchParams, useRouter } from 'expo-router'
import { useEffect, useState } from 'react'
import { Image, Pressable, Text, View } from 'react-native'
import * as ImagePicker from 'expo-image-picker'
import { useJournal } from '@/data/useJournal'
import { capacity, decimal, localDay, money, readyConditions } from '@/domain/rules'
import type { ConditionValue, Stage } from '@/domain/types'
import { Button, Card, Copy, Field, Group, Row, Screen, Sheet, Tag, Warning, confirm, styles } from '@/ui/primitives'
import { WorkflowStages } from '@/ui/WorkflowStages'
import { useMonthReset } from '@/ui/useMonthReset'

const display = (value: ConditionValue | undefined) => Array.isArray(value) ? value.join(', ') : value === true ? 'Yes' : value === false ? 'No' : value || 'No value'
const nextAction: Partial<Record<Stage, string>> = {
  idea: 'Move to Conditions Met', conditions_met: 'Mark Order Placed', order_placed: 'Mark In Trade',
}

export default function TradeDetails() {
  const state = useJournal()
  const router = useRouter()
  const { id } = useLocalSearchParams<{ id: string }>()
  const trade = state.journal?.trades.find(item => item.id === id)
  const [editedFill, setEditedFill] = useState<string | null>(null)
  const [conditionsOpen, openConditions] = useState(false)
  const [notesOpen, openNotes] = useState(false)
  const [image, setImage] = useState('')
  const [showImage, setShowImage] = useState(false)
  const [imageError, setImageError] = useState('')
  const reset = useMonthReset(state.journal?.account.timezone)
  useEffect(() => {
    let alive = true
    setImage('')
    setImageError('')
    if (trade?.screenshot) void state.screenshotUri(trade.screenshot).then(uri => { if (alive) setImage(uri) },
      () => { if (alive) setImageError('Unable to load screenshot.') })
    return () => { alive = false }
  }, [trade?.screenshot, state.preview])
  if (!state.journal) return <Redirect href="/sign-in" />
  if (!trade) return <Screen title="Trade Unavailable" back={() => router.back()}><Copy>This trade is no longer in your journal.</Copy></Screen>
  if (trade.status === 'draft') return <Redirect href={{ pathname: '/trade/form/[id]', params: { id: trade.id } }} />
  const savedFill = trade.filled ?? trade.entry
  const filled = editedFill ?? savedFill
  const changedFill = !decimal(filled)?.eq(decimal(savedFill) ?? 0)
  const closed = trade.status === 'closed'
  const inTrade = trade.status === 'in_trade'
  const limits = capacity(state.journal)
  const requiredReady = trade.status !== 'idea' || readyConditions(trade)
  const canAdvance = !limits.monthlyReached && requiredReady
  const required = trade.conditions.filter(item => item.required)
  const optional = trade.conditions.filter(item => !item.required)
  const advance = () => state.commit({ kind: 'advance', id: trade.id, expected: trade.status as Stage })
  const saveFill = async () => {
    if (await state.commit({ kind: 'filled', id: trade.id, value: filled })) setEditedFill(null)
  }
  const picture = async () => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], selectionLimit: 1, quality: 0.8 })
      if (!result.canceled && result.assets[0]) {
        const asset = result.assets[0]
        await state.changeScreenshot(trade, asset.uri, asset.mimeType)
      }
    } catch { setImageError('Unable to open your photo library.') }
  }
  const conditionRows = (items: typeof required) => items.map(item => <Card key={item.id} tone={trade.met[item.id] ? 'green' : 'red'}>
    <Row title={item.title} detail={display(trade.answers[item.id])}
      trailing={<Tag tone={trade.met[item.id] ? 'green' : 'red'}>{trade.met[item.id] ? '✓ Met' : '× Not Met'}</Tag>} />
    {trade.status === 'idea' && <Button title={trade.met[item.id] ? 'Mark Not Met' : 'Mark Met'} tone="secondary" disabled={state.busy}
      onPress={() => void state.commit({ kind: 'condition', id: trade.id, conditionId: item.id, met: !trade.met[item.id] })} />}
  </Card>)
  const shown = closed ? 'Trade Record' : trade.symbol
  const back = () => router.dismissTo({ pathname: '/trades', params: closed ? { section: 'history' } : { section: 'active', stage: trade.status } })
  return <Screen title={shown} back={back}>
    <View style={styles.inline}>{closed && <Text style={styles.heading}>{trade.symbol}</Text>}
      <Tag tone={trade.side === 'buy' ? 'green' : 'red'}>{trade.side === 'buy' ? 'Buy' : 'Sell'}</Tag><Tag>{trade.strategyName}</Tag></View>
    {trade.status !== 'closed' && <WorkflowStages mode="progress" current={trade.status} canAdvance={canAdvance} />}
    {closed ? <>
      <Card tone="soft">
        <Row title="Net P&L" detail={trade.closedAt ? localDay(trade.closedAt, state.journal.account.timezone) : undefined}
          trailing={<Tag tone={decimal(trade.pnl)?.lt(0) ? 'red' : 'green'}>{money(trade.pnl, trade.currency)}</Tag>} />
        <View style={styles.inline}><Copy>R Multiple</Copy><Tag>{trade.multiple === null ? 'NA' : (Number(trade.multiple) > 0 ? '+' : '') + trade.multiple + 'R'}</Tag></View>
      </Card>
      <Card>
        <View style={{ flexDirection: 'row' }}>
          <View style={styles.flex}><Row title="Entry" detail={trade.filled ?? trade.entry} /></View>
          <View style={styles.flex}><Row title="Exit" detail={trade.exit ?? 'NA'} /></View>
        </View>
        <View style={{ flexDirection: 'row' }}>
          <View style={styles.flex}><Row title="Lot Size" detail={trade.estimate?.lots ? trade.estimate.lots + ' lots' : 'NA'} /></View>
          <View style={styles.flex}><Row title="Risk Amount" detail={money(trade.estimate?.risk, trade.currency)} /></View>
        </View>
      </Card>
      <Card><Row title="Conditions at Entry" onPress={() => openConditions(!conditionsOpen)} trailing={<Text style={styles.chevron}>{conditionsOpen ? '⌃' : '⌄'}</Text>} />
        {conditionsOpen && (trade.conditions.length ? conditionRows(trade.conditions) : <Copy>No conditions were recorded.</Copy>)}</Card>
      <Card><Row title="Trade Notes" onPress={() => openNotes(!notesOpen)} trailing={<Text style={styles.chevron}>{notesOpen ? '⌃' : '⌄'}</Text>} />
        {notesOpen && <Copy>{trade.notes || 'No trade notes.'}</Copy>}</Card>
      <Group title="Screenshot">
        {trade.screenshot ? <Card>
          {image ? <Pressable accessibilityRole="button" accessibilityLabel="View Screenshot" onPress={async () => {
            try { setImage(await state.screenshotUri(trade.screenshot!)); setShowImage(true) }
            catch { setImageError('Unable to load screenshot.') }
          }}><Image source={{ uri: image }} style={{ height: 130, width: '100%', borderRadius: 8 }} resizeMode="contain" /></Pressable> : <Copy>{imageError || 'Loading screenshot…'}</Copy>}
          <Button title="Replace Screenshot" tone="secondary" onPress={() => void picture()} disabled={state.busy} />
          <Button title="Remove Screenshot" tone="danger" disabled={state.busy} onPress={() => confirm('Remove Screenshot?', 'Remove the screenshot from this trade.', 'Remove',
            () => void state.changeScreenshot(trade, null))} />
        </Card> : <Button title="Add Screenshot" tone="secondary" loading={state.busy} onPress={() => void picture()} />}
        {!!imageError && <Copy>{imageError}</Copy>}
      </Group>
      {showImage && <Sheet title="Chart Screenshot" onClose={() => setShowImage(false)}>
        <Image source={{ uri: image }} style={{ height: 360, width: '100%' }} resizeMode="contain" />
      </Sheet>}
    </> : <>
      {!inTrade && <Card tone="soft"><View style={styles.justify}>{[['Entry', trade.entry], ['Stop Loss', trade.stop], ['Take Profit', trade.target || 'NA']].map(([label,value]) =>
        <View key={label}><Copy>{label}</Copy><Text style={styles.label}>{value}</Text></View>)}</View></Card>}
      {(trade.status === 'idea' || trade.status === 'conditions_met') && <>
        <Group title="Required Conditions" accessory={<Copy>{required.filter(item => trade.met[item.id]).length} of {required.length} met</Copy>}>
          {required.length ? conditionRows(required) : <Copy>This strategy has no required conditions.</Copy>}
        </Group>
        {optional.length > 0 && <Group title="Optional">{conditionRows(optional)}</Group>}
      </>}
      {trade.status === 'order_placed' && <Group title="Order Details"><Card>
        <Row title="Planned Lot Size" detail={trade.estimate?.lots ? trade.estimate.lots + ' lots' : 'NA'} />
        <Row title="Planned Risk Amount" detail={money(trade.estimate?.risk, trade.currency)} />
        <Copy>Awaiting Fill</Copy>
      </Card></Group>}
      {inTrade && <Group title="Position Details"><Card>
        <Field title="Filled Entry" keyboardType="decimal-pad" value={filled} onChangeText={setEditedFill} editable={!state.busy} />
        <Row title="Stop Loss" detail={trade.stop} /><Row title="Take Profit" detail={trade.target || 'NA'} />
        <Button title="Save Changes" tone="secondary" disabled={!decimal(filled)?.gt(0) || !changedFill || state.busy}
          onPress={() => void saveFill()} />
        {changedFill && <Button title="Discard Changes" tone="quiet" small disabled={state.busy} onPress={() => setEditedFill(null)} />}
      </Card></Group>}
      {!inTrade && limits.monthlyReached && <Warning lines={['Monthly loss limit reached · Resets ' + reset]} />}
      {!limits.monthlyReached && !requiredReady && <Copy>Confirm all required conditions to continue.</Copy>}
      {inTrade ? <Button title="Close Trade" disabled={changedFill || state.busy}
        onPress={() => router.push({ pathname: '/trade/close/[id]', params: { id: trade.id } })} /> :
        <Button title={nextAction[trade.status as Stage] ?? 'Continue'} disabled={!canAdvance || state.busy}
          onPress={() => void advance()} />}
    </>}
  </Screen>
}

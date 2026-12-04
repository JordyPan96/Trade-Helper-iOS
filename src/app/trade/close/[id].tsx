import { Redirect, useLocalSearchParams, useRouter } from 'expo-router'
import { useState } from 'react'
import { Platform, View } from 'react-native'
import DateTimePicker from '@react-native-community/datetimepicker'
import { useJournal } from '@/data/useJournal'
import { decimal, money } from '@/domain/rules'
import { Button, Card, Copy, DetailPair, Field, Group, Row, Screen, Tag, confirm, styles } from '@/ui/primitives'

export default function CloseTrade() {
  const state = useJournal()
  const router = useRouter()
  const { id } = useLocalSearchParams<{ id: string }>()
  const trade = state.journal?.trades.find(item => item.id === id)
  const [exit, setExit] = useState('')
  const [pnl, setPnl] = useState('')
  const [closeAt, setCloseAt] = useState(() => new Date().toISOString())
  const [notes, setNotes] = useState('')
  if (!state.journal) return <Redirect href="/sign-in" />
  if (!trade) return <Redirect href="/trades" />
  if (trade.status === 'closed') return <Screen title="Trade Closed" back={() => router.dismissTo({ pathname: '/trades', params: { section: 'history' } })}>
    <Copy>The final result is saved in History.</Copy>
  </Screen>
  if (trade.status !== 'in_trade') return <Redirect href="/trades" />
  const entry = decimal(trade.filled ?? trade.entry)!
  const stop = decimal(trade.stop)!
  const distance = entry.minus(stop).abs()
  const price = decimal(exit)
  const multiple = price && !distance.isZero() ? price.minus(entry).times(trade.side === 'buy' ? 1 : -1).div(distance).toFixed(2) : 'NA'
  const net = decimal(pnl)
  const timestamp = Date.parse(closeAt)
  const canClose = price?.gt(0) && net && net.decimalPlaces() <= 2 && Number.isFinite(timestamp) && timestamp <= Date.now()
  const save = () => {
    if (!canClose) return
    confirm('Close Trade?', 'This trade will move to History and its net P&L will update your account balance.', 'Close Trade', () => {
      void state.commit({ kind: 'close', id: trade.id, exit, pnl, closedAt: new Date(timestamp).toISOString(), notes }).then(ok => {
        if (ok) router.dismissTo({ pathname: '/trades', params: { section: 'history' } })
      })
    })
  }
  return <Screen title="Close Trade" back={() => router.back()}>
    <View style={styles.inline}><Tag>{trade.symbol}</Tag><Tag>{trade.strategyName}</Tag></View>
    <Card tone="soft">
      <DetailPair left={{ title: 'Filled Entry', detail: trade.filled ?? trade.entry }} right={{ title: 'Stop Loss', detail: trade.stop }} />
    </Card>
    <Group title="Close Details">
      <Field title="Exit Price" required keyboardType="decimal-pad" value={exit} onChangeText={setExit} />
      {Platform.OS === 'web' ? <Field title="Closed At" required value={closeAt} onChangeText={setCloseAt} autoCapitalize="none" /> :
        <Card><Copy muted={false}>Closed At</Copy><DateTimePicker mode="datetime" display="compact"
          value={new Date(closeAt)} maximumDate={new Date()} timeZoneName={state.journal.account.timezone}
          onChange={(_event, date) => { if (date) setCloseAt(date.toISOString()) }} /></Card>}
      <Field title={'Net P&L (' + trade.currency + ')'} required keyboardType="numbers-and-punctuation" value={pnl} onChangeText={setPnl} />
      <Copy>Enter the final amount after fees. Use a minus sign for a loss.</Copy>
    </Group>
    <Field title="Trade Notes" multiline value={notes} onChangeText={setNotes} maxLength={4000} />
    <Card tone="soft"><Row title="Trade Result" detail={multiple === 'NA' ? 'NA' : (Number(multiple) > 0 ? '+' : '') + multiple + 'R'}
      trailing={<Tag tone={net?.lt(0) ? 'red' : 'green'}>{money(net?.toFixed(2), trade.currency)}</Tag>} /></Card>
    <Button title="Confirm Close Trade" onPress={save} disabled={!canClose} loading={state.busy} />
  </Screen>
}

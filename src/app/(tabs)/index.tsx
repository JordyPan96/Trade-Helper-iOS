import { useMemo, useState } from 'react'
import { useRouter } from 'expo-router'
import { Text, View } from 'react-native'
import { useJournal } from '@/data/useJournal'
import { localDay, money } from '@/domain/rules'
import { performancePeriods as periods, performanceReport, type PerformanceFilters } from '@/domain/performance'
import { Button, Card, Copy, Group, Row, Screen, Segmented, Sheet, Tag, styles } from '@/ui/primitives'
import { colors as c } from '@/ui/theme'
import { PerformanceChart } from '@/ui/PerformanceChart'
import { riskAmount } from '@/ui/RiskFields'

const initial: PerformanceFilters = { period: '1m', symbol: '', strategy: '', currency: '' }

export default function Overview() {
  const router = useRouter()
  const state = useJournal()
  const [filter, setFilter] = useState<PerformanceFilters>(initial)
  const [draft, setDraft] = useState<PerformanceFilters | null>(null)
  const [picker, setPicker] = useState<keyof Pick<PerformanceFilters, 'symbol' | 'strategy' | 'currency'> | null>(null)
  const account = state.journal?.account
  const trades = state.journal?.trades
  const zone = account?.timezone ?? 'UTC'
  const currencySetting = account?.currency ?? 'AUD'
  const today = localDay(new Date(), zone)
  const closeRows = useMemo(() => trades?.filter(trade => trade.status === 'closed') ?? [], [trades])
  const perf = useMemo(() => performanceReport(closeRows, zone, filter, currencySetting, today),
    [closeRows, zone, filter, currencySetting, today])
  if (!account) return null
  const { currency } = perf
  const symbols = [...new Set(closeRows.map(item => item.symbol))]
  const strategies = [...new Set(closeRows.map(item => item.strategyName))]
  const reportCurrencies = [...new Set([account.currency, ...closeRows.map(item => item.currency)])]
  const defaultAmount = account.risk.mode === 'percentage' ? riskAmount(account.risk, account.balance, account.currency, null) : null
  const signed = Number(perf.net) > 0 ? '+' : ''
  return <Screen title="Overview" compact action={<Button title="☷ Filter" tone="quiet" onPress={() => setDraft(filter)} />}>
    {account.balance === null && <Card tone="soft">
      <Copy>Set your account balance and currency to estimate risk and lot size.</Copy>
      <Button title="Set Account Balance" onPress={() => router.push('/settings/balance')} />
    </Card>}
    {!!(filter.symbol || filter.strategy || filter.currency) && <View style={styles.inline}>
      {filter.symbol && <Tag>{filter.symbol}</Tag>}{filter.strategy && <Tag>{filter.strategy}</Tag>}{filter.currency && <Tag>{currency}</Tag>}
    </View>}
    <Card>
      <Text style={styles.label}>Cumulative Net P&L · {currency}</Text>
      <Text style={{ color: Number(perf.net) < 0 ? c.red : c.green, fontWeight: '800', fontSize: 36, letterSpacing: -1 }}>{signed}{money(perf.net, currency)}</Text>
      <Segmented value={filter.period} items={periods} onChange={period => setFilter({ ...filter, period })} />
      <PerformanceChart points={perf.timeline} from={perf.from} to={perf.to} />
    </Card>
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {[
        ['Win Rate', perf.winRate === null ? 'NA' : perf.winRate + '%'], ['Avg. Win / Avg. Loss', perf.ratio ? perf.ratio + '×' : 'NA'],
        ['Trades Closed', String(perf.count)], ['Max Drawdown', money(perf.drawdown, currency)],
      ].map(([label, value]) => <View key={label} style={{ flexBasis: '48%', flexGrow: 1 }}><Card compact>
        <Copy muted={false}>{label}</Copy><Text style={styles.heading}>{value}</Text></Card></View>)}
    </View>
    <Card compact>
      <Group title="Account Balance" accessory={<Button small title="Edit" tone="quiet" onPress={() => router.push('/settings/balance')} />}>
        <Text style={styles.heading}>{money(account.balance, account.currency)} <Copy>{account.currency}</Copy></Text>
        <Copy>Updates when trades close</Copy>
      </Group>
    </Card>
    <Card compact>
      <Group title="Default Risk" accessory={<Button small title="Edit" tone="quiet" onPress={() => router.push('/settings/risk')} />}>
        <Text style={styles.heading}>{account.risk.mode === 'percentage' ? account.risk.value + '% of balance' : money(account.risk.value, account.risk.currency ?? account.currency) + ' per trade'}</Text>
        {defaultAmount !== null && <Copy>{money(defaultAmount, account.currency)} per trade</Copy>}
      </Group>
    </Card>
    {draft && <Sheet title={picker ? { symbol: 'Instrument', strategy: 'Strategy', currency: 'Reporting Currency' }[picker] : 'Filter Performance'}
      onClose={() => { if (picker) setPicker(null); else setDraft(null) }}
      footer={!picker && <Button title="Apply Filters" onPress={() => { setFilter(draft); setDraft(null) }} />}>
      {picker ? ['', ...(picker === 'symbol' ? symbols : picker === 'strategy' ? strategies : reportCurrencies)].map(item =>
        <Row key={item} title={item || (picker === 'currency' ? 'Current account currency' : 'All')}
          onPress={() => { setDraft({ ...draft, [picker]: item }); setPicker(null) }} />) : <>
        <Button title="Reset" tone="quiet" onPress={() => setDraft(initial)} />
        <Row title="Instrument" detail={draft.symbol || 'All Instruments'} onPress={() => setPicker('symbol')} />
        <Row title="Strategy" detail={draft.strategy || 'All Strategies'} onPress={() => setPicker('strategy')} />
        <Row title="Reporting Currency" detail={draft.currency || account.currency} onPress={() => setPicker('currency')} />
        <Segmented value={draft.period} items={periods} onChange={period => setDraft({ ...draft, period })} />
      </>}
    </Sheet>}
  </Screen>
}

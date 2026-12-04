import Decimal from 'decimal.js'
import { useEffect, useState } from 'react'
import { Linking, Text } from 'react-native'
import { useJournal } from '@/data/useJournal'
import { currencies, favoriteCurrencies, riskModes } from '@/domain/catalog'
import type { Rate, Risk } from '@/domain/types'
import { decimal } from '@/domain/rules'
import { Button, Copy, Field, Pick, Segmented } from './primitives'
import { colors } from './theme'

const ecbReferencePage = 'https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html'

export function EcbRateSource() {
  return <Copy>Currency conversions use EUR reference rates from the <Text accessibilityRole="link"
    style={{ color: colors.blueText, textDecorationLine: 'underline' }}
    onPress={() => void Linking.openURL(ecbReferencePage)}>European Central Bank</Text>.</Copy>
}

export function useCachedRate(from: string | null | undefined, to: string | undefined) {
  const { referenceRates, rateVersion } = useJournal()
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<{ key: string; source: typeof referenceRates; failed: boolean } | null>(null)
  const key = from + ':' + to + ':' + rateVersion + ':' + attempt
  const necessary = !!from && !!to && from !== to
  useEffect(() => {
    if (!necessary) return
    let active = true
    void referenceRates.refresh(from, to).then(({ failed }) => {
      if (active) setResult({ key, source: referenceRates, failed })
    })
    return () => { active = false }
  }, [referenceRates, from, to, key, necessary])
  const loaded = result?.source === referenceRates && result.key === key
  return {
    rate: necessary ? referenceRates.get(from, to) : null,
    loading: necessary && !loaded,
    failed: necessary && loaded && result.failed,
    retry: () => setAttempt(value => value + 1),
  }
}

export function RiskConversionStatus({ lookup }: { lookup: ReturnType<typeof useCachedRate> }) {
  const { loading, failed, rate, retry } = lookup
  if (loading && !rate) return <Copy>Loading risk conversion rate…</Copy>
  if (failed) return <>
    <Copy>{rate ? 'Could not refresh FX. Showing the last available rate.' : 'Could not load the risk conversion rate.'}</Copy>
    {rate?.source === 'ECB' && <EcbRateSource />}
    <Button small title="Retry FX Rate" tone="quiet" onPress={retry} />
  </>
  if (!rate) return <Copy>No reference rate is available for that risk currency.</Copy>
  return rate.source === 'ECB' ? <EcbRateSource /> : null
}

export function RiskFields({ risk, currency, onChange }: { risk: Risk; currency: string; onChange: (risk: Risk) => void }) {
  return <>
    <Segmented value={risk.mode} items={riskModes} onChange={mode => onChange(mode === 'percentage'
      ? { mode, value: '1.5' } : { mode, value: '', currency })} />
    <Field title={risk.mode === 'percentage' ? 'Risk Percentage (%)' : 'Fixed Amount'}
      keyboardType="decimal-pad" value={risk.value} onChangeText={value => onChange({ ...risk, value })} />
    {risk.mode === 'fixed' && <Pick title="Risk Currency" value={risk.currency ?? currency} search initialLimit={favoriteCurrencies.length}
      choices={currencies.map(item => ({ value: item.code, label: item.code, detail: item.name }))}
      onChange={currency => onChange({ ...risk, currency })} />}
    <Copy>Maximum 5% of account balance.</Copy>
  </>
}

export function riskAmount(risk: Risk, balance: string | null, currency: string, rate: Rate | null) {
  const value = decimal(risk.value)
  if (!value) return null
  if (risk.mode === 'percentage') {
    const total = decimal(balance)
    return total ? total.isNegative() ? '0.00' : total.times(value).div(100).toFixed(2, Decimal.ROUND_DOWN) : null
  }
  const fx = (risk.currency ?? currency) === currency ? decimal('1') : decimal(rate?.rate)
  return fx ? value.times(fx).toFixed(2, Decimal.ROUND_DOWN) : null
}

import { Redirect, useLocalSearchParams, useRouter } from 'expo-router'
import { useState } from 'react'
import { Linking, Platform } from 'react-native'
import * as FileSystem from 'expo-file-system'
import * as Sharing from 'expo-sharing'
import * as Mail from 'expo-mail-composer'
import * as ImagePicker from 'expo-image-picker'
import { useJournal } from '@/data/useJournal'
import { currencies, favoriteCurrencies } from '@/domain/catalog'
import { capacity, dateFilter, decimal, exportCsv, localDay, money, validRisk } from '@/domain/rules'
import type { Account } from '@/domain/types'
import { Button, Card, Copy, DayField, Field, Group, Heading, Pick, Row, Screen } from '@/ui/primitives'
import { riskAmount, RiskConversionStatus, RiskFields, useCachedRate } from '@/ui/RiskFields'
import { dateValid } from '@/ui/Filters'

const titles: Record<string, string> = {
  profile: 'Edit Profile', sizing: 'Position Sizing', balance: 'Edit Account Balance', risk: 'Edit Default Risk',
  export: 'Export Trade History', support: 'Contact Support', privacy: 'Privacy Policy',
  collect: 'Information We Collect', use: 'How We Use Your Data', contact: 'Contact Us',
}
const email = process.env.EXPO_PUBLIC_SUPPORT_EMAIL?.trim()
const policy = process.env.EXPO_PUBLIC_PRIVACY_URL?.trim()

export default function SettingsPage() {
  const router = useRouter()
  const { page } = useLocalSearchParams<{ page: string }>()
  const state = useJournal()
  if (!state.journal) return <Redirect href="/sign-in" />
  return <SettingsForm key={page} page={page} account={state.journal.account} />
}

function SettingsForm({ page, account }: { page: string; account: Account }) {
  const router = useRouter()
  const state = useJournal()
  const [form, setForm] = useState(account)
  const [subject, setSubject] = useState('')
  const [body, setBody] = useState('')
  const [attachment, setAttachment] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [notice, setNotice] = useState('')
  const [work, setWork] = useState(false)
  const fx = useCachedRate(page === 'risk' && form.risk.mode === 'fixed' ? form.risk.currency : null, account.currency)
  const closed = dateFilter(state.journal?.trades ?? [], account.timezone, from, to)
  const datesValid = dateValid(from) && dateValid(to) && (!from || !to || from <= to)
  const active = state.journal ? capacity(state.journal).active : 0
  const patch = (next: Partial<Account>) => setForm(current => ({ ...current, ...next }))
  const save = async (patch: Partial<Account>) => { if (await state.commit({ kind: 'account', patch })) router.back() }
  const share = async () => {
    if (!datesValid || !closed.length || work) return
    setWork(true)
    setNotice('')
    const name = 'trade-helper-' + localDay(new Date(), account.timezone) + '.csv'
    try {
      const csv = exportCsv(closed)
      if (Platform.OS === 'web') {
        const href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
        const link = document.createElement('a')
        link.href = href
        link.download = name
        link.click()
        setTimeout(() => URL.revokeObjectURL(href), 1000)
      } else {
        const file = new FileSystem.File(FileSystem.Paths.cache, name)
        try {
          file.create({ overwrite: true })
          file.write(csv)
          await Sharing.shareAsync(file.uri, { UTI: 'public.comma-separated-values-text', mimeType: 'text/csv' })
        } finally {
          if (file.exists) file.delete()
        }
      }
    } catch { setNotice('Could not export trades. Please try again.') }
    finally { setWork(false) }
  }
  const openSupport = async () => {
    if (!email) { setNotice('A support email has not been configured.'); return }
    if (work) return
    setWork(true)
    setNotice('')
    try {
      if (Platform.OS !== 'web' && await Mail.isAvailableAsync()) {
        await Mail.composeAsync({ recipients: [email], subject: subject.trim(), body: body.trim(), attachments: attachment ? [attachment] : [] })
      } else {
        if (attachment) setNotice('Attach the screenshot in your mail app before sending.')
        await Linking.openURL('mailto:' + email + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body))
      }
    } catch { setNotice('Your mail app could not be opened. You can contact us at ' + email + '.') }
    finally { setWork(false) }
  }
  const pickAttachment = async () => {
    try {
      const choice = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], selectionLimit: 1 })
      if (!choice.canceled && choice.assets[0]) setAttachment(choice.assets[0].uri)
    } catch { setNotice('Unable to open your photo library.') }
  }

  const children = (() => {
    switch (page) {
      case 'profile': return <>
        <Field title="Display Name" value={form.name} maxLength={80} onChangeText={name => patch({ name })} />
        <Field title="Email" value={state.session?.user.email ?? '—'} editable={false} />
        <Field title="Phone Number" placeholder="Enter phone number" value={form.phone} keyboardType="phone-pad" maxLength={50} onChangeText={phone => patch({ phone })} />
        <Copy>Optional</Copy><Button title="Save Profile" loading={state.busy} onPress={() => void save({ name: form.name.trim(), phone: form.phone.trim() })} />
      </>
      case 'balance': return <>
        <Field title="Account Balance" keyboardType="decimal-pad" value={form.balance ?? ''} onChangeText={balance => patch({ balance })} />
        {active ? <Card><Row title="Account Currency" detail={account.currency} /><Copy>Finish or remove your active trades before changing currency.</Copy></Card> :
          <Pick title="Account Currency" value={form.currency} search initialLimit={favoriteCurrencies.length} choices={currencies.map(item => ({ value: item.code, label: item.code, detail: item.name }))}
            onChange={currency => patch({ currency, balance: currency === account.currency ? account.balance : '' })} />}
        {form.currency !== account.currency && <Copy>Enter the current balance in {form.currency}. Historical trades keep their original currency.</Copy>}
        <Button title="Save Changes" loading={state.busy}
          disabled={!decimal(form.balance)?.gte(0) || (decimal(form.balance)?.decimalPlaces() ?? 0) > 2}
          onPress={() => void save({ balance: form.balance, currency: form.currency })} />
      </>
      case 'risk': return <>
        <Card><Row title="Account Balance" detail={money(account.balance, account.currency)} /></Card>
        <Group title="Risk Mode"><RiskFields risk={form.risk} currency={account.currency} onChange={risk => patch({ risk })} /></Group>
        {form.risk.mode === 'fixed' && form.risk.currency && form.risk.currency !== account.currency && <RiskConversionStatus lookup={fx} />}
        <Card tone="soft"><Heading>Risk per Trade</Heading><Copy muted={false}>{money(riskAmount(form.risk, form.balance, account.currency, fx.rate), account.currency)}</Copy></Card>
        <Button title="Save Changes" loading={state.busy} disabled={!validRisk(form.risk, account, fx.rate)} onPress={() => void save({ risk: form.risk })} />
      </>
      case 'sizing': {
        const valid = decimal(form.lotStep)?.gte('0.000001') && decimal(form.lotStep)?.lte(100) && Number.isInteger(form.monthlyLimit) &&
          form.monthlyLimit > 0 && form.monthlyLimit <= 999999999 && decimal(form.lossFactor)?.gt(0) && decimal(form.winFactor)?.gt(0)
        return <>
          <Field title="Lot Step" value={form.lotStep} keyboardType="decimal-pad" onChangeText={lotStep => patch({ lotStep })} />
          <Copy>Calculated lot sizes round down to this increment when the market has no specified step.</Copy>
          <Card tone="soft"><Row title="Example" detail="0.137 → 0.13 lots at a 0.01 step" /></Card>
          <Group title="Monthly Loss Limit">
            <Field title="Max Losing Trades" value={form.monthlyLimit ? String(form.monthlyLimit) : ''} keyboardType="number-pad"
              onChangeText={text => { if (/^\d{0,9}$/.test(text)) patch({ monthlyLimit: Number(text) }) }} />
            <Copy>Resets every month. New trades pause at the limit.</Copy>
          </Group>
          <Group title="Risk Adjustment"><Copy>Based on the last closed trade. Resets every month.</Copy>
            <Field title="Risk After Loss (%)" value={form.lossFactor} keyboardType="decimal-pad" onChangeText={lossFactor => patch({ lossFactor })} />
            <Field title="Risk After Win (%)" value={form.winFactor} keyboardType="decimal-pad" onChangeText={winFactor => patch({ winFactor })} />
            <Copy>100% uses the base risk. Final risk is capped at 5% of balance.</Copy>
          </Group>
          <Button title="Save Changes" disabled={!valid} loading={state.busy} onPress={() => void save({
            lotStep: form.lotStep, monthlyLimit: form.monthlyLimit, lossFactor: form.lossFactor, winFactor: form.winFactor,
          })} />
        </>
      }
      case 'export': return <>
        <Group title="Date Range"><Card><DayField title="From" value={from} onChange={setFrom} /><DayField title="To" value={to} onChange={setTo} />
          <Copy>Filter by close date. Both dates included.</Copy></Card></Group>
        <Card><Row title="Format" detail="CSV" /><Copy>{datesValid ? closed.length + ' closed trades' : 'Check the date range.'}</Copy>
          <Copy>Includes trade details, results, and notes.</Copy></Card>
        <Button title="Export CSV" loading={work} disabled={!datesValid || !closed.length} onPress={() => void share()} />
      </>
      case 'support': return <>
        {email && <Card><Row title="Support Email" detail={email} onPress={() => void Linking.openURL('mailto:' + email)} /></Card>}
        <Field title="Reply Email" editable={false} value={state.session?.user.email ?? ''} />
        <Field title="Subject" value={subject} onChangeText={setSubject} maxLength={160} />
        <Field title="Message" value={body} onChangeText={setBody} multiline maxLength={4000} />
        <Button title={attachment ? 'Replace Screenshot' : '+ Add Screenshot'} tone="secondary" onPress={() => void pickAttachment()} />
        {attachment && <Button title="Remove Attachment" tone="quiet" onPress={() => setAttachment('')} />}
        <Button title="Send Message" loading={work} disabled={!subject.trim() || !body.trim()} onPress={() => void openSupport()} />
      </>
      case 'privacy': return <>
        <Card><Heading>Information We Collect</Heading>
          <Copy>Account details, trading journal entries and screenshots you choose to add.</Copy></Card>
        <Card><Heading>How We Use Your Data</Heading>
          <Copy>We use this information for sign-in, journal sync, risk calculations, performance reports and support.</Copy></Card>
        {policy && <Button title="Read the Full Privacy Policy" tone="secondary" onPress={() => void Linking.openURL(policy)} />}
        {email && <Card><Row title="Contact Us" detail={email} onPress={() => void Linking.openURL('mailto:' + email)} /></Card>}
      </>
      case 'collect': return <><Card><Heading>Account Information</Heading><Copy>Display name, email, and optional phone number.</Copy></Card>
        <Card><Heading>Trading Journal</Heading><Copy>Trade records, notes, and screenshots you add.</Copy></Card></>
      case 'use': return <><Card><Heading>App Features</Heading><Copy>Keep your trading journal available and show your history and performance.</Copy></Card>
        <Card><Heading>Support</Heading><Copy>Reply to your support requests.</Copy></Card></>
      case 'contact': return <Card><Copy>For privacy questions or data requests, email us.</Copy>
        {email ? <Row title={email} onPress={() => void Linking.openURL('mailto:' + email)} /> : <Copy>Contact information is not available in this build.</Copy>}</Card>
      default: return <Copy>This settings page is unavailable.</Copy>
    }
  })()
  return <Screen title={titles[page] ?? 'Settings'} back={() => router.back()}>{children}{!!notice && <Copy>{notice}</Copy>}</Screen>
}

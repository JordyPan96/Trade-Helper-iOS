import { type ReactNode, useRef, useState } from 'react'
import { ActivityIndicator, Alert, Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions, type TextInputProps } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import DateTimePicker from '@react-native-community/datetimepicker'
import type { DateTimePickerEvent } from '@react-native-community/datetimepicker'
import { useJournal } from '@/data/useJournal'
import { searchMatches } from '@/domain/catalog'
import { colors as c } from './theme'

type HeadingProps = { title: string; action?: ReactNode; sub?: string; back?: () => void }

export function ScreenHeading({ title, action, sub, back }: HeadingProps) {
  const { error, clearError, syncNotice, loading, reload } = useJournal()
  return <>
    {back && <Pressable onPress={back} accessibilityRole="button" style={styles.back}><Text style={styles.link}>‹ Back</Text></Pressable>}
    <View style={styles.header}><Text accessibilityRole="header" style={styles.title}>{title}</Text>{action}</View>
    {sub && <Copy>{sub}</Copy>}
    {!!error && <Pressable accessibilityRole="alert" onPress={clearError} style={styles.error}><Text style={{ color: c.red }}>{error}</Text></Pressable>}
    {!!syncNotice && <View style={[styles.error, styles.justify]}>
      <Text accessibilityRole="alert" style={{ color: c.red, flex: 1 }}>{syncNotice}</Text>
      <Button title="Retry Sync" tone="quiet" small loading={loading} onPress={() => void reload()} />
    </View>}
  </>
}

export function Screen({ children, compact, ...heading }: HeadingProps & { children: ReactNode; compact?: boolean }) {
  return <SafeAreaView edges={['top', 'left', 'right']} style={styles.shell}>
    <ScrollView contentContainerStyle={[styles.page, compact && { gap: 11 }]} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
      <ScreenHeading {...heading} />
      {children}
    </ScrollView>
  </SafeAreaView>
}

export function Group({ title, accessory, children }: { title?: string; accessory?: ReactNode; children: ReactNode }) {
  return <View style={styles.group}>
    {title && <View style={styles.justify}><Text accessibilityRole="header" style={styles.groupTitle}>{title}</Text>{accessory}</View>}
    {children}
  </View>
}

export function Card({ children, tone, compact }: { children: ReactNode; tone?: 'soft' | 'green' | 'red'; compact?: boolean }) {
  return <View style={[styles.card, compact && { padding: 10, gap: 7 }, tone === 'soft' && { backgroundColor: c.subtle }, tone === 'green' && { backgroundColor: c.greenBg },
    tone === 'red' && { backgroundColor: c.redBg }]}>{children}</View>
}
export function Copy({ children, muted = true }: { children: ReactNode; muted?: boolean }) {
  return <Text style={[styles.copy, !muted && { color: c.ink }]}>{children}</Text>
}
export function Heading({ children }: { children: ReactNode }) { return <Text style={styles.heading}>{children}</Text> }
export function Tag({ children, tone = 'blue' }: { children: ReactNode; tone?: 'blue' | 'green' | 'red' | 'gray' }) {
  return <Text style={[styles.tag, { color: tone === 'green' ? c.green : tone === 'red' ? c.red : tone === 'gray' ? c.muted : c.blueText,
    backgroundColor: tone === 'green' ? c.greenBg : tone === 'red' ? c.redBg : c.subtle }]}>{children}</Text>
}
export function Button({ title, onPress, disabled, tone = 'primary', loading = false, small, accessibilityLabel, testID }: {
  title: string; onPress: () => void; disabled?: boolean; loading?: boolean; tone?: 'primary' | 'secondary' | 'danger' | 'quiet'; small?: boolean; accessibilityLabel?: string; testID?: string
}) {
  const primary = tone === 'primary'
  return <Pressable onPress={onPress} testID={testID} accessibilityRole="button" accessibilityLabel={accessibilityLabel} accessibilityState={{ disabled: !!disabled || loading, busy: loading }}
    disabled={disabled || loading} style={({ pressed }) => [styles.button, primary && styles.primary,
      tone === 'secondary' && styles.secondary, tone === 'danger' && styles.danger, tone === 'quiet' && styles.quiet,
      small && { minHeight: 32, paddingVertical: 4 }, pressed && { opacity: 0.72 }, disabled && styles.disabled]}>
    {loading ? <ActivityIndicator color={primary ? c.paper : c.blue} /> :
      <Text style={[styles.buttonText, { color: disabled ? c.muted : primary ? c.paper : tone === 'danger' ? c.red : c.blueText }]}>{title}</Text>}
  </Pressable>
}
export function Row({ title, detail, onPress, trailing, accessibilityLabel }: {
  title: string; detail?: string; onPress?: () => void; trailing?: ReactNode; accessibilityLabel?: string
}) {
  const inside = <><View style={styles.flex}><Text style={styles.rowTitle}>{title}</Text>{detail !== undefined && <Copy>{detail}</Copy>}</View>
    {trailing}{onPress && trailing === undefined && <Text style={styles.chevron}>›</Text>}</>
  return onPress
    ? <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} onPress={onPress} style={styles.row}>{inside}</Pressable>
    : <View style={styles.row}>{inside}</View>
}
type Detail = { title: string; detail: string }

export function DetailPair({ left, right }: { left: Detail; right: Detail }) {
  const { fontScale } = useWindowDimensions()
  const stacked = fontScale >= 1.4
  return <View style={stacked ? undefined : styles.detailPair}>
    <View style={stacked ? undefined : styles.detailCell}><Row {...left} /></View>
    <View style={stacked ? undefined : styles.detailCell}><Row {...right} /></View>
  </View>
}

export function Field({ title, required, ...input }: TextInputProps & { title: string; required?: boolean }) {
  return <View style={{ gap: 6 }}>
    <Text style={styles.label}>{title}{required && <Text style={{ color: c.red }}> *</Text>}</Text>
    <TextInput {...input} accessibilityLabel={input.accessibilityLabel ?? title} placeholderTextColor={c.ink} style={[styles.input,
      input.multiline && { minHeight: 95, textAlignVertical: 'top' }, input.editable === false && { color: c.muted }, input.style]} />
  </View>
}
export function Segmented<T extends string>({ value, items, onChange }: {
  value: T; items: ReadonlyArray<{ value: T; label: string }>; onChange: (value: T) => void
}) {
  return <View style={styles.segmented}>{items.map(item =>
    <Pressable key={item.value} onPress={() => onChange(item.value)} accessibilityRole="button" accessibilityState={{ selected: value === item.value }}
      style={[styles.segment, item.value === value && styles.selected]}>
      <Text style={[styles.segmentText, item.value === value && { color: c.paper }]}>{item.label}</Text>
    </Pressable>)}</View>
}
export function Sheet({ title, onClose, children, header, footer, visible = true, onDismiss }: {
  title: string; onClose: () => void; children: ReactNode; header?: ReactNode; footer?: ReactNode; visible?: boolean; onDismiss?: () => void;
}) {
  const close = () => { Keyboard.dismiss(); onClose() }
  return <Modal transparent presentationStyle="overFullScreen" animationType="slide" onRequestClose={close} visible={visible} onDismiss={onDismiss}>
    <KeyboardAvoidingView style={styles.overlay} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Pressable accessibilityLabel="Dismiss sheet" style={StyleSheet.absoluteFill} onPress={close} />
      <SafeAreaView edges={['bottom']} style={styles.sheet}>
        <View style={styles.handle} />
        <View style={styles.justify}><Heading>{title}</Heading><Pressable onPress={close} accessibilityRole="button"><Text style={styles.link}>Close</Text></Pressable></View>
        {header}
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 8, paddingBottom: 4 }}>{children}</ScrollView>
        {footer}
      </SafeAreaView>
    </KeyboardAvoidingView>
  </Modal>
}
export function Pick({ title, value, placeholder = 'Choose', choices, onChange, search = false, initialLimit,
  searchPlaceholder = 'Search options', emptyMessage = 'No options found.', noMatchesMessage = 'No options found.', actions = [] }: {
  title: string; value: string; placeholder?: string; choices: ReadonlyArray<{ value: string; label: string; detail?: string }>;
  onChange: (value: string) => void; search?: boolean; initialLimit?: number;
  searchPlaceholder?: string; emptyMessage?: string; noMatchesMessage?: string;
  actions?: ReadonlyArray<{ title: string; onPress: () => void; disabled?: boolean }>;
}) {
  const [open, setOpen] = useState(false)
  const [term, setTerm] = useState('')
  const afterDismiss = useRef<(() => void) | null>(null)
  const normalized = term.trim().toLowerCase()
  const initialChoices = !normalized && initialLimit !== undefined ? choices.slice(0, initialLimit) : choices
  const filtered = initialChoices.filter(option => searchMatches(normalized, option.label + ' ' + (option.detail ?? '') + ' ' + option.value))
    .sort((a, b) => Number(b.value.toLowerCase() === normalized) - Number(a.value.toLowerCase() === normalized))
  const chosen = choices.find(option => option.value === value)
  const activate = (action: () => void) => {
    if (afterDismiss.current) return
    Keyboard.dismiss()
    if (Platform.OS === 'ios') afterDismiss.current = action
    setOpen(false)
    if (Platform.OS !== 'ios') action()
  }
  return <>
    <View style={{ gap: 6 }}><Text style={styles.label}>{title}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={title + ': ' + (chosen?.label ?? placeholder)} onPress={() => { setTerm(''); setOpen(true) }} style={styles.selector}>
        <Text style={styles.selectorText}>{chosen?.label ?? placeholder}</Text><Text style={styles.link}>⌄</Text>
      </Pressable>
    </View>
    {(open || afterDismiss.current !== null) && <Sheet title={title} visible={open} onClose={() => setOpen(false)}
      onDismiss={() => {
        const action = afterDismiss.current
        afterDismiss.current = null
        action?.()
      }}
      header={search && choices.length > 0 ? <Field title="Search" placeholder={searchPlaceholder} value={term} onChangeText={setTerm}
        autoCorrect={false} autoCapitalize="none" returnKeyType="search" /> : undefined}>
      {filtered.map(option => <Row key={option.value} title={option.label} detail={option.detail}
        onPress={() => { Keyboard.dismiss(); onChange(option.value); setOpen(false) }}
        trailing={<Text style={[styles.link, value !== option.value && { color: c.muted }]}>{value === option.value ? '●' : '○'}</Text>} />)}
      {!filtered.length && <Copy>{choices.length ? noMatchesMessage : emptyMessage}</Copy>}
      {actions.map(action => <Button key={action.title} title={action.title} tone="secondary" disabled={action.disabled} onPress={() => activate(action.onPress)} />)}
    </Sheet>}
  </>
}
export function CheckRow({ title, selected, onPress }: { title: string; selected: boolean; onPress: () => void }) {
  return <Pressable style={styles.row} onPress={onPress} accessibilityRole="checkbox" accessibilityState={{ checked: selected }}>
    <Text style={[styles.rowTitle, styles.flex]}>{title}</Text><Text style={styles.link}>{selected ? '☑' : '☐'}</Text>
  </Pressable>
}

export function DayField({ title, value, onChange }: { title: string; value: string; onChange: (value: string) => void }) {
  const [open, setOpen] = useState(false)
  if (Platform.OS === 'web') return <Field title={title} placeholder="YYYY-MM-DD" value={value} onChangeText={onChange} />
  const handle = (_: DateTimePickerEvent, date?: Date) => {
    if (!date) return
    const text = [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-')
    onChange(text)
  }
  return <><Row title={title} detail={value || 'Select date'} onPress={() => setOpen(!open)} />
    {open && <View style={{ gap: 6 }}>
      <DateTimePicker mode="date" display="inline" value={value ? new Date(value + 'T12:00:00') : new Date()} onChange={handle} />
      <View style={styles.inline}>
        {value && <Button title="Clear Date" tone="quiet" onPress={() => { onChange(''); setOpen(false) }} />}
        <Button title="Done" tone="secondary" onPress={() => setOpen(false)} />
      </View>
    </View>}</>
}

export function confirm(title: string, detail: string, action: string, onConfirm: () => void) {
  if (Platform.OS === 'web') {
    if (globalThis.confirm(title + '\n\n' + detail)) onConfirm()
  } else Alert.alert(title, detail, [{ text: 'Cancel', style: 'cancel' }, { text: action, style: 'destructive', onPress: onConfirm }])
}

export function Empty({ title, detail, action }: { title: string; detail: string; action?: ReactNode }) {
  return <Card><View style={styles.empty}><Heading>{title}</Heading><Copy>{detail}</Copy>{action}</View></Card>
}
export function Warning({ lines }: { lines: string[] }) {
  return lines.length ? <Text accessibilityRole="alert" style={styles.warning}>⚠  {lines.join('\n      ')}</Text> : null
}
export const styles = StyleSheet.create({
  shell: { flex: 1, backgroundColor: c.bg },
  page: { paddingHorizontal: 18, paddingTop: 14, paddingBottom: 36, gap: 16, maxWidth: 620, width: '100%', alignSelf: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  back: { minHeight: 36, alignSelf: 'flex-start', justifyContent: 'center' },
  title: { color: c.ink, fontSize: 34, fontWeight: '800', letterSpacing: -1, flexShrink: 1 },
  heading: { color: c.ink, fontSize: 20, fontWeight: '700', letterSpacing: -0.35 },
  group: { gap: 10 },
  groupTitle: { color: c.ink, fontSize: 20, fontWeight: '700', letterSpacing: -0.3, flexShrink: 1 },
  flex: { flex: 1 },
  justify: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  card: { padding: 14, gap: 10, borderRadius: 15, backgroundColor: c.paper, borderWidth: 1, borderColor: c.border },
  label: { color: c.ink, fontSize: 14, fontWeight: '700' },
  row: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, paddingHorizontal: 11 },
  detailPair: { flexDirection: 'row', gap: 8 },
  detailCell: { flex: 1, minWidth: 0 },
  rowTitle: { color: c.ink, fontSize: 16, fontWeight: '600' },
  copy: { color: c.muted, fontSize: 14, lineHeight: 20 },
  input: { minHeight: 44, backgroundColor: '#F7F9FD', color: c.ink, borderWidth: 1, borderColor: c.border, borderRadius: 10,
    fontSize: 16, paddingHorizontal: 11, paddingVertical: 9, minWidth: 0 },
  selector: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8,
    minHeight: 44, paddingHorizontal: 11, borderRadius: 10, borderWidth: 1, borderColor: c.border, backgroundColor: '#F7F9FD' },
  selectorText: { color: c.ink, fontSize: 16, flexShrink: 1 },
  tag: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 7, fontSize: 12, fontWeight: '700', overflow: 'hidden' },
  button: { minHeight: 46, borderRadius: 11, paddingHorizontal: 12, paddingVertical: 8, alignItems: 'center', justifyContent: 'center' },
  primary: { backgroundColor: c.blue },
  secondary: { borderWidth: 1, borderColor: c.blue, backgroundColor: c.paper },
  danger: { backgroundColor: c.redBg },
  quiet: { backgroundColor: 'transparent' },
  disabled: { backgroundColor: c.disabled, borderColor: c.disabled },
  buttonText: { fontSize: 15, fontWeight: '700', textAlign: 'center' },
  link: { color: c.blueText, fontWeight: '700', fontSize: 16 },
  chevron: { color: c.muted, fontSize: 23 },
  segmented: { backgroundColor: c.subtle, borderRadius: 11, padding: 3, flexDirection: 'row', gap: 3 },
  segment: { flex: 1, minHeight: 38, justifyContent: 'center', alignItems: 'center', borderRadius: 8, paddingHorizontal: 2 },
  selected: { backgroundColor: c.blue },
  segmentText: { color: c.ink, textAlign: 'center', fontWeight: '600', fontSize: 13 },
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: '#10152768' },
  sheet: { backgroundColor: c.paper, borderTopStartRadius: 23, borderTopEndRadius: 23, maxHeight: '86%', minHeight: 210,
    paddingHorizontal: 20, paddingTop: 10, paddingBottom: 12, gap: 12 },
  handle: { height: 4, width: 40, backgroundColor: c.border, alignSelf: 'center', borderRadius: 6 },
  empty: { paddingVertical: 12, gap: 10, alignItems: 'stretch' },
  warning: { color: c.amber, fontSize: 13, lineHeight: 18 },
  error: { borderRadius: 10, padding: 12, backgroundColor: c.redBg },
})

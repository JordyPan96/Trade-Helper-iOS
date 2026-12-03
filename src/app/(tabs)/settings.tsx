import { useRouter } from 'expo-router'
import { Pressable, Text } from 'react-native'
import { colors as c } from '@/ui/theme'
import { useJournal } from '@/data/useJournal'
import { Card, Group, Row, Screen, confirm } from '@/ui/primitives'

const groups = [
  { title: 'Account', entries: [{ name: 'Profile', path: 'profile' }] },
  { title: 'Trading', entries: [{ name: 'Position Sizing', path: 'sizing' }] },
  { title: 'Data', entries: [{ name: 'Export Trade History', path: 'export' }] },
  { title: 'Support', entries: [{ name: 'Contact Support', path: 'support' }, { name: 'Privacy Policy', path: 'privacy' }] },
] as const

export default function Settings() {
  const router = useRouter()
  const state = useJournal()
  return <Screen title="Settings">
    {groups.map(group => <Group title={group.title} key={group.title}><Card>
      {group.entries.map(item => <Row key={item.path} title={item.name}
        detail={item.path === 'sizing' && state.journal ? state.journal.account.lotStep + ' lots' : undefined}
        onPress={() => router.push({ pathname: '/settings/[page]', params: { page: item.path } })} />)}
    </Card></Group>)}
    <Pressable accessibilityRole="button" disabled={state.busy} style={{ borderWidth: 1, borderColor: c.border,
      minHeight: 46, borderRadius: 10, alignItems: 'center', justifyContent: 'center' }}
      onPress={() => confirm('Log Out?', 'Are you sure you want to log out?', 'Log Out', () => void state.logout())}>
      <Text style={{ color: c.red, fontSize: 16, fontWeight: '600' }}>Log Out</Text>
    </Pressable>
    <Pressable accessibilityRole="button" disabled={state.busy} style={{ minHeight: 44, alignItems: 'center', justifyContent: 'center' }}
      onPress={() => confirm('Delete Account?',
        'Are you sure you want to delete your account? Your trade records and screenshots will be permanently deleted.',
        'Delete Account', () => void state.removeAccount())}>
      <Text style={{ color: c.red, fontSize: 14, fontWeight: '600' }}>Delete Account</Text>
    </Pressable>
  </Screen>
}

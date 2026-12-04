import { Redirect, Tabs } from 'expo-router'
import { ActivityIndicator, Platform, View } from 'react-native'
import { useJournal } from '@/data/useJournal'
import { TabIcon } from '@/ui/Icons'
import { colors as c } from '@/ui/theme'

const tabs = [
  { name: 'index', label: 'Overview', icon: 'overview' }, { name: 'trades', label: 'Trades', icon: 'trades' },
  { name: 'strategies', label: 'Strategies', icon: 'strategies' }, { name: 'markets', label: 'Markets', icon: 'markets' },
  { name: 'settings', label: 'Settings', icon: 'settings' },
] as const

export default function TabsLayout() {
  const state = useJournal()
  if (state.loading && !state.journal) return <View style={{ flex: 1, justifyContent: 'center' }}><ActivityIndicator color={c.blue} /></View>
  if (!state.journal) return <Redirect href="/sign-in" />
  return <Tabs screenOptions={{ headerShown: false, tabBarActiveTintColor: c.blue, tabBarInactiveTintColor: c.ink,
    tabBarHideOnKeyboard: true,
    tabBarStyle: { backgroundColor: c.paper, borderTopColor: c.border, ...(Platform.OS === 'web' ? { height: 56 } : {}) },
    tabBarLabelStyle: { fontSize: 10, fontWeight: '600' }, sceneStyle: { backgroundColor: c.bg } }}>
    {tabs.map(tab => <Tabs.Screen key={tab.name} name={tab.name} options={{ title: tab.label, tabBarButtonTestID: 'tab-' + tab.name,
      tabBarIcon: ({ color, size }) => <TabIcon name={tab.icon} color={typeof color === 'string' ? color : c.ink} size={size} /> }} />)}
  </Tabs>
}

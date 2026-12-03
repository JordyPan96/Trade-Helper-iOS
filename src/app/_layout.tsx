import { Stack } from 'expo-router'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { StatusBar } from 'expo-status-bar'
import { JournalProvider } from '@/data/useJournal'
import { colors as c } from '@/ui/theme'

export default function Root() {
  return <GestureHandlerRootView style={{ flex: 1 }}><JournalProvider>
    <StatusBar style="dark" />
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.bg } }} />
  </JournalProvider></GestureHandlerRootView>
}

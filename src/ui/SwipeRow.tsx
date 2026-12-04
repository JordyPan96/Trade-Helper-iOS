import type { ReactNode } from 'react'
import { Pressable, Text, View } from 'react-native'
import Swipeable from 'react-native-gesture-handler/ReanimatedSwipeable'
import { colors as c } from './theme'

export function SwipeRow({ children, remove, framed = true, disabled = false }: {
  children: ReactNode; remove: () => void; framed?: boolean; disabled?: boolean;
}) {
  return <Swipeable overshootRight={false} containerStyle={{ borderRadius: 13 }} childrenContainerStyle={{ backgroundColor: c.bg }}
    renderRightActions={(_progress, _translation, controls) =>
    <Pressable accessibilityRole="button" disabled={disabled} style={{ alignItems: 'center', justifyContent: 'center',
      backgroundColor: c.red, width: 82, borderRadius: 12, marginLeft: 6 }}
      onPress={() => { controls.close(); remove() }}>
      <Text style={{ color: c.paper, fontWeight: '700' }}>Delete</Text>
    </Pressable>}>
    {framed ? <View style={{ borderRadius: 13, overflow: 'hidden', backgroundColor: c.paper, borderWidth: 1, borderColor: c.border }}>{children}</View> : children}
  </Swipeable>
}

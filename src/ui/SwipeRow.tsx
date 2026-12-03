import type { ReactNode } from 'react'
import { Pressable, Text, View } from 'react-native'
import Swipeable from 'react-native-gesture-handler/ReanimatedSwipeable'
import { colors as c } from './theme'

export function SwipeRow({ children, remove }: { children: ReactNode; remove: () => void }) {
  return <Swipeable overshootRight={false} containerStyle={{ borderRadius: 13 }} childrenContainerStyle={{ backgroundColor: c.bg }}
    renderRightActions={(_progress, _translation, controls) =>
    <Pressable accessibilityRole="button" style={{ alignItems: 'center', justifyContent: 'center',
      backgroundColor: c.red, width: 82, borderRadius: 12, marginLeft: 6 }}
      onPress={() => { controls.close(); remove() }}>
      <Text style={{ color: c.paper, fontWeight: '700' }}>Delete</Text>
    </Pressable>}>
    <View style={{ borderRadius: 13, overflow: 'hidden', backgroundColor: c.paper, borderWidth: 1, borderColor: c.border }}>{children}</View>
  </Swipeable>
}

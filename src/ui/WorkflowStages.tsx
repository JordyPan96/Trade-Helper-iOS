import { useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import Svg, { Circle, Path } from 'react-native-svg'
import { stages, stageLabels, type Stage } from '@/domain/types'
import { colors as c } from './theme'

type StageState = 'Current' | 'Completed' | 'Ready' | 'Locked'
type Props = { current: Stage } & (
  | { mode: 'filter'; count: (stage: Stage) => number; onSelect: (stage: Stage) => void }
  | { mode: 'progress'; canAdvance: boolean }
)

const captions: Record<Stage, string> = {
  idea: 'Idea',
  conditions_met: 'Conditions\nMet',
  order_placed: 'Order\nPlaced',
  in_trade: 'In\nTrade',
}

function StageIcon({ state }: { state: StageState }) {
  return <Svg width={18} height={18} viewBox="0 0 20 20" fill="none">
    {state === 'Current' && <Circle cx={10} cy={10} r={7} fill={c.blue} />}
    {state === 'Ready' && <Circle cx={10} cy={10} r={6} stroke={c.blue} strokeWidth={1.6} />}
    {state === 'Completed' && <Path d="M4 10l4 4 8-8" stroke={c.green} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />}
    {state === 'Locked' && <Path d="M7 9V6a3 3 0 0 1 6 0v3M6 9h8a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-6a1 1 0 0 1 1-1Z"
      stroke={c.muted} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" />}
  </Svg>
}

function arrowBounds(index: number, width: number, height: number, endArrow: boolean) {
  const cell = width / stages.length
  const tip = 9
  const first = index === 0
  const last = index === stages.length - 1
  const left = first ? 0 : cell * index - tip / 2 + 1
  const right = last ? width - (endArrow ? tip : 0) : cell * (index + 1) - tip / 2 - 1
  return `M${left} 0H${right}L${right + (last && !endArrow ? 0 : tip)} ${height / 2}L${right} ${height}H${left}L${left + (first ? 0 : tip)} ${height / 2}Z`
}

export function WorkflowStages(props: Props) {
  const [size, setSize] = useState({ width: 0, height: 0 })
  const currentIndex = stages.indexOf(props.current)
  const steps = stages.map((stage, index) => {
    const selected = index === currentIndex
    const state: StageState = selected ? 'Current' : index < currentIndex ? 'Completed' :
      index === currentIndex + 1 && props.mode === 'progress' && props.canAdvance ? 'Ready' : 'Locked'
    const background = props.mode === 'filter' ? (selected ? c.blue : c.subtle) :
      selected ? '#D9E6FF' : state === 'Completed' ? c.greenBg : c.subtle
    return { stage, selected, state, background }
  })
  return <View style={styles.strip} onLayout={({ nativeEvent: { layout: { width, height } } }) => {
    setSize(previous => previous.width === width && previous.height === height ? previous : { width, height })
  }}>
    {size.width > 0 && size.height > 0 && <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg width={size.width} height={size.height}>
        {steps.map(({ stage, background }, index) =>
          <Path key={stage} d={arrowBounds(index, size.width, size.height, props.mode === 'filter')} fill={background} />)}
      </Svg>
    </View>}
    {steps.map(({ stage, selected, state }) => props.mode === 'filter' ?
      <Pressable key={stage} accessibilityRole="button" accessibilityLabel={stageLabels[stage] + ' (' + props.count(stage) + ')'}
        accessibilityState={{ selected }} onPress={() => props.onSelect(stage)} style={[styles.cell, styles.filter]}>
        <Text style={[styles.label, selected && styles.selectedFilter]}>{captions[stage]} ({props.count(stage)})</Text>
      </Pressable> :
      <View key={stage} accessible accessibilityLabel={stageLabels[stage] + ', ' + state} style={[styles.cell, styles.progress]}>
        <StageIcon state={state} />
        <Text style={[styles.label, selected && styles.selectedStage]}>{captions[stage]}</Text>
      </View>)}
  </View>
}

const styles = StyleSheet.create({
  strip: { flexDirection: 'row', borderRadius: 10, overflow: 'hidden' },
  cell: { flex: 1, minWidth: 0, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 7, paddingVertical: 7 },
  filter: { minHeight: 48 },
  progress: { minHeight: 65, gap: 3 },
  label: { color: c.ink, textAlign: 'center', fontSize: 11, fontWeight: '600' },
  selectedFilter: { color: c.paper, fontWeight: '700' },
  selectedStage: { fontWeight: '800' },
})

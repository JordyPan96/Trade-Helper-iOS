import { View } from 'react-native'
import Svg, { Line, Path, Text } from 'react-native-svg'
import type { PerformancePoint } from '@/domain/performance'
import { Copy } from './primitives'
import { colors as c } from './theme'

const numbers = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 2 })
const dates = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', timeZone: 'UTC' })
const datedYears = new Intl.DateTimeFormat('en', { month: 'short', year: 'numeric', timeZone: 'UTC' })
const left = 44
const right = 314
const top = 10
const bottom = 128

function axisRange(points: PerformancePoint[]) {
  let min = 0
  let max = 0
  for (const point of points) {
    min = Math.min(min, point.net)
    max = Math.max(max, point.net)
  }
  const roughStep = (max - min || 4) / 4
  const magnitude = 10 ** Math.floor(Math.log10(roughStep))
  const step = ([1, 2, 2.5, 5, 10].find(value => value * magnitude >= roughStep) ?? 10) * magnitude
  const first = Math.floor(min / step)
  const last = Math.max(first + 1, Math.ceil(max / step))
  const ticks = Array.from({ length: last - first + 1 }, (_, index) => (first + index) * step)
  return { ticks, low: ticks[0], high: ticks[ticks.length - 1] }
}

function pointsToDraw(points: PerformancePoint[]) {
  const bucketSize = Math.max(1, Math.ceil(points.length / 180))
  if (bucketSize === 1) return points
  const sampled: PerformancePoint[] = []
  for (let start = 0; start < points.length; start += bucketSize) {
    const end = Math.min(start + bucketSize, points.length) - 1
    let low = start
    let high = start
    for (let index = start + 1; index <= end; index++) {
      if (points[index].net < points[low].net) low = index
      if (points[index].net > points[high].net) high = index
    }
    for (const index of new Set([start, Math.min(low, high), Math.max(low, high), end])) sampled.push(points[index])
  }
  return sampled
}

export function PerformanceChart({ points, from, to }: { points: PerformancePoint[]; from: string; to: string }) {
  if (!points.length) return <View style={{ height: 112, justifyContent: 'center', alignItems: 'center', backgroundColor: c.bg, borderRadius: 10 }}>
    <Copy>No closed trades in this period.</Copy>
  </View>

  const { ticks, low, high } = axisRange(points)
  const x = (elapsed: number) => left + elapsed * (right - left)
  const y = (net: number) => bottom - (net - low) / (high - low) * (bottom - top)
  const zero = y(0).toFixed(2)
  const line = 'M' + left + ' ' + zero + pointsToDraw(points).map(point =>
    'H' + x(point.elapsed).toFixed(2) + 'V' + y(point.net).toFixed(2)).join('') + 'H' + right
  const formatDate = from.slice(0, 4) === to.slice(0, 4) ? dates : datedYears
  const start = Date.parse(from)
  const end = Date.parse(to)
  const startLabel = formatDate.format(start)
  const endLabel = formatDate.format(end)
  const middleLabel = end - start >= 7 * 86_400_000 ? formatDate.format((start + end) / 2) : ''
  return <Svg width="100%" height={145} viewBox="0 0 320 151" preserveAspectRatio="none"
    accessibilityRole="image" accessibilityLabel="Cumulative net profit and loss chart">
    {ticks.map(tick => <Line key={tick} x1={left} x2={right} y1={y(tick)} y2={y(tick)} stroke={c.border} />)}
    <Path d={line + 'V' + zero + 'H' + left + 'Z'} fill="#E7EFFF" />
    <Line x1={left} x2={right} y1={zero} y2={zero} stroke="#A6B9DA" strokeDasharray="4 4" />
    <Path d={line} stroke={c.blue} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
    {ticks.map(tick => <Text key={tick} x={left - 5} y={y(tick) + 3} textAnchor="end" fontSize={10}
      fontFamily="Arial" fill={c.muted}>{numbers.format(tick)}</Text>)}
    {startLabel !== endLabel && <Text x={left} y={147} fontFamily="Arial" fontSize={10} fill={c.muted}>{startLabel}</Text>}
    {middleLabel && middleLabel !== startLabel && middleLabel !== endLabel &&
      <Text x={x(0.5)} y={147} textAnchor="middle" fontFamily="Arial" fontSize={10} fill={c.muted}>{middleLabel}</Text>}
    <Text x={right} y={147} textAnchor="end" fontFamily="Arial" fontSize={10} fill={c.muted}>{endLabel}</Text>
  </Svg>
}

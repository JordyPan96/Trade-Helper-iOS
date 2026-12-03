import Svg, { Path } from 'react-native-svg'

const paths = {
  overview: 'M3 20V13h4v7H3Zm7 0V8h4v12h-4Zm7 0V3h4v17h-4Z',
  trades: 'M7 5h14M7 12h14M7 19h14M3 5h.01M3 12h.01M3 19h.01',
  strategies: 'm12 3 9 5-9 5-9-5 9-5Zm-9 9 9 5 9-5M3 16l9 5 9-5',
  markets: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM3 12h18M12 3a15 15 0 0 1 0 18 15 15 0 0 1 0-18Z',
  settings: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Zm-1-5h2l.5 2.1 1.7.7 1.9-1.1 1.4 1.4-1.1 1.9.7 1.7 2.1.5v2l-2.1.5-.7 1.7 1.1 1.9-1.4 1.4-1.9-1.1-1.7.7-.5 2.1h-2l-.5-2.1-1.7-.7-1.9 1.1-1.4-1.4 1.1-1.9-.7-1.7-2.1-.5v-2l2.1-.5.7-1.7-1.1-1.9 1.4-1.4 1.9 1.1 1.7-.7.5-2.1Z',
}
export function TabIcon({ name, color, size }: { name: keyof typeof paths; color: string; size: number }) {
  return <Svg width={size} height={size} viewBox="0 0 24 24" fill="none"><Path d={paths[name]} stroke={color} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></Svg>
}

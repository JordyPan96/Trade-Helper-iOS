import { useEffect, useState } from 'react'
import { AppState } from 'react-native'
import { localDay } from '@/domain/rules'

function resetDate(now: Date, timeZone: string) {
  const [year, month] = localDay(now, timeZone).split('-').map(Number)
  return new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 10)
}

export function useMonthReset(timeZone = 'UTC') {
  const [date, setDate] = useState(() => resetDate(new Date(), timeZone))
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    const refresh = () => {
      clearTimeout(timer)
      const now = new Date()
      setDate(resetDate(now, timeZone))
      timer = setTimeout(refresh, 60_000 - now.getTime() % 60_000)
    }
    refresh()
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') refresh()
    })
    return () => {
      clearTimeout(timer)
      subscription.remove()
    }
  }, [timeZone])
  return date
}

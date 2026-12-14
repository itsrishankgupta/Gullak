import { useEffect, useState } from 'react'

// a clock that ticks, so countdowns and "unlocked" switch over on time without a refresh
export function useNow(everyMs = 10_000) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), everyMs)
    return () => clearInterval(id)
  }, [everyMs])
  return now
}

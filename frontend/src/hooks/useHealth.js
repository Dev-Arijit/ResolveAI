import { useState, useEffect } from 'react'
import { getHealth } from '../services/api'

export function useHealth() {
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState({ loading: true })
  useEffect(() => {
    const controller = new AbortController()
    getHealth(controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setResult({ data })
      })
      .catch(() => {
        if (!controller.signal.aborted) setResult({ error: true })
      })
    return () => controller.abort()
  }, [attempt])
  function refresh() {
    setResult({ loading: true })
    setAttempt((count) => count + 1)
  }
  return { ...result, refresh }
}

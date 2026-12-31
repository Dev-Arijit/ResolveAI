import { useEffect, useState } from 'react'
import { EMPLOYEE, AGENT } from '../../../shared/roles'
import { api, message } from '../services/api'

// Each authorized directory response includes the full count, independent of page size.
export function useDirectory() {
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState({})
  useEffect(() => {
    const controller = new AbortController()
    async function list(params) {
      const response = await api.get('/users', { params, signal: controller.signal })
      return response.data.data
    }
    Promise.all([list({}), list({ role: EMPLOYEE, status: 'Active' }), list({ role: AGENT })])
      .then(([all, employees, agents]) => {
        if (!controller.signal.aborted)
          setResult({
            counts: [all.total, employees.total, agents.total],
            recent: all.items.slice(0, 5),
          })
      })
      .catch((err) => {
        if (!controller.signal.aborted) setResult({ error: message(err) })
      })
    return () => controller.abort()
  }, [attempt])
  return {
    ...result,
    retry() {
      setResult({})
      setAttempt((value) => value + 1)
    },
  }
}

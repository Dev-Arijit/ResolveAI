import { useEffect, useState } from 'react'
import { api, message } from '../services/api'

export function useDocuments(path) {
  const [result, setResult] = useState({})
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (!path) return
    let controller
    function load() {
      controller?.abort()
      controller = new AbortController()
      const { signal } = controller
      api
        .get('/documents' + path, { signal })
        .then((res) => {
          if (!signal.aborted) setResult({ path, data: res.data.data })
        })
        .catch((error) => {
          if (!signal.aborted) setResult({ path, error: message(error) })
        })
    }
    const start = setTimeout(load, 150)
    const timer = setInterval(() => {
      if (!document.hidden) load()
    }, 30000)
    window.addEventListener('focus', load)
    window.addEventListener('documents-changed', load)
    return () => {
      clearTimeout(start)
      clearInterval(timer)
      controller?.abort()
      window.removeEventListener('focus', load)
      window.removeEventListener('documents-changed', load)
    }
  }, [path, attempt])
  return { ...(path === result.path ? result : {}), retry: () => setAttempt((n) => n + 1) }
}

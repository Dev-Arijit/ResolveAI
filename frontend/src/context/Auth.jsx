import { createContext, useContext, useEffect, useState } from 'react'
import { api, message } from '../services/api'

const Auth = createContext(null)
export function useAuth() {
  return useContext(Auth)
}
export function AuthProvider({ children }) {
  const [user, setUser] = useState()
  const [error, setError] = useState('')
  useEffect(() => {
    let live = true
    const id = api.interceptors.response.use(
      (res) => res,
      (err) => {
        if (err.response?.status === 401 && err.config.url !== '/auth/login') setUser(null)
        return Promise.reject(err)
      },
    )
    async function restore() {
      try {
        const res = await api.get('/auth/me')
        if (live) {
          setUser(res.data.data.user)
          setError('')
        }
      } catch (err) {
        if (live && err.response?.status !== 401) setError(message(err))
      }
    }
    restore()
    window.addEventListener('focus', restore)
    return () => {
      live = false
      api.interceptors.response.eject(id)
      window.removeEventListener('focus', restore)
    }
  }, [])
  async function logout() {
    await api.post('/auth/logout', {})
    setUser(null)
  }
  if (user === undefined)
    return (
      <main className="text-center" role="status">
        {error || 'Restoring your session…'}
        {error && (
          <button className="btn mx-auto" onClick={() => location.reload()}>
            Try again
          </button>
        )}
      </main>
    )
  return <Auth.Provider value={{ user, setUser, logout }}>{children}</Auth.Provider>
}

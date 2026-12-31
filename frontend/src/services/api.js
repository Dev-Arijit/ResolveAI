import axios from 'axios'
export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:4000/api',
  timeout: 10000,
  withCredentials: true,
  headers: { 'X-ResolveAI': '1' },
})
export function message(error) {
  return (
    error.response?.data?.error?.message ||
    'Could not reach ResolveAI. Check your connection and try again.'
  )
}
export async function getHealth(signal) {
  const { data } = await api.get('/health', { signal })
  if (
    !data.success ||
    data.data?.status !== 'online' ||
    !Number.isFinite(Date.parse(data.data.timestamp))
  )
    throw new Error('Invalid health response')
  return data.data
}

import axios from 'axios'
const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:4000/api',
  timeout: 5000,
})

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

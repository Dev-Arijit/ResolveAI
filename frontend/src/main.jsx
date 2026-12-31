import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Routes, Route, Navigate, Link } from 'react-router-dom'
import Workspace from './layouts/Workspace'
import Overview from './pages/Overview'
import Preview from './pages/Preview'
import SignIn from './pages/SignIn'
import Users from './pages/Users'
import { Profile, ChangePassword } from './pages/Profile'
import { homes, modules, navigation, previews, ticketPages } from './modules'
import { AuthProvider, useAuth } from './context/Auth'
import { ADMIN } from '../../shared/roles'
import '@fontsource-variable/inter/index.css'
import './styles.css'
import './account.css'
import './tickets.css'
import Tickets, { CreateTicket } from './pages/Tickets'
import TicketDetail from './pages/TicketDetail'

function Missing({ home }) {
  return (
    <section className="card account">
      <h1>Page not found</h1>
      <p>This address doesn’t match a ResolveAI page.</p>
      <Link className="btn" to={home}>
        {home === '/login' ? 'Back to sign in' : 'Back to overview'}
      </Link>
    </section>
  )
}
function App() {
  const { user } = useAuth()
  if (!user)
    return (
      <Routes>
        <Route path="/register" element={<SignIn register />} />
        <Route path="/login" element={<SignIn />} />
        {['/', ...Object.values(homes), ...modules.map((item) => item.path)].map((path) => (
          <Route path={path} key={path} element={<Navigate to="/login" replace />} />
        ))}
        <Route
          path="*"
          element={
            <main>
              <Missing home="/login" />
            </main>
          }
        />
      </Routes>
    )
  const home = homes[user.role]
  const denied = <Navigate to="/unauthorized" replace />
  return (
    <Routes>
      <Route element={<Workspace key={user.id} />}>
        {Object.values(homes).map((path) => (
          <Route key={path} path={path} element={path === home ? <Overview /> : denied} />
        ))}
        <Route path="/users" element={user.role === ADMIN ? <Users /> : denied} />
        <Route path="/profile" element={<Profile />} />
        <Route path="/password" element={<ChangePassword />} />
        <Route
          path="/unauthorized"
          element={
            <section className="card account">
              <h1>Access denied</h1>
              <p>Your role doesn’t have access to this page.</p>
              <Link className="btn" to={home}>
                Back to overview
              </Link>
            </section>
          }
        />
        <Route path="/tickets/new" element={<CreateTicket />} />
        <Route path="/tickets/:number" element={<TicketDetail />} />
        {ticketPages.map((item) => (
          <Route
            key={item.path}
            path={item.path}
            element={navigation(user.role).includes(item) ? <Tickets item={item} /> : denied}
          />
        ))}
        {previews.map((item) => (
          <Route
            path={item.path}
            key={item.path}
            element={navigation(user.role).includes(item) ? <Preview item={item} /> : denied}
          />
        ))}
        {['/', '/register', '/login'].map((path) => (
          <Route path={path} key={path} element={<Navigate replace to={home} />} />
        ))}
        <Route path="*" element={<Missing home={home} />} />
      </Route>
    </Routes>
  )
}
createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <App />
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>,
)

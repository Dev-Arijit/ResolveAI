import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import Workspace from './layouts/Workspace'
import Overview from './pages/Overview'
import Preview from './pages/Preview'
import { modules } from './modules'
import '@fontsource-variable/inter/index.css'
import './styles.css'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <Routes>
        <Route element={<Workspace />}>
          <Route index element={<Overview />} />
          {modules.map((item) => (
            <Route path={item.path} key={item.path} element={<Preview item={item} />} />
          ))}
          <Route path="*" element={<Navigate replace to="/" />} />
        </Route>
      </Routes>
    </BrowserRouter>
  </StrictMode>,
)

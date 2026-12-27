import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { applySettings } from './shell/settings'
import './styles.css'

applySettings() // before the first drawing, so that nothing flashes

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

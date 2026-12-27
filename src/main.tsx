import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/merriweather/latin-400.css'
import '@fontsource/merriweather/latin-400-italic.css'
import '@fontsource/merriweather/latin-700.css'
import '@fontsource/playfair-display/latin-700.css'
import './index.css'
import App from './App.tsx'
import { startAppearance } from './ui/appearance.ts'
import { startUpdates } from './ui/app-update.ts'

startAppearance()
startUpdates()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

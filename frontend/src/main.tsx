import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import { ErrorBoundary } from './components/common/ErrorBoundary'
import { getApiToken, initClientContext } from './audio/clientRole'
// Self-hosted fonts (was: Google Fonts CDN) - the UI must look the same
// with no internet connection. Weight css files include Cyrillic subsets.
import '@fontsource/cinzel/500.css'
import '@fontsource/cinzel/700.css'
import '@fontsource/cinzel/900.css'
import '@fontsource/inter/300.css'
import '@fontsource/inter/400.css'
import '@fontsource/inter/500.css'
import '@fontsource/inter/600.css'
import '@fontsource/inter/700.css'
// Combat tracker theme fonts (eldritch/parchment use Crimson Pro,
// cyberpunk uses Rajdhani).
import '@fontsource/crimson-pro/400.css'
import '@fontsource/crimson-pro/600.css'
import '@fontsource/crimson-pro/700.css'
import '@fontsource/rajdhani/500.css'
import '@fontsource/rajdhani/600.css'
import '@fontsource/rajdhani/700.css'
import './index.css'

initClientContext()

// Vite serves the entry document itself. Obtain the backend's HttpOnly
// cookie using this tab's token before mounting any REST/audio clients.
if (import.meta.env.DEV && getApiToken()) {
  await fetch('/api/info', { headers: { 'X-RPG-Token': getApiToken() } })
    .catch(() => console.warn('Сервер GM Studio пока недоступен'))
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>,
)

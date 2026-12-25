import React from 'react'
import ReactDOM from 'react-dom/client'
import '@fontsource-variable/dm-sans'
import '@fontsource-variable/inter'
import '@fontsource-variable/space-grotesk'
import '@fontsource-variable/manrope'
import '@fontsource-variable/outfit'
import '@fontsource-variable/jetbrains-mono'
import '@fontsource-variable/roboto-slab'
import '@fontsource/press-start-2p'
import './styles/global.css'
import './styles/launcher-polish.css'
import './styles/tailwind.css'
import './styles/select.css'
import { App } from './App'

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
)

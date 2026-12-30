import React from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import '@fontsource/montserrat-alternates/latin-400.css'
import '@fontsource/montserrat-alternates/cyrillic-400.css'
import '@fontsource/montserrat-alternates/latin-500.css'
import '@fontsource/montserrat-alternates/cyrillic-500.css'
import '@fontsource/montserrat-alternates/latin-600.css'
import '@fontsource/montserrat-alternates/cyrillic-600.css'
import '@fontsource/montserrat-alternates/latin-700.css'
import '@fontsource/montserrat-alternates/cyrillic-700.css'
import './styles.css'

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)

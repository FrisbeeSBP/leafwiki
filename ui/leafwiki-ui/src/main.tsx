import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.tsx'
import './index.css'
import { isSSRPreview } from './lib/ssrPreview'

import '@fontsource-variable/inter'
import '@fontsource-variable/geologica'

const root = document.getElementById('root')!

if (!isSSRPreview(window.location.search, root)) {
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
}

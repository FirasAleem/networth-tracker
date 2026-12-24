import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import '@fontsource-variable/inter'
import './index.css'
import { tidyCopy } from './lib/format'

document.addEventListener('copy', e => {
  const text = window.getSelection()?.toString() || ''
  const tidy = tidyCopy(text)
  if (tidy === text) return
  e.clipboardData.setData('text/plain', tidy)
  e.preventDefault()
})

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
)

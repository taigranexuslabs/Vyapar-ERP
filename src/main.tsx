import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import GreetingPreloader from './components/ui/components-preloaders-greetings'
import './index.css'

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <GreetingPreloader intervalMs={650} />
    <App />
  </React.StrictMode>,
)

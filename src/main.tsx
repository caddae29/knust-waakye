import React from 'react'
import ReactDOM from 'react-dom/client'
import ErrorBoundary from './lib/ErrorBoundary'
import './index.css'

const root = ReactDOM.createRoot(document.getElementById('root') ?? document.body.appendChild(document.createElement('div')))

// Problems that escape a screen (a failed save, a lost connection) are logged, never left to kill the page.
window.addEventListener('unhandledrejection', (e) => console.error('[unhandled]', e.reason))

// App is loaded after the error screen is ready, so a start-up failure (e.g. missing Supabase keys) still shows a message.
import('./App')
  .then(({ default: App }) => {
    root.render(
      <React.StrictMode>
        <ErrorBoundary label="the app">
          <App />
        </ErrorBoundary>
      </React.StrictMode>,
    )
  })
  .catch((e: unknown) => {
    console.error('[start-up]', e)
    root.render(
      <div role="alert" style={{ maxWidth: 480, margin: '15vh auto', padding: 24, fontFamily: 'system-ui, sans-serif', textAlign: 'center' }}>
        <h1 style={{ fontSize: 24 }}>The app could not start</h1>
        <p style={{ fontSize: 16, lineHeight: 1.5 }}>{e instanceof Error ? e.message : 'Unknown start-up error.'}</p>
        <button type="button" onClick={() => window.location.reload()} style={{ marginTop: 16, minHeight: 48, padding: '0 24px', fontSize: 16, fontWeight: 700 }}>
          Reload
        </button>
      </div>,
    )
  })

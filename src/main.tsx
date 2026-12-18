import React from 'react'
import ReactDOM from 'react-dom/client'
import ErrorBoundary from './lib/ErrorBoundary'
import './index.css'

const root = ReactDOM.createRoot(document.getElementById('root') ?? document.body.appendChild(document.createElement('div')))

// Problems that escape a screen (a failed save, a lost connection) are logged, never left to kill the page.
window.addEventListener('unhandledrejection', (e) => console.error('[unhandled]', e.reason))

/**
 * Each new version on Vercel removes the old version's files. A page opened before the update (an old tab,
 * the browser's saved copy, a home-screen icon) then asks for files that are gone. Loading the page again
 * fetches the new version, so do that once by itself. Never twice in a row, so it cannot loop.
 */
const RELOADED_AT = 'knust-waakye-start-reload'
function reloadOnce(): boolean {
  try {
    if (Date.now() - Number(sessionStorage.getItem(RELOADED_AT) ?? 0) < 20_000) return false
    sessionStorage.setItem(RELOADED_AT, String(Date.now()))
  } catch {
    return false
  }
  window.location.reload()
  return true
}

// Vite reports a file of the app that failed to load here; reloading gets the current version.
window.addEventListener('vite:preloadError', (e) => {
  if (reloadOnce()) e.preventDefault()
})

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
    if (reloadOnce()) return
    root.render(
      <div role="alert" style={{ maxWidth: 480, margin: '15vh auto', padding: 24, fontFamily: 'system-ui, sans-serif', textAlign: 'center', color: '#231a14' }}>
        <h1 style={{ fontSize: 24 }}>The app could not load</h1>
        <p style={{ fontSize: 16, lineHeight: 1.5 }}>Check your internet connection, then tap Reload.</p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          style={{ marginTop: 16, minHeight: 48, padding: '0 28px', fontSize: 16, fontWeight: 700, color: '#fff', background: '#b5491f', border: 0, borderRadius: 16 }}
        >
          Reload
        </button>
        <details style={{ marginTop: 24, fontSize: 13, color: '#8a7a6a' }}>
          <summary>Details</summary>
          <p style={{ marginTop: 8 }}>{e instanceof Error ? e.message : String(e)}</p>
        </details>
      </div>,
    )
  })

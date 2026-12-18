/**
 * Turns any error from the database or the network into a short, plain message for the screen.
 * Messages the app wrote itself for people (like "Sorry, waakye has finished") are kept as they are.
 * The original error always goes to the browser console, so the real cause can still be found.
 */
export function friendlyError(e: unknown): string {
  const err = (e && typeof e === 'object' ? e : {}) as { code?: unknown; message?: unknown; status?: unknown; name?: unknown }
  const code = typeof err.code === 'string' ? err.code : ''
  const message = typeof err.message === 'string' ? err.message : typeof e === 'string' ? e : ''
  const status = typeof err.status === 'number' ? err.status : 0

  console.warn('[app error]', e)

  // No internet, or Supabase could not be reached.
  if (/failed to fetch|networkerror|load failed|network request failed|fetch failed|timed? ?out/i.test(message) || err.name === 'AbortError') {
    return 'No internet connection. Check your data or Wi-Fi and try again.'
  }
  // Signed out, or this account may not do this.
  if (code === '42501' || code === 'PGRST301' || code === 'PGRST302' || status === 401 || status === 403 || /row-level security|jwt|not signed in/i.test(message)) {
    return 'You are signed out or not allowed to do this. Please sign in again.'
  }
  // The database is missing something the app expects (a SQL file not run yet).
  if (['42703', '42P01', '42883', 'PGRST202', 'PGRST204', 'PGRST205'].includes(code) || /schema cache|does not exist/i.test(message)) {
    return 'This could not be saved right now. Please tell the person who manages the app.'
  }
  // Any other database or server code: its wording is for developers, not for people.
  if (/^[0-9A-Z]{5}$/.test(code) || code.startsWith('PGRST') || status >= 500) {
    return 'Something went wrong. Please try again.'
  }
  // Written by the app for people.
  return message || 'Something went wrong. Please try again.'
}

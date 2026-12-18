import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

if (!url || !anonKey) {
  throw new Error('Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY. Add them to .env and restart the dev server.')
}

/** Why the page was opened from an email link: a password reset or an account confirmation. */
export interface AuthLanding {
  kind: 'reset' | 'confirm' | null
  /** Supabase sent back an error instead of a session (expired or already-used link). */
  failed: boolean
}

// Read before the clients are made: the customer client removes the token from the address bar.
function readAuthLanding(): AuthLanding {
  if (typeof window === 'undefined') return { kind: null, failed: false }
  const search = new URLSearchParams(window.location.search)
  const hash = new URLSearchParams(window.location.hash.slice(1))
  const tag = search.get('auth')
  const type = hash.get('type')
  const kind = tag === 'reset' || type === 'recovery' ? 'reset' : tag === 'confirm' || type === 'signup' ? 'confirm' : null
  const failed = Boolean(hash.get('error') || hash.get('error_code') || search.get('error') || search.get('error_code'))
  return { kind, failed }
}

let landing: AuthLanding | null = readAuthLanding()

/** The email link this page was opened from, once: a later sign-out does not replay it. */
export function takeAuthLanding(): AuthLanding {
  const l = landing ?? { kind: null, failed: false }
  landing = null
  return l
}

/** Where Supabase's email links send people back to. Must be in Supabase's Redirect URLs allow list. */
export const authRedirectUrl = (kind: 'reset' | 'confirm') => `${window.location.origin}${window.location.pathname}?auth=${kind}`

/** Removes the link marker, tokens and errors from the address bar so a refresh does not reuse them. */
export function clearAuthLanding() {
  const u = new URL(window.location.href)
  for (const k of ['auth', 'error', 'error_code', 'error_description']) u.searchParams.delete(k)
  u.hash = ''
  window.history.replaceState(window.history.state, '', u.toString())
}

/**
 * The real app is one phone with one sign-in: a seller account opens Auntie's screens, anyone else the customer's.
 * Adding ?demo to the address shows the old two-phone test layout instead.
 */
export const DEMO = typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('demo')

// In the demo both phones run in one browser tab, so each keeps its own sign-in session, and only the
// customer's phone reads tokens from email links (otherwise Auntie's phone would sign in as the customer too).
const makeClient = (storageKey: string, detectSessionInUrl: boolean) => createClient(url, anonKey, { auth: { storageKey, detectSessionInUrl } })

/** The signed-in person (customer or Auntie): email + password, with email links for confirming and resetting. */
export const customerDb = makeClient('knust-waakye-customer', true)
/** Auntie's side. The same sign-in as everyone in the real app; a separate one only in the two-phone demo. */
export const auntieDb = DEMO ? makeClient('knust-waakye-auntie', false) : customerDb

/**
 * Signs out and waits until this phone has really forgotten the sign-in. Screens must wait for this:
 * the sign-in page reads the saved sign-in as it opens, and would let the person straight back in.
 * False when it could not finish (usually no internet).
 */
export async function signOutFully(db: typeof customerDb = customerDb): Promise<boolean> {
  await db.auth.signOut().catch(() => undefined)
  const { data } = await db.auth.getSession()
  return !data.session
}

export default customerDb

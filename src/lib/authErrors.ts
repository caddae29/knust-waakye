/** Turns Supabase auth errors into short, plain messages for the sign-in screens. */

export type AuthErrorKind = 'wrong-password' | 'email-limit' | 'too-many-tries' | 'already-exists' | 'weak-password' | 'same-password' | 'not-confirmed' | 'link-expired' | 'account-gone' | 'email-failed' | 'signups-off' | 'bad-code' | 'phone-taken' | 'other'

export interface AuthProblem {
  kind: AuthErrorKind
  message: string
}

const MESSAGES: Record<Exclude<AuthErrorKind, 'other'>, string> = {
  'wrong-password': 'Wrong email or password.',
  'email-limit': 'Too many emails sent. Wait a few minutes and try again.',
  'too-many-tries': 'Too many tries. Wait a minute and try again.',
  'already-exists': 'There is already an account with this email. Sign in instead.',
  'weak-password': 'Password is too short or too easy to guess. Use at least 6 characters.',
  'same-password': 'That is your current password. Choose a different one.',
  'not-confirmed': 'Please confirm your email first.',
  'link-expired': 'This link has expired or was already used.',
  'account-gone': 'We could not find your account. Please sign in again, or create a new account.',
  'email-failed': 'We could not send the email right now. Please try again in a few minutes.',
  'signups-off': 'New accounts cannot be created right now. Please try again later, or ask Auntie.',
  'phone-taken': 'This number has been used already. Please use a different MoMo number.',
  'bad-code': 'That code is wrong or has expired. Check the email, or send a new code.',
}

/** Postgres error codes are 5 letters/digits (e.g. 23503); their messages are for developers, not customers. */
const isDatabaseCode = (code?: string) => !!code && /^[0-9A-Z]{5}$/.test(code)

const KIND_BY_CODE: Record<string, Exclude<AuthErrorKind, 'other'>> = {
  invalid_credentials: 'wrong-password',
  over_email_send_rate_limit: 'email-limit',
  over_sms_send_rate_limit: 'email-limit',
  over_request_rate_limit: 'too-many-tries',
  user_already_exists: 'already-exists',
  email_exists: 'already-exists',
  weak_password: 'weak-password',
  same_password: 'same-password',
  email_not_confirmed: 'not-confirmed',
  signup_disabled: 'signups-off',
  otp_expired: 'link-expired',
  reauthentication_not_valid: 'bad-code',
  reauthentication_needed: 'bad-code',
  session_not_found: 'link-expired',
  phone_taken: 'phone-taken',
}

export function authProblem(e: unknown): AuthProblem {
  const err = (e && typeof e === 'object' ? e : {}) as { code?: string; status?: number; message?: string; name?: string }
  let kind: AuthErrorKind = (err.code && KIND_BY_CODE[err.code]) || 'other'
  // Still signed in to an account that was deleted: the customer row points at a user that no longer exists.
  if (err.code === '23503' && (err.message ?? '').includes('customers_id_fkey')) kind = 'account-gone'
  if (kind === 'other' && isDatabaseCode(err.code)) {
    if (import.meta.env.DEV) console.warn('[database]', err)
    return { kind, message: 'Something went wrong on our side. Please try again.' }
  }
  // Older servers send no code; fall back to the status and wording.
  if (kind === 'other') {
    const text = (err.message ?? '').toLowerCase()
    if (text.includes('invalid login credentials')) kind = 'wrong-password'
    else if (text.includes('rate limit') && text.includes('email')) kind = 'email-limit'
    else if (err.status === 429) kind = 'too-many-tries'
    else if (text.includes('already registered')) kind = 'already-exists'
    else if (text.includes('email not confirmed')) kind = 'not-confirmed'
    else if (text.includes('error sending')) kind = 'email-failed'
    else if (text.includes('signups not allowed')) kind = 'signups-off'
    else if (text.includes('should be different')) kind = 'same-password'
    else if (text.includes('token has expired or is invalid') || err.name === 'AuthSessionMissingError') kind = 'link-expired'
  }
  if (kind === 'other') return { kind, message: err.message || 'Something went wrong. Try again.' }
  return { kind, message: MESSAGES[kind] }
}

/**
 * For "send me an email" forms, which must not reveal whether an email has an account.
 * Only rate limits and connection or server failures are shown; every other refusal counts as sent.
 */
export function isSendFailure(e: unknown): boolean {
  const p = authProblem(e)
  if (p.kind === 'email-limit' || p.kind === 'too-many-tries') return true
  const status = (e && typeof e === 'object' ? (e as { status?: number }).status : undefined) ?? 0
  return !(status >= 400 && status < 500)
}

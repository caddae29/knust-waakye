// Supabase Edge Function: emails a person "you just signed in" right after a password sign-in.
// It is only a notice: nothing to click or confirm.
//
// Secrets (Supabase -> Edge Functions -> Secrets), never in the app or .env:
//   GMAIL_USER          the Gmail address that sends (e.g. knustwaakye@gmail.com)
//   GMAIL_APP_PASSWORD  a 16-letter Google App Password for that address (no spaces)
//   SITE_URL            the live site, e.g. https://knust-waakye.vercel.app
// SUPABASE_URL and SUPABASE_ANON_KEY are provided by Supabase automatically.
import nodemailer from 'npm:nodemailer@6.9.16'
import { createClient } from 'npm:@supabase/supabase-js@2.49.4'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const json = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

/** "iPhone (Safari)", "Android phone (Chrome)", "Windows computer (Edge)"... from the browser's description. */
function deviceOf(ua: string) {
  const device = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android phone' : /Windows/.test(ua) ? 'Windows computer' : /Macintosh/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux computer' : 'device'
  const browser = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /CriOS|Chrome\//.test(ua) ? 'Chrome' : /FxiOS|Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : ''
  return browser ? `${device} (${browser})` : device
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json(405, { error: 'POST only' })

  // Who is asking: the signed-in person's own token. The email only ever goes to their own address.
  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
  })
  const { data, error } = await supabase.auth.getUser()
  const user = data?.user
  if (error || !user?.email) return json(401, { error: 'Not signed in' })

  // Only right after a real sign-in, so reopening the app (or calling this again) does not send more emails.
  const signedInAt = Date.parse(user.last_sign_in_at ?? '')
  if (!signedInAt || Date.now() - signedInAt > 2 * 60_000) return json(200, { sent: false, reason: 'not a fresh sign-in' })

  const gmailUser = Deno.env.get('GMAIL_USER')
  const gmailPass = Deno.env.get('GMAIL_APP_PASSWORD')
  if (!gmailUser || !gmailPass) return json(500, { error: 'Email is not set up: add GMAIL_USER and GMAIL_APP_PASSWORD secrets' })
  const site = (Deno.env.get('SITE_URL') ?? '').replace(/\/+$/, '')

  const when = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Accra', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(signedInAt))
  const device = deviceOf(req.headers.get('User-Agent') ?? '')
  const resetHint = site ? `If this wasn't you, reset your password now: open ${site} and tap "Forgot password?".` : `If this wasn't you, reset your password now with "Forgot password?" on the sign-in page.`

  // Port 465 (SSL): Supabase Edge Functions cannot use SMTP port 587 or 25.
  const transport = nodemailer.createTransport({ host: 'smtp.gmail.com', port: 465, secure: true, auth: { user: gmailUser, pass: gmailPass } })
  try {
    await transport.sendMail({
      from: `KNUST Waakye <${gmailUser}>`,
      to: user.email,
      subject: 'New sign-in to KNUST Waakye',
      text: `You signed in to KNUST Waakye on ${when} (Ghana time) from ${device}.\n\nIf this was you, there is nothing to do.\n\n${resetHint}`,
      html: `<p>You signed in to <strong>KNUST Waakye</strong> on <strong>${escapeHtml(when)}</strong> (Ghana time) from <strong>${escapeHtml(device)}</strong>.</p>
<p>If this was you, there is nothing to do.</p>
<p>${escapeHtml(resetHint)}</p>`,
    })
  } catch (e) {
    console.error('sign-in notice failed', e)
    return json(502, { error: 'Could not send the email' })
  }
  return json(200, { sent: true })
})

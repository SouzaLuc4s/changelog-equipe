import { cookieSair } from '../lib/auth.js'

export function GET() {
  return new Response(null, { status: 303, headers: { Location: '/login', 'Set-Cookie': cookieSair() } })
}

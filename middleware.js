// Vercel Routing Middleware: roda antes de qualquer arquivo ser servido.
// Sem sessão válida → /login (ou 401 para API e arquivos de script).
// /api/claude não usa o cookie: confere o token do Claude na própria função.
// Os dados não ficam em arquivos estáticos: vêm de /api/entradas, que só
// devolve as alterações do próprio membro (ou todas, para admin).
import { next } from '@vercel/functions'
import { sessaoDaRequisicao } from './lib/auth.js'

export const config = { matcher: ['/', '/:path*'] }

const PUBLICO = ['/login', '/login.html', '/cadastro', '/cadastro.html', '/api/login', '/api/cadastro', '/api/logout', '/api/claude', '/skill/changelog-devsky.md', '/favicon.ico', '/favicon.svg', '/favicon.png', '/logo.svg', '/logo-chatx.png', '/fundo-login.svg', '/auth.css']

export default async function middleware(request) {
  const p = new URL(request.url).pathname
  if (PUBLICO.includes(p)) return next()
  if (await sessaoDaRequisicao(request)) return next()

  if (p.startsWith('/api/') || p.startsWith('/assets/') || /\.(js|json|css)$/.test(p)) {
    return new Response('Não autenticado.', { status: 401 })
  }
  return Response.redirect(new URL(`/login?volta=${encodeURIComponent(p)}`, request.url), 302)
}

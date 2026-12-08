// Vercel Routing Middleware: roda antes de qualquer arquivo estático ser servido.
// - Sem sessão válida → /login
// - /membros/<x>/ e assets/membros_<x>_* → só o próprio <x> ou admin
// - /admin/ e assets/admin_* → só admin
import { next } from '@vercel/functions'
import { COOKIE, lerCookie, lerToken, carregarUsuarios } from './lib/auth.js'

export const config = { matcher: ['/', '/:path*'] }

const PUBLICO = ['/login', '/login.html', '/api/login', '/api/logout', '/favicon.ico']

function proibido() {
  return new Response('Acesso negado.', { status: 403, headers: { 'content-type': 'text/plain; charset=utf-8' } })
}

export default async function middleware(request) {
  const url = new URL(request.url)
  let p
  try {
    p = decodeURIComponent(url.pathname)
  } catch {
    return new Response('Caminho inválido.', { status: 400 })
  }
  if (PUBLICO.includes(p)) return next()

  const sessao = await lerToken(lerCookie(request.headers.get('cookie'), COOKIE), process.env.AUTH_SECRET)
  // Usuário removido da variável USUARIOS perde o acesso na hora.
  const usuario = sessao && carregarUsuarios()[sessao.u]
  if (!usuario) {
    if (p.startsWith('/assets/') || p.endsWith('.js') || p.endsWith('.json')) {
      return new Response('Não autenticado.', { status: 401 })
    }
    return Response.redirect(new URL(`/login?volta=${encodeURIComponent(p)}`, url), 302)
  }
  const admin = usuario.admin === true

  if (p === '/' || p === '/index' || p === '/index.html') {
    return Response.redirect(new URL(admin ? '/admin/' : `/membros/${sessao.u}/`, url), 302)
  }

  const membro = p.match(/^\/membros\/([^/]+)/) || p.match(/^\/assets\/membros_([a-z0-9-]+)_/)
  if (membro && membro[1] !== sessao.u && !admin) return proibido()
  if (/^\/(admin(\/|\.|$)|assets\/admin_)/.test(p) && !admin) return proibido()

  return next()
}

import { carregarUsuarios, conferirSenha, criarToken, cookieSessao, destinoSeguro } from '../lib/auth.js'

function redirecionar(local, cookie) {
  const headers = { Location: local }
  if (cookie) headers['Set-Cookie'] = cookie
  return new Response(null, { status: 303, headers })
}

export async function POST(request) {
  const form = await request.formData()
  const usuario = String(form.get('usuario') || '').trim().toLowerCase()
  const senha = String(form.get('senha') || '')
  const volta = destinoSeguro(String(form.get('volta') || '/'))

  const cadastro = carregarUsuarios()[usuario]
  const ok = cadastro && (await conferirSenha(senha, cadastro.senha))
  if (!ok) {
    await new Promise((r) => setTimeout(r, 600)) // freia tentativas em sequência
    return redirecionar(`/login?erro=1&volta=${encodeURIComponent(volta)}`)
  }

  const token = await criarToken({ u: usuario }, process.env.AUTH_SECRET)
  return redirecionar(volta, cookieSessao(token))
}

export function GET() {
  return redirecionar('/login')
}

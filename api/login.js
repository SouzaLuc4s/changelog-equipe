import { conferirSenha, criarToken, cookieSessao, destinoSeguro } from '../lib/auth.js'
import { buscarUsuario, estaBloqueado, registrarFalha, limparFalhas } from '../lib/db.js'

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
  const falhou = (erro) => redirecionar(`/login?erro=${erro}&volta=${encodeURIComponent(volta)}`)

  try {
    if (!usuario || !senha) return falhou(1)
    if (await estaBloqueado(usuario)) return falhou('bloqueado')

    const cadastro = await buscarUsuario(usuario)
    if (!cadastro || !(await conferirSenha(senha, cadastro.senha_hash))) {
      await registrarFalha(usuario)
      await new Promise((r) => setTimeout(r, 600))
      return falhou(1)
    }

    await limparFalhas(usuario)
    const token = await criarToken({ u: cadastro.usuario, nome: cadastro.nome }, process.env.AUTH_SECRET)
    return redirecionar(volta, cookieSessao(token))
  } catch (e) {
    console.error('login:', e)
    return falhou('servidor')
  }
}

export function GET() {
  return redirecionar('/login')
}

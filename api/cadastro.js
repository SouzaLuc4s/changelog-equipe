// Cadastro pelo próprio site. Exige o código de convite (variável CODIGO_CONVITE na Vercel).
import { ipAddress } from '@vercel/functions'
import { hashSenha, criarToken, cookieSessao, vemDoSite, recusado } from '../lib/auth.js'
import { criarUsuario, consumirTentativa } from '../lib/db.js'
import { USUARIO_RE } from '../lib/tipos.js'

const voltar = (erro, usuario, nome) =>
  new Response(null, {
    status: 303,
    headers: { Location: `/cadastro?erro=${erro}&usuario=${encodeURIComponent(usuario)}&nome=${encodeURIComponent(nome)}` }
  })

// Compara sem vazar pelo tempo de resposta.
function iguais(a, b) {
  const x = new TextEncoder().encode(a)
  const y = new TextEncoder().encode(b)
  let dif = x.length ^ y.length
  for (let i = 0; i < Math.max(x.length, y.length); i++) dif |= (x[i] || 0) ^ (y[i] || 0)
  return dif === 0
}

export async function POST(request) {
  if (!vemDoSite(request)) return recusado()
  const form = await request.formData()
  const usuario = String(form.get('usuario') || '').trim().toLowerCase()
  const nome = String(form.get('nome') || '').trim()
  const senha = String(form.get('senha') || '')
  const confirmar = String(form.get('confirmar') || '')
  const convite = String(form.get('convite') || '').trim()

  const esperado = process.env.CODIGO_CONVITE || ''
  if (!esperado) return voltar('sem-convite', usuario, nome)
  if (senha.length > 200 || nome.length > 200 || usuario.length > 200) return voltar('usuario', '', '')

  // No máximo 10 tentativas de cadastro por IP a cada hora: impede adivinhar o convite.
  try {
    if (!(await consumirTentativa(`cadastro:ip:${ipAddress(request) || 'sem-ip'}`, 10, 60 * 60))) return voltar('bloqueado', usuario, nome)
  } catch (e) {
    console.error('cadastro:', e)
    return voltar('servidor', usuario, nome)
  }
  if (!iguais(convite, esperado)) {
    await new Promise((r) => setTimeout(r, 800))
    return voltar('convite', usuario, nome)
  }
  if (!USUARIO_RE.test(usuario) || usuario.length < 2 || usuario.length > 40) return voltar('usuario', usuario, nome)
  if (!nome || nome.length > 80) return voltar('nome', usuario, nome)
  if (senha.length < 8) return voltar('senha', usuario, nome)
  if (senha !== confirmar) return voltar('confirmar', usuario, nome)

  try {
    const criado = await criarUsuario({ usuario, nome, senha_hash: await hashSenha(senha) })
    if (!criado) return voltar('existe', usuario, nome)
  } catch (e) {
    console.error('cadastro:', e)
    return voltar('servidor', usuario, nome)
  }

  const token = await criarToken({ u: usuario, nome, v: 0 }, process.env.AUTH_SECRET)
  return new Response(null, { status: 303, headers: { Location: '/', 'Set-Cookie': cookieSessao(token) } })
}

export function GET() {
  return new Response(null, { status: 303, headers: { Location: '/cadastro' } })
}

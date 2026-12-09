import { ipAddress } from '@vercel/functions'
import { conferirSenha, criarToken, cookieSessao, destinoSeguro, hashSenha, precisaRegravar, vemDoSite, recusado } from '../lib/auth.js'
import { buscarUsuario, consumirTentativa, liberarTentativas, regravarSenha } from '../lib/db.js'
import { USUARIO_RE } from '../lib/tipos.js'

// Limites (janela fixa):
//  - por IP: 30 tentativas a cada 15 min, contra testar uma senha em todos os usuários;
//  - por usuário + IP: 10 a cada 15 min, contra adivinhar a senha de uma pessoa;
//  - por usuário, de qualquer IP: 50 por hora, contra tentativas espalhadas por muitas máquinas.
// O limite por usuário + IP faz com que errar a senha de alguém de outra máquina
// não tranque a própria pessoa (ela só é barrada depois de 50 erros na hora).
const LIMITES = {
  ip: [30, 15 * 60],
  usuarioIp: [10, 15 * 60],
  usuario: [50, 60 * 60]
}

// Hash de uma senha qualquer: quando o usuário não existe, a senha digitada é conferida
// contra ele, para a resposta demorar o mesmo e não revelar quais usuários existem.
let hashFalso
const pegarHashFalso = () => (hashFalso ||= hashSenha(crypto.randomUUID()))

function redirecionar(local, cookie) {
  const headers = { Location: local }
  if (cookie) headers['Set-Cookie'] = cookie
  return new Response(null, { status: 303, headers })
}

export async function POST(request) {
  // Outro site não pode logar alguém na conta de outra pessoa.
  if (!vemDoSite(request)) return recusado()
  const form = await request.formData()
  const usuario = String(form.get('usuario') || '').trim().toLowerCase()
  const senha = String(form.get('senha') || '')
  const volta = destinoSeguro(String(form.get('volta') || '/'))
  const falhou = (erro) => redirecionar(`/login?erro=${erro}&volta=${encodeURIComponent(volta)}`)

  try {
    if (!usuario || !senha || senha.length > 200) return falhou(1)

    const ip = ipAddress(request) || 'sem-ip'
    if (!(await consumirTentativa(`login:ip:${ip}`, ...LIMITES.ip))) return falhou('bloqueado')

    // Nome fora do formato nunca existe: não vai ao banco nem cria contador.
    const formatoOk = USUARIO_RE.test(usuario) && usuario.length >= 2 && usuario.length <= 40
    if (formatoOk) {
      const porIp = await consumirTentativa(`login:u:${usuario}:ip:${ip}`, ...LIMITES.usuarioIp)
      const geral = await consumirTentativa(`login:u:${usuario}`, ...LIMITES.usuario)
      if (!porIp || !geral) return falhou('bloqueado')
    }

    const cadastro = formatoOk ? await buscarUsuario(usuario) : null
    const senhaOk = await conferirSenha(senha, cadastro?.senha_hash || (await pegarHashFalso()))
    if (!cadastro || !senhaOk) {
      await new Promise((r) => setTimeout(r, 400))
      return falhou(1)
    }

    await liberarTentativas([`login:u:${usuario}:ip:${ip}`, `login:u:${usuario}`])
    // Hash com iterações antigas: regrava com o padrão atual (se falhar, o login segue).
    if (precisaRegravar(cadastro.senha_hash)) {
      try {
        await regravarSenha(cadastro.usuario, await hashSenha(senha))
      } catch (e) {
        console.error('login: regravar senha:', e)
      }
    }
    const token = await criarToken({ u: cadastro.usuario, nome: cadastro.nome, v: cadastro.sessao || 0 }, process.env.AUTH_SECRET)
    return redirecionar(volta, cookieSessao(token))
  } catch (e) {
    console.error('login:', e)
    return falhou('servidor')
  }
}

export function GET() {
  return redirecionar('/login')
}

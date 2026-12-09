// Autenticação compartilhada entre o middleware (Edge) e as funções /api (Node).
// Usa só Web Crypto, que existe nos dois ambientes.

export const COOKIE = 'cl_sessao'
export const DURACAO_SEG = 60 * 60 * 12 // 12 horas
// PBKDF2-HMAC-SHA256: 600 mil iterações (recomendação atual da OWASP). Hashes antigos, com
// menos, continuam valendo e são regravados no próximo login (precisaRegravar).
const ITERACOES = 600000

const enc = new TextEncoder()

function b64url(bytes) {
  let s = ''
  for (const b of new Uint8Array(bytes)) s += String.fromCharCode(b)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function deB64url(s) {
  const pad = '==='.slice((s.length + 3) % 4)
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + pad)
  return Uint8Array.from(bin, (c) => c.charCodeAt(0))
}

async function chaveHmac(segredo) {
  if (!segredo || segredo.length < 32) {
    throw new Error('AUTH_SECRET ausente ou curto (mínimo 32 caracteres).')
  }
  return crypto.subtle.importKey('raw', enc.encode(segredo), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify'])
}

export async function criarToken(dados, segredo) {
  const payload = b64url(enc.encode(JSON.stringify({ ...dados, exp: Math.floor(Date.now() / 1000) + DURACAO_SEG })))
  const assinatura = await crypto.subtle.sign('HMAC', await chaveHmac(segredo), enc.encode(payload))
  return `${payload}.${b64url(assinatura)}`
}

export async function lerToken(token, segredo) {
  if (!token || !token.includes('.')) return null
  const [payload, assinatura] = token.split('.')
  try {
    const ok = await crypto.subtle.verify('HMAC', await chaveHmac(segredo), deB64url(assinatura), enc.encode(payload))
    if (!ok) return null
    const dados = JSON.parse(new TextDecoder().decode(deB64url(payload)))
    if (!dados.exp || dados.exp < Date.now() / 1000) return null
    return dados
  } catch {
    return null
  }
}

export function lerCookie(cabecalho, nome = COOKIE) {
  for (const parte of (cabecalho || '').split(';')) {
    const [k, ...v] = parte.trim().split('=')
    if (k === nome) return v.join('=')
  }
  return null
}

export function cookieSessao(token) {
  return `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${DURACAO_SEG}`
}

export function cookieSair() {
  return `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`
}

async function derivar(senha, sal, iteracoes) {
  const base = await crypto.subtle.importKey('raw', enc.encode(senha), 'PBKDF2', false, ['deriveBits'])
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: sal, iterations: iteracoes }, base, 256))
}

export async function hashSenha(senha) {
  const sal = crypto.getRandomValues(new Uint8Array(16))
  return `pbkdf2$${ITERACOES}$${b64url(sal)}$${b64url(await derivar(senha, sal, ITERACOES))}`
}

export async function conferirSenha(senha, guardado) {
  const [alg, it, sal, hash] = String(guardado || '').split('$')
  if (alg !== 'pbkdf2' || !hash) return false
  const calc = await derivar(senha, deB64url(sal), Number(it))
  const esperado = deB64url(hash)
  if (calc.length !== esperado.length) return false
  let dif = 0
  for (let i = 0; i < calc.length; i++) dif |= calc[i] ^ esperado[i]
  return dif === 0
}

// O hash guardado tem menos iterações que o padrão atual? Então o login regrava.
export function precisaRegravar(guardado) {
  const [alg, it] = String(guardado || '').split('$')
  return alg === 'pbkdf2' && Number(it) < ITERACOES
}

// Sessão da requisição: { u, nome, v } ou null. Só confere a assinatura do cookie
// (sem ir ao banco), para o middleware não consultar o Supabase a cada arquivo.
// Quem é administrador (exclui e mexe na Lixeira) vem do banco, em comSessao (lib/http.js).
export async function sessaoDaRequisicao(request) {
  const dados = await lerToken(lerCookie(request.headers.get('cookie')), process.env.AUTH_SECRET)
  if (!dados?.u) return null
  // v = versão da sessão; as rotas /api conferem no banco (sessaoValida em lib/db.js),
  // o que permite encerrar a sessão de verdade ao sair.
  return { u: dados.u, nome: dados.nome || dados.u, v: Number(dados.v) || 0 }
}

// Só aceita caminhos do próprio site, para evitar redirecionamento para outro site.
// O navegador ignora TAB e quebra de linha em endereços ("/<TAB>/site" vira "//site"),
// então caracteres de controle e barra invertida são recusados, e o destino precisa
// continuar na mesma origem depois de interpretado.
export function destinoSeguro(volta) {
  if (typeof volta !== 'string' || !volta.startsWith('/') || volta.length > 500) return '/'
  if (/[\u0000-\u001f\u007f\\]/.test(volta)) return '/'
  const base = 'https://destino.invalid'
  try {
    const u = new URL(volta, base)
    return u.origin === base ? u.pathname + u.search + u.hash : '/'
  } catch {
    return '/'
  }
}

// O pedido saiu de uma página deste site? Recusa envios montados por outro site
// (login forçado na conta de outra pessoa, sair à força, gravações).
// Sec-Fetch-Site vem de todo navegador atual; sem ele, confere o Origin.
// Sem nenhum dos dois não é navegador, e então também não leva o cookie de ninguém.
export function vemDoSite(request) {
  const site = request.headers.get('sec-fetch-site')
  if (site) return site === 'same-origin' || site === 'none'
  const origem = request.headers.get('origin')
  if (!origem) return true
  const host = request.headers.get('x-forwarded-host') || request.headers.get('host')
  try {
    return new URL(origem).host === host
  } catch {
    return false
  }
}

export const recusado = () => new Response('Pedido recusado: envie pelo próprio site.', { status: 403, headers: { 'content-type': 'text/plain; charset=utf-8' } })

// ---- tokens do Claude ----
// Token pessoal que o Claude usa para registrar alterações em nome de um usuário.
// 32 bytes aleatórios; no banco fica só o SHA-256 (não dá para recuperar o token).
export const PREFIXO_TOKEN = 'cldv_'

export function novoTokenClaude() {
  return PREFIXO_TOKEN + b64url(crypto.getRandomValues(new Uint8Array(32)))
}

export async function hashTokenClaude(token) {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(token)))
  return [...h].map((b) => b.toString(16).padStart(2, '0')).join('')
}

// "Authorization: Bearer cldv_…" → token, ou null se o formato não bate.
export function tokenDaRequisicao(request) {
  const m = /^Bearer\s+(cldv_[A-Za-z0-9_-]{43})\s*$/.exec(request.headers.get('authorization') || '')
  return m ? m[1] : null
}

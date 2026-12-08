// Autenticação compartilhada entre o middleware (Edge) e as funções /api (Node).
// Usa só Web Crypto, que existe nos dois ambientes.

export const COOKIE = 'cl_sessao'
export const DURACAO_SEG = 60 * 60 * 12 // 12 horas
const ITERACOES = 210000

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

// Lista de usuários vem da variável de ambiente USUARIOS (JSON):
// { "lucas": { "nome": "Lucas", "senha": "pbkdf2$...", "admin": true } }
export function carregarUsuarios() {
  try {
    // Tira BOM, espaços e aspas que copiar/colar ou o PowerShell podem acrescentar.
    const bruto = (process.env.USUARIOS || '{}').replace(/^﻿/, '').trim().replace(/^'(.*)'$/s, '$1')
    return JSON.parse(bruto)
  } catch (e) {
    console.error('USUARIOS inválido:', e.message)
    return {}
  }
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

// Sessão da requisição: { u, nome, admin } ou null. Usuário removido de USUARIOS perde o acesso.
export async function sessaoDaRequisicao(request) {
  const dados = await lerToken(lerCookie(request.headers.get('cookie')), process.env.AUTH_SECRET)
  const cadastro = dados && carregarUsuarios()[dados.u]
  if (!cadastro) return null
  return { u: dados.u, nome: cadastro.nome || dados.u, admin: cadastro.admin === true }
}

// Só aceita caminhos internos para evitar redirecionamento aberto.
export function destinoSeguro(volta) {
  return typeof volta === 'string' && volta.startsWith('/') && !volta.startsWith('//') && !volta.startsWith('/\\') ? volta : '/'
}

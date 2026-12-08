// Acesso ao Supabase, só pelo servidor (chave service_role; o navegador nunca fala com o banco).
import { createClient } from '@supabase/supabase-js'

let cliente
function sb() {
  if (!cliente) {
    const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL
    const chave = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY
    if (!url || !chave) throw new Error('Supabase não configurado (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY).')
    cliente = createClient(url, chave, { auth: { persistSession: false, autoRefreshToken: false } })
  }
  return cliente
}

function ok({ data, error }) {
  if (error) throw new Error(error.message)
  return data
}

// ---- usuários ----
export async function buscarUsuario(usuario) {
  return ok(await sb().from('usuarios').select('usuario, nome, senha_hash').eq('usuario', usuario).maybeSingle())
}

// Devolve false se o usuário já existe.
export async function criarUsuario({ usuario, nome, senha_hash }) {
  const { error } = await sb().from('usuarios').insert({ usuario, nome, senha_hash })
  if (error?.code === '23505') return false
  if (error) throw new Error(error.message)
  return true
}

// ---- tentativas de login ----
const MAX_FALHAS = 10
const BLOQUEIO_MIN = 15

export async function estaBloqueado(usuario) {
  const t = ok(await sb().from('tentativas_login').select('bloqueado_ate').eq('usuario', usuario).maybeSingle())
  return !!(t?.bloqueado_ate && new Date(t.bloqueado_ate) > new Date())
}

export async function registrarFalha(usuario) {
  const t = ok(await sb().from('tentativas_login').select('falhas').eq('usuario', usuario).maybeSingle())
  const falhas = (t?.falhas || 0) + 1
  const bloqueado_ate = falhas >= MAX_FALHAS ? new Date(Date.now() + BLOQUEIO_MIN * 60000).toISOString() : null
  ok(await sb().from('tentativas_login').upsert({ usuario, falhas: bloqueado_ate ? 0 : falhas, bloqueado_ate }))
}

export async function limparFalhas(usuario) {
  ok(await sb().from('tentativas_login').delete().eq('usuario', usuario))
}

// ---- alterações ----
const CAMPOS = 'id, membro, data, tipo, campo, operacao, chatbot, titulo, detalhes, criado_em, atualizado_em, editado_por, usuarios(nome)'

function paraApi(l) {
  return {
    id: l.id,
    membro: l.membro,
    nomeMembro: l.usuarios?.nome || l.membro,
    data: l.data,
    tipo: l.tipo,
    campo: l.campo,
    operacao: l.operacao,
    chatbot: l.chatbot,
    titulo: l.titulo,
    detalhes: l.detalhes,
    criadoEm: l.criado_em,
    atualizadoEm: l.atualizado_em,
    editadoPor: l.editado_por
  }
}

export async function listarEntradas() {
  const linhas = ok(await sb().from('entradas').select(CAMPOS).order('data', { ascending: false }).order('criado_em', { ascending: false }))
  return linhas.map(paraApi)
}

export async function criarEntrada(campos) {
  return paraApi(ok(await sb().from('entradas').insert(campos).select(CAMPOS).single()))
}

export async function atualizarEntrada(id, campos) {
  const l = ok(await sb().from('entradas').update(campos).eq('id', id).select(CAMPOS).maybeSingle())
  return l && paraApi(l)
}

export async function excluirEntrada(id) {
  const l = ok(await sb().from('entradas').delete().eq('id', id).select('id'))
  return l.length > 0
}

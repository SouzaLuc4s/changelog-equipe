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
  return ok(await sb().from('usuarios').select('usuario, nome, senha_hash, sessao').eq('usuario', usuario).maybeSingle())
}

// A sessão do cookie ainda vale? (usuário existe e a versão não foi encerrada ao sair)
export async function sessaoValida(eu) {
  const l = ok(await sb().from('usuarios').select('sessao').eq('usuario', eu.u).maybeSingle())
  return !!l && l.sessao === eu.v
}

// Sair: invalida todos os cookies desse usuário.
export async function encerrarSessoes(usuario) {
  ok(await sb().rpc('encerrar_sessoes', { p_usuario: usuario }))
}

// Devolve false se o usuário já existe.
export async function criarUsuario({ usuario, nome, senha_hash }) {
  const { error } = await sb().from('usuarios').insert({ usuario, nome, senha_hash })
  if (error?.code === '23505') return false
  if (error) throw new Error(error.message)
  return true
}

// ---- limite de tentativas (login e cadastro) ----
// Conta a tentativa ANTES de conferir a senha, numa única instrução no banco:
// pedidos simultâneos não passam do limite. Devolve true se ainda pode tentar.
export async function consumirTentativa(chave, max, janelaSeg) {
  return ok(await sb().rpc('consumir_tentativa', { p_chave: chave, p_max: max, p_janela_seg: janelaSeg })) === true
}

export async function liberarTentativas(chaves) {
  ok(await sb().from('limites').delete().in('chave', chaves))
}

// ---- alterações ----
const CAMPOS = 'id, membro, data, tipo, campo, operacao, ambiente, chatbot, titulo, detalhes, criado_em, atualizado_em, editado_por, usuarios(nome)'

function paraApi(l) {
  return {
    id: l.id,
    membro: l.membro,
    nomeMembro: l.usuarios?.nome || l.membro,
    data: l.data,
    tipo: l.tipo,
    campo: l.campo,
    operacao: l.operacao,
    ambiente: l.ambiente || '',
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

// Só o autor edita: a condição do membro vai na própria instrução de atualização.
// Devolve a alteração atualizada, 'outro' (existe, mas é de outra pessoa) ou null.
export async function atualizarEntrada(id, membro, campos) {
  const l = ok(await sb().from('entradas').update(campos).eq('id', id).eq('membro', membro).select(CAMPOS).maybeSingle())
  if (l) return paraApi(l)
  const existe = ok(await sb().from('entradas').select('id').eq('id', id).maybeSingle())
  return existe ? 'outro' : null
}

// Só o autor exclui: a condição do membro vai na própria instrução de exclusão.
// Devolve 'ok', 'outro' (existe, mas é de outra pessoa) ou 'nao-existe'.
export async function excluirEntrada(id, membro) {
  const l = ok(await sb().from('entradas').delete().eq('id', id).eq('membro', membro).select('id'))
  if (l.length > 0) return 'ok'
  const existe = ok(await sb().from('entradas').select('id').eq('id', id).maybeSingle())
  return existe ? 'outro' : 'nao-existe'
}

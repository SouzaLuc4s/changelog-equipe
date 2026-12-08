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
const CAMPOS = 'id, membro, data, tipo, campo, operacao, ambiente, chatbot, titulo, detalhes, origem, criado_em, atualizado_em, editado_por, excluido_em, usuarios(nome)'

function paraApi(l) {
  return {
    id: l.id,
    membro: l.membro,
    nomeMembro: l.usuarios?.nome || l.nome_membro || l.membro,
    data: l.data,
    tipo: l.tipo,
    campo: l.campo,
    operacao: l.operacao,
    ambiente: l.ambiente || '',
    chatbot: l.chatbot,
    titulo: l.titulo,
    detalhes: l.detalhes,
    origem: l.origem || 'site',
    criadoEm: l.criado_em,
    atualizadoEm: l.atualizado_em,
    editadoPor: l.editado_por,
    excluidoEm: l.excluido_em || null
  }
}

// Filtros da lista (ambiente, operação, chatbot, membro, de, até, busca): o banco aplica, nas
// funções de scripts/criar-tabelas.sql. Valor vazio = sem filtro. Ambiente, operação e chatbot
// comparam sem diferenciar maiúsculas, acentos e espaços.
const filtrosRpc = (f) => ({ p_operacao: f.operacao || null, p_membro: f.membro || null, p_de: f.de || null, p_ate: f.ate || null, p_busca: f.busca || null, p_ambiente: f.ambiente || null, p_chatbot: f.chatbot || null })

// Grafia única: se já existe "Bela Car", quem digita "bela  car" ou "BELA CAR" grava "Bela Car".
// Nome novo fica como foi digitado, só sem espaços sobrando. Na edição, a própria alteração
// (excluir) não conta como grafia existente.
export async function normalizarNomes(v, excluir) {
  const n = ok(await sb().rpc('normalizar_nomes', { p_operacao: v.operacao || '', p_ambiente: v.ambiente || '', p_chatbot: v.chatbot || '', p_excluir: excluir || null }))
  return n ? { ...v, operacao: n.operacao, ambiente: n.ambiente, chatbot: n.chatbot } : v
}

// Uma página da lista, mais recentes primeiro (tipo e campo = item do menu lateral).
export async function listarPagina(f) {
  const l = ok(await sb().rpc('listar_entradas', { ...filtrosRpc(f), p_tipo: f.tipo || null, p_campo: f.campo || null, p_limite: f.limite, p_offset: f.offset || 0 }))
  return (l || []).map(paraApi)
}

// [{ tipo, campo, n }] com os mesmos filtros, para os números do menu lateral.
export async function contarEntradas(f) {
  return ok(await sb().rpc('contar_entradas', filtrosRpc(f))) || []
}

// Nomes já usados: { operacoes, ambientes, chatbots, membros: [[usuario, nome]] }.
// Grafias antigas que só diferem em maiúsculas, acentos ou espaços aparecem uma vez só
// (a mesma chave de chave_nome no banco).
const chaveNome = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim().replace(/\s+/g, ' ')
const semRepetir = (l) => { const vistos = new Set(); return (l || []).filter((v) => !vistos.has(chaveNome(v)) && vistos.add(chaveNome(v))) }
export async function facetasEntradas() {
  const f = ok(await sb().rpc('facetas_entradas')) || {}
  return { ...f, operacoes: semRepetir(f.operacoes), ambientes: semRepetir(f.ambientes), chatbots: semRepetir(f.chatbots), membros: f.membros || [] }
}

// Uma alteração fora da lixeira (na lixeira ela não abre, não se edita e não aparece ao Claude).
export async function buscarEntrada(id) {
  const l = ok(await sb().from('entradas').select(CAMPOS).eq('id', id).is('excluido_em', null).maybeSingle())
  return l && paraApi(l)
}

export async function criarEntrada(campos) {
  return paraApi(ok(await sb().from('entradas').insert(campos).select(CAMPOS).single()))
}

// Só o autor edita, e só fora da lixeira: as condições vão na própria instrução de atualização.
// Devolve a alteração atualizada, 'outro' (existe, mas é de outra pessoa) ou null.
export async function atualizarEntrada(id, membro, campos) {
  const l = ok(await sb().from('entradas').update(campos).eq('id', id).eq('membro', membro).is('excluido_em', null).select(CAMPOS).maybeSingle())
  if (l) return paraApi(l)
  const existe = ok(await sb().from('entradas').select('id').eq('id', id).is('excluido_em', null).maybeSingle())
  return existe ? 'outro' : null
}

// ---- lixeira: só o autor move, restaura ou apaga de vez ----
// As três devolvem 'ok', 'outro' (existe, mas é de outra pessoa) ou 'nao-existe'
// ('nao-existe' também quando ela não está onde deveria: fora ou dentro da lixeira).
export const DIAS_LIXEIRA = 30
async function resultado(l, id, naLixeira) {
  if (l.length > 0) return 'ok'
  let q = sb().from('entradas').select('id').eq('id', id)
  q = naLixeira ? q.not('excluido_em', 'is', null) : q.is('excluido_em', null)
  return ok(await q.maybeSingle()) ? 'outro' : 'nao-existe'
}

export async function moverParaLixeira(id, membro) {
  const l = ok(await sb().from('entradas').update({ excluido_em: new Date().toISOString() }).eq('id', id).eq('membro', membro).is('excluido_em', null).select('id'))
  return resultado(l, id, false)
}

export async function restaurarEntrada(id, membro) {
  const l = ok(await sb().from('entradas').update({ excluido_em: null }).eq('id', id).eq('membro', membro).not('excluido_em', 'is', null).select('id'))
  return resultado(l, id, true)
}

// Apagar de vez só vale para o que já está na lixeira.
export async function excluirDeVez(id, membro) {
  const l = ok(await sb().from('entradas').delete().eq('id', id).eq('membro', membro).not('excluido_em', 'is', null).select('id'))
  return resultado(l, id, true)
}

// A lixeira de quem pediu, mais recentes primeiro. Antes, apaga as que passaram do prazo.
export async function listarLixeira(membro) {
  const limite = new Date(Date.now() - DIAS_LIXEIRA * 864e5).toISOString()
  ok(await sb().from('entradas').delete().eq('membro', membro).lt('excluido_em', limite).select('id'))
  const l = ok(await sb().from('entradas').select(CAMPOS).eq('membro', membro).not('excluido_em', 'is', null).order('excluido_em', { ascending: false }).limit(200))
  return l.map(paraApi)
}

// ---- tokens do Claude (no banco só o hash) ----
const MAX_TOKENS = 10
const tokenParaApi = (l) => ({ id: l.id, nome: l.nome, final: l.final, criadoEm: l.criado_em, usadoEm: l.usado_em })

export async function listarTokens(usuario) {
  const l = ok(await sb().from('tokens_claude').select('id, nome, final, criado_em, usado_em').eq('usuario', usuario).order('criado_em', { ascending: false }))
  return l.map(tokenParaApi)
}

// Devolve o token salvo (sem o segredo) ou 'limite'.
export async function salvarToken(usuario, nome, hash, final) {
  const { count, error } = await sb().from('tokens_claude').select('id', { count: 'exact', head: true }).eq('usuario', usuario)
  if (error) throw new Error(error.message)
  if (count >= MAX_TOKENS) return 'limite'
  return tokenParaApi(ok(await sb().from('tokens_claude').insert({ usuario, nome, hash, final }).select('id, nome, final, criado_em, usado_em').single()))
}

// Só o dono revoga. Devolve true se apagou.
export async function revogarToken(id, usuario) {
  return ok(await sb().from('tokens_claude').delete().eq('id', id).eq('usuario', usuario).select('id')).length > 0
}

// Dono do token ({ u, nome }) ou null. Marca a hora do último uso.
export async function usuarioDoToken(hash) {
  const l = ok(await sb().from('tokens_claude').select('id, usuario, usuarios(nome)').eq('hash', hash).maybeSingle())
  if (!l) return null
  ok(await sb().from('tokens_claude').update({ usado_em: new Date().toISOString() }).eq('id', l.id))
  return { u: l.usuario, nome: l.usuarios?.nome || l.usuario }
}

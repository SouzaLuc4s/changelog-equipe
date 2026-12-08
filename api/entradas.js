// /api/entradas
//   GET              → { eu, entradas }  (membro: só as próprias; admin: todas)
//   POST   {campos}  → cria uma entrada do usuário logado
//   PUT    ?id=      → edita (autor ou admin)
//   DELETE ?id=      → exclui (autor ou admin)
import MarkdownIt from 'markdown-it'
import { sessaoDaRequisicao, carregarUsuarios } from '../lib/auth.js'
import { listarDoMembro, listarTodas, buscar, salvar, excluir } from '../lib/db.js'
import { TIPOS } from '../lib/tipos.js'

const md = new MarkdownIt({ html: false, linkify: true, breaks: true })

const json = (dados, status = 200) =>
  new Response(JSON.stringify(dados), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } })

const erro = (mensagem, status = 400) => json({ erro: mensagem }, status)

function validar(c) {
  const v = {
    data: String(c.data || '').trim(),
    tipo: String(c.tipo || '').trim(),
    operacao: String(c.operacao || '').trim(),
    chatbot: String(c.chatbot || '').trim(),
    titulo: String(c.titulo || '').trim(),
    detalhes: String(c.detalhes || '')
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v.data) || isNaN(Date.parse(v.data))) return [null, 'Data inválida.']
  if (!TIPOS[v.tipo]) return [null, 'Escolha o tipo de alteração.']
  if (!v.operacao) return [null, 'Informe a operação.']
  if (!v.titulo) return [null, 'Informe o título.']
  if (v.operacao.length > 100 || v.chatbot.length > 100) return [null, 'Operação/chatbot com no máximo 100 caracteres.']
  if (v.titulo.length > 200) return [null, 'Título com no máximo 200 caracteres.']
  if (v.detalhes.length > 20000) return [null, 'Detalhes com no máximo 20.000 caracteres.']
  return [v, null]
}

function paraTela(e, usuarios) {
  return { ...e, nomeMembro: usuarios[e.membro]?.nome || e.membro, html: md.render(e.detalhes || '') }
}

async function lerCorpo(request) {
  try {
    return await request.json()
  } catch {
    return {}
  }
}

async function entradaPermitida(request, eu) {
  const id = new URL(request.url).searchParams.get('id') || ''
  const atual = id && (await buscar(id))
  if (!atual) return [null, erro('Alteração não encontrada.', 404)]
  if (atual.membro !== eu.u && !eu.admin) return [null, erro('Você só pode mexer nas suas alterações.', 403)]
  return [atual, null]
}

async function comSessao(request, fn) {
  const eu = await sessaoDaRequisicao(request)
  if (!eu) return erro('Sessão expirada. Entre de novo.', 401)
  try {
    return await fn(eu)
  } catch (e) {
    console.error(e)
    return erro('Erro no servidor: ' + e.message, 500)
  }
}

export function GET(request) {
  return comSessao(request, async (eu) => {
    const usuarios = carregarUsuarios()
    const lista = eu.admin ? await listarTodas() : await listarDoMembro(eu.u)
    lista.sort((a, b) => b.data.localeCompare(a.data) || b.criadoEm.localeCompare(a.criadoEm))
    return json({ eu, entradas: lista.map((e) => paraTela(e, usuarios)) })
  })
}

export function POST(request) {
  return comSessao(request, async (eu) => {
    const [v, msg] = validar(await lerCorpo(request))
    if (msg) return erro(msg)
    const agora = new Date().toISOString()
    const entrada = { id: crypto.randomUUID(), membro: eu.u, ...v, criadoEm: agora, atualizadoEm: agora }
    await salvar(entrada)
    return json({ entrada: paraTela(entrada, carregarUsuarios()) }, 201)
  })
}

export function PUT(request) {
  return comSessao(request, async (eu) => {
    const [atual, negado] = await entradaPermitida(request, eu)
    if (negado) return negado
    const [v, msg] = validar(await lerCorpo(request))
    if (msg) return erro(msg)
    const entrada = { ...atual, ...v, atualizadoEm: new Date().toISOString(), editadoPor: eu.u }
    await salvar(entrada)
    return json({ entrada: paraTela(entrada, carregarUsuarios()) })
  })
}

export function DELETE(request) {
  return comSessao(request, async (eu) => {
    const [atual, negado] = await entradaPermitida(request, eu)
    if (negado) return negado
    await excluir(atual)
    return json({ ok: true })
  })
}

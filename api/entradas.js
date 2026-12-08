// /api/entradas — todos veem tudo; cada um edita e exclui só o que registrou.
//   GET              → { eu, entradas }
//   POST   {campos}  → cria uma alteração em nome do usuário logado
//   PUT    ?id=      → edita
//   DELETE ?id=      → exclui
import MarkdownIt from 'markdown-it'
import { sessaoDaRequisicao, vemDoSite } from '../lib/auth.js'
import { listarEntradas, criarEntrada, atualizarEntrada, excluirEntrada, sessaoValida } from '../lib/db.js'
import { CATEGORIAS, campoValido } from '../lib/tipos.js'

const md = new MarkdownIt({ html: false, linkify: true, breaks: true })

const json = (dados, status = 200) =>
  new Response(JSON.stringify(dados), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } })
const erro = (mensagem, status = 400) => json({ erro: mensagem }, status)

function validar(c) {
  const v = {
    data: String(c.data || '').trim(),
    tipo: String(c.tipo || '').trim(),
    campo: String(c.campo || '').trim(),
    operacao: String(c.operacao || '').trim(),
    ambiente: String(c.ambiente || '').trim(),
    chatbot: String(c.chatbot || '').trim(),
    titulo: String(c.titulo || '').trim(),
    detalhes: String(c.detalhes || '')
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v.data) || isNaN(Date.parse(v.data))) return [null, 'Data inválida.']
  if (!CATEGORIAS[v.tipo]) return [null, 'Escolha o tipo de bloco.']
  if (!campoValido(v.tipo, v.campo)) return [null, 'Escolha o que foi alterado.']
  if (!v.ambiente) return [null, 'Informe o ambiente.']
  if (!v.operacao) return [null, 'Informe a operação.']
  if (!v.titulo) return [null, 'Informe o título.']
  if (v.operacao.length > 100 || v.ambiente.length > 100 || v.chatbot.length > 100) return [null, 'Operação, ambiente e chatbot com no máximo 100 caracteres.']
  if (v.titulo.length > 200) return [null, 'Título com no máximo 200 caracteres.']
  if (v.detalhes.length > 20000) return [null, 'Detalhes com no máximo 20.000 caracteres.']
  return [v, null]
}

const comHtml = (e) => ({ ...e, html: md.render(e.detalhes || '') })
const idDe = (request) => new URL(request.url).searchParams.get('id') || ''
const ID_RE = /^[0-9a-f-]{36}$/

async function corpo(request) {
  try {
    return await request.json()
  } catch {
    return {}
  }
}

async function comSessao(request, fn) {
  // Gravações só de páginas do próprio site, e com corpo JSON (um formulário de
  // outro site não consegue mandar application/json sem passar pelo CORS).
  if (request.method !== 'GET') {
    if (!vemDoSite(request)) return erro('Pedido recusado: envie pelo próprio site.', 403)
    const tipo = request.headers.get('content-type') || ''
    if (request.method !== 'DELETE' && !tipo.startsWith('application/json')) return erro('Envie os dados em JSON.', 415)
  }
  const eu = await sessaoDaRequisicao(request)
  if (!eu) return erro('Sessão expirada. Entre de novo.', 401)
  try {
    // O cookie só vale se o usuário ainda existe e não saiu (versão da sessão no banco).
    if (!(await sessaoValida(eu))) return erro('Sessão expirada. Entre de novo.', 401)
    return await fn(eu)
  } catch (e) {
    console.error(e)
    return erro('Erro no servidor. Tente de novo em instantes.', 500)
  }
}

export function GET(request) {
  return comSessao(request, async (eu) => json({ eu: { u: eu.u, nome: eu.nome }, entradas: (await listarEntradas()).map(comHtml) }))
}

export function POST(request) {
  return comSessao(request, async (eu) => {
    const [v, msg] = validar(await corpo(request))
    if (msg) return erro(msg)
    return json({ entrada: comHtml(await criarEntrada({ ...v, membro: eu.u })) }, 201)
  })
}

export function PUT(request) {
  return comSessao(request, async (eu) => {
    const id = idDe(request)
    if (!ID_RE.test(id)) return erro('Alteração não encontrada.', 404)
    const [v, msg] = validar(await corpo(request))
    if (msg) return erro(msg)
    const e = await atualizarEntrada(id, eu.u, { ...v, atualizado_em: new Date().toISOString(), editado_por: eu.u })
    if (e === 'outro') return erro('Só quem registrou a alteração pode editá-la.', 403)
    return e ? json({ entrada: comHtml(e) }) : erro('Alteração não encontrada.', 404)
  })
}

export function DELETE(request) {
  return comSessao(request, async (eu) => {
    const id = idDe(request)
    if (!ID_RE.test(id)) return erro('Alteração não encontrada.', 404)
    const r = await excluirEntrada(id, eu.u)
    if (r === 'ok') return json({ ok: true })
    if (r === 'outro') return erro('Só quem registrou a alteração pode excluí-la.', 403)
    return erro('Alteração não encontrada.', 404)
  })
}

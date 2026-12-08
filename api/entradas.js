// /api/entradas — todos veem tudo; cada um edita e exclui só o que registrou.
//   GET              → { eu, entradas }
//   POST   {campos}  → cria uma alteração em nome do usuário logado
//   PUT    ?id=      → edita
//   DELETE ?id=      → exclui
import MarkdownIt from 'markdown-it'
import { json, erro, corpo, comSessao } from '../lib/http.js'
import { listarEntradas, criarEntrada, atualizarEntrada, excluirEntrada } from '../lib/db.js'
import { validarEntrada as validar } from '../lib/validar.js'

const md = new MarkdownIt({ html: false, linkify: true, breaks: true })

const comHtml = (e) => ({ ...e, html: md.render(e.detalhes || '') })
const idDe = (request) => new URL(request.url).searchParams.get('id') || ''
const ID_RE = /^[0-9a-f-]{36}$/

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

// /api/entradas — todos veem tudo; cada um edita e exclui só o que registrou.
//   GET ?operacao=&membro=&de=&ate=&busca=&tipo=&campo=&limite=&offset=
//                    → { eu, entradas } — uma página (até 100, padrão 30), mais recentes primeiro;
//                      com offset 0 também { contagem, facetas } para o menu e os filtros
//   GET ?id=         → { eu, entrada } — uma alteração (detalhe e edição)
//   POST   {campos}  → cria uma alteração em nome do usuário logado
//   PUT    ?id=      → edita
//   GET ?lixeira=1   → { eu, entradas } — a lixeira de quem pediu (excluídas há menos de 30 dias)
//   DELETE ?id=      → move para a lixeira
//   DELETE ?id=&definitivo=1 → apaga de vez (só o que já está na lixeira)
//   PATCH  ?id= {restaurar: true} → tira da lixeira
import MarkdownIt from 'markdown-it'
import { json, erro, corpo, comSessao } from '../lib/http.js'
import { listarPagina, contarEntradas, facetasEntradas, buscarEntrada, criarEntrada, atualizarEntrada, moverParaLixeira, restaurarEntrada, excluirDeVez, listarLixeira, normalizarNomes } from '../lib/db.js'
import { validarEntrada as validar } from '../lib/validar.js'

const md = new MarkdownIt({ html: false, linkify: true, breaks: true })

const comHtml = (e) => ({ ...e, html: md.render(e.detalhes || '') })
const idDe = (request) => new URL(request.url).searchParams.get('id') || ''
const ID_RE = /^[0-9a-f-]{36}$/

const DATA_RE = /^\d{4}-\d{2}-\d{2}$/

export function GET(request) {
  return comSessao(request, async (eu) => {
    const q = new URL(request.url).searchParams
    const euApi = { u: eu.u, nome: eu.nome }
    if (q.has('id')) {
      const id = q.get('id')
      const e = ID_RE.test(id) ? await buscarEntrada(id) : null
      return json({ eu: euApi, entrada: e && comHtml(e) })
    }
    if (q.get('lixeira')) return json({ eu: euApi, entradas: (await listarLixeira(eu.u)).map(comHtml) })
    const texto = (k) => (q.get(k) || '').trim().slice(0, 200)
    const data = (k) => (DATA_RE.test(q.get(k) || '') ? q.get(k) : '')
    const filtros = { ambiente: texto('ambiente'), operacao: texto('operacao'), chatbot: texto('chatbot'), membro: texto('membro'), de: data('de'), ate: data('ate'), busca: texto('busca') }
    const limite = q.has('limite') ? Math.min(100, Math.max(0, Math.floor(Number(q.get('limite'))) || 0)) : 30
    const offset = Math.max(0, Math.floor(Number(q.get('offset'))) || 0)
    const [entradas, contagem, facetas] = await Promise.all([
      limite ? listarPagina({ ...filtros, tipo: texto('tipo'), campo: texto('campo'), limite, offset }) : [],
      offset ? null : contarEntradas(filtros),
      offset ? null : facetasEntradas()
    ])
    return json({ eu: euApi, entradas: entradas.map(comHtml), ...(offset ? {} : { contagem, facetas }) })
  })
}

export function POST(request) {
  return comSessao(request, async (eu) => {
    const [v, msg] = validar(await corpo(request))
    if (msg) return erro(msg)
    return json({ entrada: comHtml(await criarEntrada({ ...(await normalizarNomes(v)), membro: eu.u })) }, 201)
  })
}

export function PUT(request) {
  return comSessao(request, async (eu) => {
    const id = idDe(request)
    if (!ID_RE.test(id)) return erro('Alteração não encontrada.', 404)
    const [v, msg] = validar(await corpo(request))
    if (msg) return erro(msg)
    const e = await atualizarEntrada(id, eu.u, { ...(await normalizarNomes(v, id)), atualizado_em: new Date().toISOString(), editado_por: eu.u })
    if (e === 'outro') return erro('Só quem registrou a alteração pode editá-la.', 403)
    return e ? json({ entrada: comHtml(e) }) : erro('Alteração não encontrada.', 404)
  })
}

const respostaLixeira = (r, acao) =>
  r === 'ok' ? json({ ok: true }) : r === 'outro' ? erro(`Só quem registrou a alteração pode ${acao}.`, 403) : erro('Alteração não encontrada.', 404)

export function DELETE(request) {
  return comSessao(request, async (eu) => {
    const id = idDe(request)
    if (!ID_RE.test(id)) return erro('Alteração não encontrada.', 404)
    if (new URL(request.url).searchParams.get('definitivo')) return respostaLixeira(await excluirDeVez(id, eu.u), 'excluí-la')
    return respostaLixeira(await moverParaLixeira(id, eu.u), 'excluí-la')
  })
}

export function PATCH(request) {
  return comSessao(request, async (eu) => {
    const id = idDe(request)
    if (!ID_RE.test(id)) return erro('Alteração não encontrada.', 404)
    const c = await corpo(request)
    if (c.restaurar !== true) return erro('Nada para fazer.')
    return respostaLixeira(await restaurarEntrada(id, eu.u), 'restaurá-la')
  })
}

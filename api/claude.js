// /api/claude — usada pela skill do Claude, com o token pessoal do usuário
// (cabeçalho "Authorization: Bearer cldv_…", gerado na página /claude).
//   GET                                   → { eu, hoje, categorias, ambientes, operacoes, chatbots }
//   GET ?historico=1&operacao=&ambiente=&chatbot=&limite=  → { entradas } (as mais recentes)
//       &resumo=1                     → só id, data, quem, bloco, campo e título (economiza tokens)
//   GET ?ids=id1,id2                      → { entradas } completas, até 10, para abrir o que o resumo apontou
//   POST {campos}                         → registra em nome do dono do token, com origem 'claude'
//   PUT  ?id= {campos}                    → edita, só as alterações do dono do token
// Não exclui nada. Não usa o cookie: uma página de outro site não consegue agir por ninguém aqui.
import { ipAddress } from '@vercel/functions'
import { hashTokenClaude, tokenDaRequisicao } from '../lib/auth.js'
import { json, erro, corpo } from '../lib/http.js'
import { atualizarEntrada, buscarEntrada, consumirTentativa, criarEntrada, facetasEntradas, listarPagina, normalizarNomes, usuarioDoToken } from '../lib/db.js'
import { CATEGORIAS } from '../lib/tipos.js'
import { validarEntrada } from '../lib/validar.js'

const ID_RE = /^[0-9a-f-]{36}$/
const MAX_IDS = 10
const hoje = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' })
const endereco = (request, id) => `${new URL(request.url).origin}/alteracao?id=${id}`

// Catálogo enxuto: o que o Claude precisa para escolher bloco, campo e modelo dos Detalhes.
const catalogo = Object.fromEntries(
  Object.entries(CATEGORIAS).map(([k, c]) => [k, { rotulo: c.rotulo, campos: Object.fromEntries(Object.entries(c.campos).map(([ck, f]) => [ck, { rotulo: f.rotulo, modelo: f.modelo }])) }])
)

async function comToken(request, fn) {
  try {
    const ip = ipAddress(request) || 'sem-ip'
    if (!(await consumirTentativa(`claude:ip:${ip}`, 120, 10 * 60))) return erro('Muitos pedidos. Espere alguns minutos.', 429)
    const token = tokenDaRequisicao(request)
    const eu = token && (await usuarioDoToken(await hashTokenClaude(token)))
    if (!eu) return erro('Token inválido ou revogado. Gere outro na página /claude do changelog.', 401)
    if (request.method !== 'GET') {
      if (!(request.headers.get('content-type') || '').startsWith('application/json')) return erro('Envie os dados em JSON.', 415)
      if (!(await consumirTentativa(`claude:u:${eu.u}`, 60, 60 * 60))) return erro('Limite de 60 gravações por hora atingido.', 429)
    }
    return await fn(eu)
  } catch (e) {
    console.error(e)
    return erro('Erro no servidor. Tente de novo em instantes.', 500)
  }
}

export function GET(request) {
  return comToken(request, async (eu) => {
    const q = new URL(request.url).searchParams
    if (q.has('ids')) {
      const ids = [...new Set(String(q.get('ids')).split(',').map((s) => s.trim().toLowerCase()).filter(Boolean))]
      if (!ids.length || ids.length > MAX_IDS || !ids.every((id) => ID_RE.test(id))) return erro(`Informe de 1 a ${MAX_IDS} ids válidos, separados por vírgula.`)
      const achadas = (await Promise.all(ids.map(buscarEntrada))).filter(Boolean)
      return json({ entradas: achadas.map((e) => ({ ...e, url: endereco(request, e.id) })) })
    }
    if (q.get('historico')) {
      const texto = (k) => String(q.get(k) || '').trim().slice(0, 100)
      const limite = Math.min(50, Math.max(1, Math.floor(Number(q.get('limite'))) || 20))
      const f = { operacao: texto('operacao'), ambiente: texto('ambiente'), chatbot: texto('chatbot'), limite }
      const entradas = await listarPagina(f)
      if (q.get('resumo')) {
        // Uma linha por alteração, sem Detalhes. O que já veio no filtro não se repete.
        return json({
          entradas: entradas.map((e) => ({
            id: e.id, data: e.data, quem: e.nomeMembro, tipo: e.tipo, campo: e.campo, titulo: e.titulo,
            ...(f.ambiente ? {} : { ambiente: e.ambiente }),
            ...(f.operacao ? {} : { operacao: e.operacao }),
            ...(f.chatbot ? {} : { chatbot: e.chatbot })
          }))
        })
      }
      return json({ entradas: entradas.map((e) => ({ ...e, url: endereco(request, e.id) })) })
    }
    const { ambientes, operacoes, chatbots } = await facetasEntradas()
    return json({ eu, hoje: hoje(), categorias: catalogo, ambientes, operacoes, chatbots })
  })
}

export function POST(request) {
  return comToken(request, async (eu) => {
    const c = await corpo(request)
    const [v, msg] = validarEntrada({ ...c, data: c.data || hoje() })
    if (msg) return erro(msg)
    const e = await criarEntrada({ ...(await normalizarNomes(v)), membro: eu.u, origem: 'claude' })
    return json({ entrada: e, url: endereco(request, e.id) }, 201)
  })
}

export function PUT(request) {
  return comToken(request, async (eu) => {
    const id = new URL(request.url).searchParams.get('id') || ''
    if (!ID_RE.test(id)) return erro('Alteração não encontrada.', 404)
    const [v, msg] = validarEntrada(await corpo(request))
    if (msg) return erro(msg)
    const e = await atualizarEntrada(id, eu.u, { ...(await normalizarNomes(v, id)), atualizado_em: new Date().toISOString(), editado_por: eu.u })
    if (e === 'outro') return erro('Só quem registrou a alteração pode editá-la.', 403)
    return e ? json({ entrada: e, url: endereco(request, e.id) }) : erro('Alteração não encontrada.', 404)
  })
}

// /api/tokens — tokens pessoais do Claude do usuário logado (página /claude).
//   GET           → { tokens }
//   POST {nome}   → { token, item }: o token só aparece nesta resposta
//   DELETE ?id=   → revoga (só os próprios)
import { json, erro, corpo, comSessao } from '../lib/http.js'
import { novoTokenClaude, hashTokenClaude } from '../lib/auth.js'
import { listarTokens, salvarToken, revogarToken } from '../lib/db.js'

const ID_RE = /^[0-9a-f-]{36}$/

export function GET(request) {
  return comSessao(request, async (eu) => json({ tokens: await listarTokens(eu.u) }))
}

export function POST(request) {
  return comSessao(request, async (eu) => {
    const nome = String((await corpo(request)).nome || '').trim()
    if (!nome) return erro('Dê um nome ao token (por exemplo, o computador onde ele vai ficar).')
    if (nome.length > 60) return erro('Nome com no máximo 60 caracteres.')
    const token = novoTokenClaude()
    const item = await salvarToken(eu.u, nome, await hashTokenClaude(token), token.slice(-4))
    if (item === 'limite') return erro('Você já tem 10 tokens. Revogue um que não usa mais.', 409)
    return json({ token, item }, 201)
  })
}

export function DELETE(request) {
  return comSessao(request, async (eu) => {
    const id = new URL(request.url).searchParams.get('id') || ''
    if (!ID_RE.test(id) || !(await revogarToken(id, eu.u))) return erro('Token não encontrado.', 404)
    return json({ ok: true })
  })
}

// Respostas JSON e sessão por cookie, comuns às rotas usadas pelas páginas do site.
import { sessaoDaRequisicao, vemDoSite } from './auth.js'
import { sessaoValida } from './db.js'

export const json = (dados, status = 200) =>
  new Response(JSON.stringify(dados), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } })
export const erro = (mensagem, status = 400) => json({ erro: mensagem }, status)

export async function corpo(request) {
  try {
    return await request.json()
  } catch {
    return {}
  }
}

export async function comSessao(request, fn) {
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
    // Também traz do banco se é administrador (nunca do cookie nem do nome do usuário).
    const s = await sessaoValida(eu)
    if (!s) return erro('Sessão expirada. Entre de novo.', 401)
    return await fn({ ...eu, admin: s.admin })
  } catch (e) {
    console.error(e)
    return erro('Erro no servidor. Tente de novo em instantes.', 500)
  }
}

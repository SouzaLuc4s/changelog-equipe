import { cookieSair, sessaoDaRequisicao, vemDoSite, recusado } from '../lib/auth.js'
import { encerrarSessoes } from '../lib/db.js'

const paraLogin = () => new Response(null, { status: 303, headers: { Location: '/login', 'Set-Cookie': cookieSair() } })

// Sair (POST, vindo do botão do site): encerra todas as sessões do usuário no banco,
// então um cookie copiado deixa de valer. Só aceita o pedido vindo do próprio site.
export async function POST(request) {
  if (!vemDoSite(request)) return recusado()
  const eu = await sessaoDaRequisicao(request)
  if (eu) {
    try {
      await encerrarSessoes(eu.u)
    } catch (e) {
      console.error('logout:', e)
    }
  }
  return paraLogin()
}

// Endereço antigo: só apaga o cookie deste navegador, e só se o pedido não veio
// de um link de outro site (senão qualquer página poderia deslogar quem a abrisse).
export function GET(request) {
  if (!vemDoSite(request)) return new Response(null, { status: 303, headers: { Location: '/' } })
  return paraLogin()
}

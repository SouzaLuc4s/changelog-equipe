import { cookieSair, sessaoDaRequisicao } from '../lib/auth.js'
import { encerrarSessoes } from '../lib/db.js'

const paraLogin = () => new Response(null, { status: 303, headers: { Location: '/login', 'Set-Cookie': cookieSair() } })

// Sair (POST, vindo do botão do site): encerra todas as sessões do usuário no banco,
// então um cookie copiado deixa de valer. O cookie SameSite=Lax não vai em POST de
// outro site, então uma página externa não consegue deslogar ninguém.
export async function POST(request) {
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

// Endereço antigo: só apaga o cookie deste navegador.
export function GET() {
  return paraLogin()
}

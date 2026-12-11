// Testes das rotas da API, sem rede e sem banco: o pacote do Supabase é trocado por
// tests/supabase-falso.mjs. Rode com "npm test". Sai com código 1 se algo falhar.
import { registerHooks } from 'node:module'
const FALSO = new URL('./supabase-falso.mjs', import.meta.url).href
registerHooks({ resolve: (s, c, n) => (s === '@supabase/supabase-js' ? { url: FALSO, shortCircuit: true } : n(s, c)) })
process.env.SUPABASE_URL = 'x'; process.env.SUPABASE_SERVICE_ROLE_KEY = 'y'; process.env.AUTH_SECRET = 'z'.repeat(40)
const R = new URL('../', import.meta.url).href
const claude = await import(R + 'api/claude.js')
const tokens = await import(R + 'api/tokens.js')
const entradas = await import(R + 'api/entradas.js')
const { criarToken } = await import(R + 'lib/auth.js')
const { db } = await import(FALSO)

const base = 'https://changelog-equipe.vercel.app'
const cookie = async (u) => `cl_sessao=${await criarToken({ u, nome: u, v: 0 }, process.env.AUTH_SECRET)}`
const req = (url, { metodo = 'GET', corpo, h = {} } = {}) => new Request(base + url, { method: metodo, headers: { 'x-real-ip': '1.2.3.4', ...(corpo ? { 'content-type': 'application/json' } : {}), ...h }, body: corpo ? JSON.stringify(corpo) : undefined })
let falhas = 0
const conf = async (nome, p, status, teste = () => true) => {
  const r = await p; const d = await r.clone().json().catch(() => null)
  const ok = r.status === status && teste(d)
  if (!ok) falhas++
  console.log(ok ? 'ok  ' : 'FALHA', nome, r.status, ok ? '' : JSON.stringify(d).slice(0, 200))
  return d
}

const cL = await cookie('lucas'), cM = await cookie('maria')
const site = { 'sec-fetch-site': 'same-origin' }
await conf('claude sem token', claude.GET(req('/api/claude')), 401)
await conf('claude com cookie, sem token', claude.GET(req('/api/claude', { h: { cookie: cL } })), 401)
await conf('token sem sessão', tokens.POST(req('/api/tokens', { metodo: 'POST', corpo: { nome: 'x' }, h: site })), 401)
await conf('token de outro site', tokens.POST(req('/api/tokens', { metodo: 'POST', corpo: { nome: 'x' }, h: { cookie: cL, 'sec-fetch-site': 'cross-site' } })), 403)
await conf('token sem nome', tokens.POST(req('/api/tokens', { metodo: 'POST', corpo: { nome: ' ' }, h: { cookie: cL, ...site } })), 400)
const g = await conf('gera token lucas', tokens.POST(req('/api/tokens', { metodo: 'POST', corpo: { nome: 'Notebook' }, h: { cookie: cL, ...site } })), 201, (d) => /^cldv_[A-Za-z0-9_-]{43}$/.test(d.token) && d.item.final === d.token.slice(-4))
const TL = g.token
console.log('     no banco só o hash:', !JSON.stringify(db.tokens_claude).includes(TL), db.tokens_claude[0].hash.length === 64)
const gm = await conf('gera token maria', tokens.POST(req('/api/tokens', { metodo: 'POST', corpo: { nome: 'PC' }, h: { cookie: cM, ...site } })), 201)
await conf('lista só os meus, sem hash', tokens.GET(req('/api/tokens', { h: { cookie: cL } })), 200, (d) => d.tokens.length === 1 && d.tokens[0].nome === 'Notebook' && !('hash' in d.tokens[0]))
await conf('maria não revoga o do lucas', tokens.DELETE(req(`/api/tokens?id=${g.item.id}`, { metodo: 'DELETE', h: { cookie: cM, ...site } })), 404)

const B = (t) => ({ authorization: `Bearer ${t}` })
await conf('token falso', claude.GET(req('/api/claude', { h: B('cldv_' + 'A'.repeat(43)) })), 401)
await conf('catálogo', claude.GET(req('/api/claude', { h: B(TL) })), 200, (d) => d.eu.u === 'lucas' && d.categorias.agente.campos.prompt.modelo && d.operacoes.includes('Bela Car') && /^\d{4}-\d{2}-\d{2}$/.test(d.hoje))
console.log('     último uso marcado:', !!db.tokens_claude[0].usado_em)
const novo = { tipo: 'agente', campo: 'prompt', ambiente: 'genesistelecom', operacao: 'Bela Car', chatbot: 'SDR', titulo: 'Prompt ajustado', detalhes: '## Motivo\nteste ç ã' }
await conf('sem content-type json', claude.POST(new Request(base + '/api/claude', { method: 'POST', headers: { ...B(TL), 'content-type': 'text/plain' }, body: JSON.stringify(novo) })), 415)
await conf('sem ambiente', claude.POST(req('/api/claude', { metodo: 'POST', corpo: { ...novo, ambiente: '' }, h: B(TL) })), 400, (d) => d.erro === 'Informe o ambiente.')
await conf('campo inválido', claude.POST(req('/api/claude', { metodo: 'POST', corpo: { ...novo, campo: 'xyz' }, h: B(TL) })), 400)
const c = await conf('registra (data padrão hoje)', claude.POST(req('/api/claude', { metodo: 'POST', corpo: { ...novo, membro: 'maria' }, h: B(TL) })), 201, (d) => d.entrada.membro === 'lucas' && d.entrada.data && d.url.endsWith(`/alteracao?id=${d.entrada.id}`) && d.entrada.detalhes.includes('ç ã'))
await conf('edita a própria', claude.PUT(req(`/api/claude?id=${c.entrada.id}`, { metodo: 'PUT', corpo: { ...novo, data: '2026-12-08', titulo: 'Editado' }, h: B(TL) })), 200, (d) => d.entrada.titulo === 'Editado' && d.entrada.editadoPor === 'lucas')
await conf('não edita a da maria', claude.PUT(req('/api/claude?id=22222222-2222-4222-8222-222222222222', { metodo: 'PUT', corpo: { ...novo, data: '2026-12-08' }, h: B(TL) })), 403)
console.log('     título da maria intacto:', db.entradas[0].titulo === 'De Maria')
await conf('maria não edita a do lucas', claude.PUT(req(`/api/claude?id=${c.entrada.id}`, { metodo: 'PUT', corpo: { ...novo, data: '2026-12-08' }, h: B(gm.token) })), 403)
await conf('sem DELETE', Promise.resolve(typeof claude.DELETE === 'undefined' ? new Response('{}', { status: 405 }) : claude.DELETE(req('/api/claude'))), 405)
await conf('histórico por chatbot (sem caixa)', claude.GET(req('/api/claude?historico=1&chatbot=sdr&limite=1', { h: B(TL) })), 200, (d) => d.entradas.length === 1 && d.entradas[0].url)
await conf('histórico sem acento e com espaços', claude.GET(req('/api/claude?historico=1&operacao=' + encodeURIComponent('  béla   CAR ') + '&limite=50', { h: B(TL) })), 200, (d) => d.entradas.length === 2)
await conf('resumo: sem Detalhes e sem repetir o filtro', claude.GET(req('/api/claude?historico=1&resumo=1&operacao=Bela%20Car', { h: B(TL) })), 200, (d) => d.entradas.length === 2 && d.entradas.every((e) => e.id && e.data && e.quem && e.tipo && e.campo && e.titulo && !('detalhes' in e) && !('operacao' in e) && !('url' in e) && 'chatbot' in e))
await conf('resumo: quem é o nome do membro', claude.GET(req('/api/claude?historico=1&resumo=1&chatbot=sdr', { h: B(TL) })), 200, (d) => d.entradas.some((e) => e.id === '22222222-2222-4222-8222-222222222222' && e.quem && !('chatbot' in e) && 'operacao' in e))
await conf('ids: abre as completas', claude.GET(req('/api/claude?ids=22222222-2222-4222-8222-222222222222,' + c.entrada.id.toUpperCase(), { h: B(TL) })), 200, (d) => d.entradas.length === 2 && d.entradas.every((e) => 'detalhes' in e && e.url))
await conf('ids: repetido conta uma vez', claude.GET(req('/api/claude?ids=22222222-2222-4222-8222-222222222222,22222222-2222-4222-8222-222222222222', { h: B(TL) })), 200, (d) => d.entradas.length === 1)
await conf('ids: inexistente fica de fora', claude.GET(req('/api/claude?ids=99999999-9999-4999-8999-999999999999', { h: B(TL) })), 200, (d) => d.entradas.length === 0)
await conf('ids: inválido', claude.GET(req('/api/claude?ids=abc', { h: B(TL) })), 400)
await conf('ids: vazio', claude.GET(req('/api/claude?ids=', { h: B(TL) })), 400)
await conf('ids: mais de 10', claude.GET(req('/api/claude?ids=' + Array.from({ length: 11 }, (_, i) => '22222222-2222-4222-8222-222222222222'.slice(0, -2) + String(i).padStart(2, '0')).join(','), { h: B(TL) })), 400)
await conf('ids: sem token', claude.GET(req('/api/claude?ids=22222222-2222-4222-8222-222222222222')), 401)
await conf('histórico com curinga literal', claude.GET(req('/api/claude?historico=1&chatbot=%25', { h: B(TL) })), 200, (d) => d.entradas.length === 0)
await conf('site: página 1 com contagem e nomes', entradas.GET(req('/api/entradas', { h: { cookie: cL } })), 200, (d) => d.entradas.length === 2 && d.contagem.reduce((s, c) => s + c.n, 0) === 2 && d.facetas.operacoes.includes('Bela Car') && d.facetas.membros.length === 2 && d.entradas[0].html)
await conf('origem: Claude e site', entradas.GET(req('/api/entradas', { h: { cookie: cL } })), 200, (d) => d.entradas.find((e) => e.id === c.entrada.id).origem === 'claude' && d.entradas.find((e) => e.membro === 'maria').origem === 'site')
for (let i = 0; i < 40; i++) await entradas.POST(req('/api/entradas', { metodo: 'POST', corpo: { ...novo, data: '2026-11-' + String(1 + (i % 28)).padStart(2, '0'), titulo: 'Lote ' + i, chatbot: i % 2 ? 'Par' : 'Impar' }, h: { cookie: cL, ...site } }))
const p1 = await conf('página de 30', entradas.GET(req('/api/entradas', { h: { cookie: cL } })), 200, (d) => d.entradas.length === 30 && d.contagem.reduce((s, x) => s + x.n, 0) === 42)
await conf('segunda página sem repetir, sem contagem', entradas.GET(req('/api/entradas?offset=30', { h: { cookie: cL } })), 200, (d) => d.entradas.length === 12 && !d.contagem && !d.entradas.some((e) => p1.entradas.some((x) => x.id === e.id)))
await conf('ordem: mais recentes primeiro', Promise.resolve(new Response(JSON.stringify(p1), { status: 200 })), 200, (d) => d.entradas.every((e, i, l) => !i || l[i - 1].data >= e.data))
await conf('limite máximo 100', entradas.GET(req('/api/entradas?limite=500', { h: { cookie: cL } })), 200, (d) => d.entradas.length === 42)
await conf('limite 0: só números e nomes', entradas.GET(req('/api/entradas?limite=0', { h: { cookie: cL } })), 200, (d) => d.entradas.length === 0 && d.contagem.length && d.facetas)
await conf('busca sem diferenciar maiúsculas', entradas.GET(req('/api/entradas?busca=LOTE%201', { h: { cookie: cL } })), 200, (d) => d.entradas.length === 11 && d.contagem.reduce((s, x) => s + x.n, 0) === 11)
await conf('filtro chatbot por busca e membro', entradas.GET(req('/api/entradas?membro=maria', { h: { cookie: cL } })), 200, (d) => d.entradas.length === 1)
await conf('filtro por menu (tipo) não muda contagem', entradas.GET(req('/api/entradas?tipo=condicao', { h: { cookie: cL } })), 200, (d) => d.entradas.length === 0 && d.contagem.reduce((s, x) => s + x.n, 0) === 42)
await conf('filtro de datas (de e até)', entradas.GET(req('/api/entradas?de=2026-11-10&ate=2026-11-12&limite=100', { h: { cookie: cL } })), 200, (d) => d.entradas.length > 0 && d.entradas.every((e) => e.data >= '2026-11-10' && e.data <= '2026-11-12') && d.contagem.reduce((s, x) => s + x.n, 0) === d.entradas.length)
await conf('datas inválidas ignoradas', entradas.GET(req('/api/entradas?de=ontem&limite=100', { h: { cookie: cL } })), 200, (d) => d.entradas.length === 42)
await conf('por id', entradas.GET(req('/api/entradas?id=' + c.entrada.id, { h: { cookie: cL } })), 200, (d) => d.entrada.id === c.entrada.id && d.entrada.html && d.entrada.origem === 'claude')
await conf('id inexistente', entradas.GET(req('/api/entradas?id=99999999-9999-4999-8999-999999999999', { h: { cookie: cL } })), 200, (d) => d.entrada === null)
await conf('id malformado', entradas.GET(req('/api/entradas?id=xyz', { h: { cookie: cL } })), 200, (d) => d.entrada === null)
await conf('site não força origem', entradas.POST(req('/api/entradas', { metodo: 'POST', corpo: { ...novo, data: '2026-12-08', origem: 'claude' }, h: { cookie: cL, ...site } })), 201, (d) => d.entrada.origem === 'site')
await conf('editar pelo site mantém origem Claude', entradas.PUT(req('/api/entradas?id=' + c.entrada.id, { metodo: 'PUT', corpo: { ...novo, data: '2026-12-08' }, h: { cookie: cL, ...site } })), 200, (d) => d.entrada.origem === 'claude')
await conf('catálogo do Claude com nomes do banco', claude.GET(req('/api/claude', { h: B(gm.token) })), 200, (d) => d.chatbots.includes('Par') && d.operacoes.includes('Bela Car'))
await conf('site: registrar sem ambiente', entradas.POST(req('/api/entradas', { metodo: 'POST', corpo: { ...novo, data: '2026-12-08', ambiente: '' }, h: { cookie: cL, ...site } })), 400)
await conf('grafia existente ao registrar (site)', entradas.POST(req('/api/entradas', { metodo: 'POST', corpo: { ...novo, data: '2026-12-08', operacao: 'BELA  car', ambiente: ' GenesisTelecom ', chatbot: 'sdr' }, h: { cookie: cL, ...site } })), 201, (d) => d.entrada.operacao === 'Bela Car' && d.entrada.ambiente === 'genesistelecom' && d.entrada.chatbot === 'SDR')
const nv = await conf('nome novo fica como digitado, sem espaços sobrando (Claude)', claude.POST(req('/api/claude', { metodo: 'POST', corpo: { ...novo, operacao: '  V1   Prime ', ambiente: 'Vix', chatbot: 'Atendimento  SDR' }, h: B(gm.token) })), 201, (d) => d.entrada.operacao === 'V1 Prime' && d.entrada.ambiente === 'Vix' && d.entrada.chatbot === 'Atendimento SDR')
await conf('grafia existente ao registrar (Claude)', claude.POST(req('/api/claude', { metodo: 'POST', corpo: { ...novo, operacao: 'v1 prime', ambiente: 'VIX', chatbot: 'atendimento sdr' }, h: B(gm.token) })), 201, (d) => d.entrada.operacao === 'V1 Prime' && d.entrada.ambiente === 'Vix')
await conf('editar a única com a grafia: pode trocar a caixa', claude.PUT(req('/api/claude?id=' + nv.entrada.id, { metodo: 'PUT', corpo: { ...novo, data: '2026-12-08', operacao: 'Bela Car', ambiente: 'genesistelecom', chatbot: 'Bot Único' }, h: B(gm.token) })), 200, (d) => d.entrada.chatbot === 'Bot Único')
await conf('filtro por ambiente (sem caixa)', entradas.GET(req('/api/entradas?ambiente=vix', { h: { cookie: cL } })), 200, (d) => d.entradas.length === 1 && d.entradas[0].ambiente === 'Vix' && d.contagem.reduce((s, x) => s + x.n, 0) === 1)
await conf('filtro por chatbot', entradas.GET(req('/api/entradas?chatbot=PAR&limite=100', { h: { cookie: cL } })), 200, (d) => d.entradas.length === 20 && d.entradas.every((e) => e.chatbot === 'Par'))
await conf('filtros juntos', entradas.GET(req('/api/entradas?chatbot=par&ambiente=vix', { h: { cookie: cL } })), 200, (d) => d.entradas.length === 0)
db.entradas.push({ ...db.entradas[0], id: '55555555-5555-4555-8555-555555555555', operacao: 'BELA CAR', chatbot: 'Sdr' })
await conf('nomes do filtro sem repetir grafia', entradas.GET(req('/api/entradas?limite=0', { h: { cookie: cL } })), 200, (d) => d.facetas.operacoes.filter((o) => o.toLowerCase() === 'bela car').length === 1 && d.facetas.chatbots.filter((o) => o.toLowerCase() === 'sdr').length === 1)
// ---- lixeira: só "lucas" (PODEM_EXCLUIR em lib/auth.js) exclui, de qualquer pessoa ----
await conf('lista diz quem pode excluir', entradas.GET(req('/api/entradas?limite=0', { h: { cookie: cL } })), 200, (d) => d.eu.podeExcluir === true)
await conf('maria não pode excluir', entradas.GET(req('/api/entradas?limite=0', { h: { cookie: cM } })), 200, (d) => d.eu.podeExcluir === false)
const daMaria = await conf('maria registra uma', entradas.POST(req('/api/entradas', { metodo: 'POST', corpo: { ...novo, data: '2026-12-08', titulo: 'Da Maria para excluir' }, h: { cookie: cM, ...site } })), 201)
await conf('maria não exclui nem a própria', entradas.DELETE(req('/api/entradas?id=' + daMaria.entrada.id, { metodo: 'DELETE', h: { cookie: cM, ...site } })), 403)
await conf('lucas exclui a da maria', entradas.DELETE(req('/api/entradas?id=' + daMaria.entrada.id, { metodo: 'DELETE', h: { cookie: cL, ...site } })), 200)
await conf('lixeira mostra a da maria para o lucas', entradas.GET(req('/api/entradas?lixeira=1', { h: { cookie: cL } })), 200, (d) => d.entradas.some((e) => e.id === daMaria.entrada.id && e.membro === 'maria'))
await conf('maria não restaura a própria', entradas.PATCH(req('/api/entradas?id=' + daMaria.entrada.id, { metodo: 'PATCH', corpo: { restaurar: true }, h: { cookie: cM, ...site } })), 403)
await conf('lucas restaura a da maria', entradas.PATCH(req('/api/entradas?id=' + daMaria.entrada.id, { metodo: 'PATCH', corpo: { restaurar: true }, h: { cookie: cL, ...site } })), 200)
await conf('maria continua editando a própria', entradas.PUT(req('/api/entradas?id=' + daMaria.entrada.id, { metodo: 'PUT', corpo: { ...novo, data: '2026-12-08', titulo: 'Editada pela Maria' }, h: { cookie: cM, ...site } })), 200)
await conf('lucas não edita a da maria', entradas.PUT(req('/api/entradas?id=' + daMaria.entrada.id, { metodo: 'PUT', corpo: { ...novo, data: '2026-12-08' }, h: { cookie: cL, ...site } })), 403)
await entradas.DELETE(req('/api/entradas?id=' + daMaria.entrada.id, { metodo: 'DELETE', h: { cookie: cL, ...site } }))
await entradas.DELETE(req('/api/entradas?id=' + daMaria.entrada.id + '&definitivo=1', { metodo: 'DELETE', h: { cookie: cL, ...site } }))

const lx = await conf('para a lixeira: registra uma', entradas.POST(req('/api/entradas', { metodo: 'POST', corpo: { ...novo, data: '2026-12-08', titulo: 'Vai para a lixeira', operacao: 'Só Lixo' }, h: { cookie: cL, ...site } })), 201)
const idL = lx.entrada.id
const totalAntes = (await (await entradas.GET(req('/api/entradas?limite=0', { h: { cookie: cL } }))).json()).contagem.reduce((s, x) => s + x.n, 0)
await conf('maria não manda a do lucas para a lixeira', entradas.DELETE(req('/api/entradas?id=' + idL, { metodo: 'DELETE', h: { cookie: cM, ...site } })), 403)
await conf('excluir de vez fora da lixeira: não', entradas.DELETE(req('/api/entradas?id=' + idL + '&definitivo=1', { metodo: 'DELETE', h: { cookie: cL, ...site } })), 404)
await conf('excluir de outro site: não', entradas.DELETE(req('/api/entradas?id=' + idL, { metodo: 'DELETE', h: { cookie: cL, 'sec-fetch-site': 'cross-site' } })), 403)
await conf('excluir manda para a lixeira', entradas.DELETE(req('/api/entradas?id=' + idL, { metodo: 'DELETE', h: { cookie: cL, ...site } })), 200)
console.log('     continua no banco, com a hora:', !!db.entradas.find((e) => e.id === idL)?.excluido_em)
await conf('some da lista, da contagem e dos nomes', entradas.GET(req('/api/entradas?limite=100', { h: { cookie: cL } })), 200, (d) => !d.entradas.some((e) => e.id === idL) && d.contagem.reduce((s, x) => s + x.n, 0) === totalAntes - 1 && !d.facetas.operacoes.includes('Só Lixo'))
await conf('não abre pelo id', entradas.GET(req('/api/entradas?id=' + idL, { h: { cookie: cL } })), 200, (d) => d.entrada === null)
await conf('não edita na lixeira (site)', entradas.PUT(req('/api/entradas?id=' + idL, { metodo: 'PUT', corpo: { ...novo, data: '2026-12-08' }, h: { cookie: cL, ...site } })), 404)
await conf('some do histórico e do catálogo do Claude', claude.GET(req('/api/claude?historico=1&operacao=' + encodeURIComponent('Só Lixo'), { h: B(TL) })), 200, (d) => d.entradas.length === 0)
await conf('ids: não abre o que está na lixeira', claude.GET(req('/api/claude?ids=' + idL, { h: B(TL) })), 200, (d) => d.entradas.length === 0)
await conf('excluir de novo: não existe', entradas.DELETE(req('/api/entradas?id=' + idL, { metodo: 'DELETE', h: { cookie: cL, ...site } })), 404)
await conf('lixeira do lucas', entradas.GET(req('/api/entradas?lixeira=1', { h: { cookie: cL } })), 200, (d) => d.entradas.length === 1 && d.entradas[0].id === idL && d.entradas[0].excluidoEm && d.entradas[0].html)
await conf('maria não vê a lixeira', entradas.GET(req('/api/entradas?lixeira=1', { h: { cookie: cM } })), 403)
await conf('maria não restaura a do lucas', entradas.PATCH(req('/api/entradas?id=' + idL, { metodo: 'PATCH', corpo: { restaurar: true }, h: { cookie: cM, ...site } })), 403)
await conf('restaurar sem JSON', entradas.PATCH(new Request(base + '/api/entradas?id=' + idL, { method: 'PATCH', headers: { cookie: cL, ...site, 'content-type': 'text/plain' }, body: '{"restaurar":true}' })), 415)
await conf('PATCH sem pedido', entradas.PATCH(req('/api/entradas?id=' + idL, { metodo: 'PATCH', corpo: {}, h: { cookie: cL, ...site } })), 400)
await conf('restaura', entradas.PATCH(req('/api/entradas?id=' + idL, { metodo: 'PATCH', corpo: { restaurar: true }, h: { cookie: cL, ...site } })), 200)
await conf('volta para a lista', entradas.GET(req('/api/entradas?id=' + idL, { h: { cookie: cL } })), 200, (d) => d.entrada?.id === idL && d.entrada.excluidoEm === null)
await conf('restaurar de novo: não existe', entradas.PATCH(req('/api/entradas?id=' + idL, { metodo: 'PATCH', corpo: { restaurar: true }, h: { cookie: cL, ...site } })), 404)
await entradas.DELETE(req('/api/entradas?id=' + idL, { metodo: 'DELETE', h: { cookie: cL, ...site } }))
await conf('maria não apaga de vez a do lucas', entradas.DELETE(req('/api/entradas?id=' + idL + '&definitivo=1', { metodo: 'DELETE', h: { cookie: cM, ...site } })), 403)
await conf('apaga de vez', entradas.DELETE(req('/api/entradas?id=' + idL + '&definitivo=1', { metodo: 'DELETE', h: { cookie: cL, ...site } })), 200)
console.log('     saiu do banco:', !db.entradas.some((e) => e.id === idL))
db.entradas.push({ ...db.entradas[1], id: '66666666-6666-4666-8666-666666666666', membro: 'maria', excluido_em: '2020-01-01T00:00:00Z' }, { ...db.entradas[1], id: '77777777-7777-4777-8777-777777777777', membro: 'maria', excluido_em: new Date(Date.now() - 29 * 864e5).toISOString() })
await conf('mais de 30 dias: apagada ao abrir a lixeira', entradas.GET(req('/api/entradas?lixeira=1', { h: { cookie: cL } })), 200, (d) => d.entradas.length === 1 && d.entradas[0].id.startsWith('7777') && !db.entradas.some((e) => e.id.startsWith('6666')))
await conf('revoga', tokens.DELETE(req(`/api/tokens?id=${g.item.id}`, { metodo: 'DELETE', h: { cookie: cL, ...site } })), 200)
await conf('token revogado não vale', claude.GET(req('/api/claude', { h: B(TL) })), 401)
for (let i = 0; i < 9; i++) await tokens.POST(req('/api/tokens', { metodo: 'POST', corpo: { nome: 'n' + i }, h: { cookie: cL, ...site } }))
await conf('limite de 10 tokens', tokens.POST(req('/api/tokens', { metodo: 'POST', corpo: { nome: 'mais' }, h: { cookie: cL, ...site } })), 201)
await conf('11º token recusado', tokens.POST(req('/api/tokens', { metodo: 'POST', corpo: { nome: 'mais2' }, h: { cookie: cL, ...site } })), 409)
db.limites = {}
for (let i = 0; i < 120; i++) await claude.GET(req('/api/claude', { h: B(gm.token) }))
await conf('limite por IP', claude.GET(req('/api/claude', { h: B(gm.token) })), 429)

// ---- administrador vem do banco, não do nome ----
const uLucas = db.usuarios.find((u) => u.usuario === 'lucas'), uMaria = db.usuarios.find((u) => u.usuario === 'maria')
uLucas.admin = false
await conf('lucas sem a coluna admin não exclui', entradas.DELETE(req('/api/entradas?id=22222222-2222-4222-8222-222222222222', { metodo: 'DELETE', h: { cookie: cL, ...site } })), 403)
uMaria.admin = true
await conf('maria com a coluna admin vê a Lixeira', entradas.GET(req('/api/entradas?lixeira=1', { h: { cookie: cM } })), 200)
uLucas.admin = true; uMaria.admin = false

// ---- login regrava hash de iterações antigas ----
const login = await import(R + 'api/login.js')
const b64 = (b) => Buffer.from(b).toString('base64url')
const hashAntigo = async (senha, it) => {
  const sal = crypto.getRandomValues(new Uint8Array(16))
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(senha), 'PBKDF2', false, ['deriveBits'])
  return `pbkdf2$${it}$${b64(sal)}$${b64(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: sal, iterations: it }, k, 256))}`
}
uMaria.senha_hash = await hashAntigo('senha-da-maria', 210000)
db.limites = {}
const entrar = (senha) => login.POST(new Request(base + '/api/login', { method: 'POST', headers: { 'x-real-ip': '9.9.9.9', ...site }, body: new URLSearchParams({ usuario: 'maria', senha, volta: '/' }) }))
const r1 = await entrar('senha-da-maria')
const ok1 = r1.status === 303 && (r1.headers.get('set-cookie') || '').startsWith('cl_sessao=') && uMaria.senha_hash.startsWith('pbkdf2$600000$')
if (!ok1) falhas++
console.log(ok1 ? 'ok  ' : 'FALHA', 'login com hash antigo entra e regrava com 600 mil', r1.status)
const r2 = await entrar('senha-da-maria')
const ok2 = r2.status === 303 && (r2.headers.get('set-cookie') || '').startsWith('cl_sessao=')
if (!ok2) falhas++
console.log(ok2 ? 'ok  ' : 'FALHA', 'login com o hash novo', r2.status)
const r3 = await entrar('errada')
const ok3 = r3.status === 303 && !r3.headers.get('set-cookie') && r3.headers.get('location').includes('erro=1')
if (!ok3) falhas++
console.log(ok3 ? 'ok  ' : 'FALHA', 'senha errada não entra', r3.status)

console.log(falhas ? `${falhas} FALHA(S)` : 'tudo certo')
process.exitCode = falhas ? 1 : 0

<script setup>
import { computed, onMounted, onBeforeUnmount, ref, nextTick, watch } from 'vue'
import { useRouter } from 'vitepress'
import { CATEGORIAS } from '../../../lib/tipos.js'
import { gerarPdfAlteracao } from './pdf.js'

// A mesma tela serve quatro páginas: a lista (/), o registro (/registrar), o detalhe
// de uma alteração (/alteracao?id=), que é o formulário do registro só para leitura,
// e a conexão com o Claude (/claude), onde cada um gera e revoga os seus tokens.
const props = defineProps({ tela: { type: String, default: 'lista' } })
const registro = computed(() => props.tela === 'registro' || props.tela === 'detalhe') // páginas com o formulário
const conexao = computed(() => props.tela === 'claude')
const lixeira = computed(() => props.tela === 'lixeira')
// Páginas sem a lista (formulário, Claude, lixeira): o menu e o topo levam de volta para ela.
// Os links internos com @click.prevent levam target="_self": assim o roteador do VitePress
// (que captura cliques em links antes do Vue) os ignora, e "Cancelar" no aviso de saída funciona.
const foraDaLista = computed(() => registro.value || conexao.value || lixeira.value)
const detalhe = computed(() => props.tela === 'detalhe')
const vendo = ref(null) // alteração aberta no detalhe
const router = useRouter()
const CHAVE_AVISO = 'cl-aviso'
const aviso = ref('')
let tempoAviso

const eu = ref(null)
const entradas = ref([])
const carregando = ref(true)
const falha = ref('')

// ---- menu lateral (ocultável pelo botão de três barrinhas) ----
const movel = ref(false)
const menuAberto = ref(true)
// Até o estado do menu ser lido, nada desliza: evita o menu abrir e fechar sozinho ao carregar.
const pronto = ref(false)
const CHAVE_MENU = 'cl-menu-aberto'
let mq

function ajustarTela() {
  movel.value = mq.matches
  // No celular o menu começa fechado; no computador vale o que a pessoa deixou da última vez.
  menuAberto.value = movel.value ? false : localStorage.getItem(CHAVE_MENU) !== '0'
}
function alternarMenu() {
  menuAberto.value = !menuAberto.value
  if (!movel.value) localStorage.setItem(CHAVE_MENU, menuAberto.value ? '1' : '0')
}
function fecharMenuMovel() {
  if (movel.value) menuAberto.value = false
}
function teclaEsc(e) {
  if (e.key === 'Escape' && movel.value && menuAberto.value) menuAberto.value = false
}

const sel = ref({ tipo: '', campo: '' })
const abertas = ref(new Set())

function escolherMenu(tipo = '', campo = '') {
  if (foraDaLista.value) {
    const q = new URLSearchParams()
    if (tipo) q.set('tipo', tipo)
    if (campo) q.set('campo', campo)
    sairDoRegistro(q.toString() ? `/?${q}` : '/')
    return
  }
  const mudou = sel.value.tipo !== tipo || sel.value.campo !== campo
  sel.value = { tipo, campo }
  if (tipo) abertas.value = new Set([...abertas.value, tipo])
  fecharMenuMovel()
  if (mudou) carregar()
}
// O nome no topo volta à página inicial: todas as alterações, sem filtro.
function irInicio() {
  if (foraDaLista.value) return sairDoRegistro('/')
  escolherMenu()
  limpar()
  window.scrollTo({ top: 0, behavior: 'auto' })
}
function alternarCategoria(tipo) {
  const s = new Set(abertas.value)
  s.has(tipo) ? s.delete(tipo) : s.add(tipo)
  abertas.value = s
}

// ---- filtros ----
const fAmbiente = ref('')
const operacao = ref('')
const fChatbot = ref('')
const membro = ref('')
const de = ref('')
const ate = ref('')
const busca = ref('')
const abertos = ref(new Set())

// ---- formulário ----
const hoje = () => new Date().toLocaleDateString('sv-SE')
const vazio = () => ({ data: hoje(), tipo: '', campo: '', operacao: '', ambiente: '', chatbot: '', titulo: '', detalhes: '' })
const form = ref(vazio())
const editando = ref(null)
const salvando = ref(false)
const erroForm = ref('')
const refForm = ref(null)
let formInicial = ''

const rotuloCampo = (e) => CATEGORIAS[e.tipo]?.campos[e.campo]?.rotulo || e.campo || '—'
const modelos = Object.values(CATEGORIAS).flatMap((c) => Object.values(c.campos).map((f) => f.modelo.trim()))

async function api(metodo, url, corpo) {
  const r = await fetch(url, {
    method: metodo,
    headers: corpo ? { 'content-type': 'application/json' } : {},
    body: corpo ? JSON.stringify(corpo) : undefined,
    credentials: 'same-origin'
  })
  if (r.status === 401) {
    window.location.href = '/login?volta=/'
    throw new Error('Sessão expirada.')
  }
  const dados = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(dados.erro || `Erro ${r.status}`)
  return dados
}

// A lista vem do banco aos poucos: uma página por vez, já filtrada, com os números do
// menu lateral e os nomes usados nos filtros.
const POR_PAGINA = 30
const contagemBanco = ref([]) // [{ tipo, campo, n }] com os filtros atuais (sem o menu)
const facetas = ref({ operacoes: [], ambientes: [], chatbots: [], membros: [] })
const carregandoMais = ref(false)

function parametros(extra) {
  const q = new URLSearchParams()
  const f = { ambiente: fAmbiente.value, operacao: operacao.value, chatbot: fChatbot.value, membro: membro.value, de: de.value, ate: ate.value, busca: busca.value.trim(), tipo: sel.value.tipo, campo: sel.value.campo, ...extra }
  for (const [k, v] of Object.entries(f)) if (v !== '' && v != null) q.set(k, v)
  return q
}

let pedido = 0 // só a resposta do último pedido vale (filtros mudando rápido)
async function carregar() {
  const meu = ++pedido
  carregando.value = true
  falha.value = ''
  try {
    const d = await api('GET', `/api/entradas?${parametros({ limite: POR_PAGINA })}`)
    if (meu !== pedido) return
    eu.value = d.eu
    entradas.value = d.entradas
    contagemBanco.value = d.contagem
    facetas.value = d.facetas
  } catch (e) {
    if (meu === pedido) falha.value = e.message
  } finally {
    if (meu === pedido) carregando.value = false
  }
}

async function carregarMais() {
  const meu = pedido
  carregandoMais.value = true
  try {
    const d = await api('GET', `/api/entradas?${parametros({ limite: POR_PAGINA, offset: entradas.value.length })}`)
    if (meu !== pedido) return
    const ja = new Set(entradas.value.map((e) => e.id))
    entradas.value = [...entradas.value, ...d.entradas.filter((e) => !ja.has(e.id))]
  } catch (e) {
    alert(e.message)
  } finally {
    carregandoMais.value = false
  }
}

// Páginas sem a lista (registro, detalhe, Claude): só os números do menu e os nomes usados;
// com id, também aquela alteração.
async function carregarResumo(id) {
  carregando.value = true
  falha.value = ''
  try {
    const [r, d] = await Promise.all([
      api('GET', '/api/entradas?limite=0'),
      id ? api('GET', `/api/entradas?id=${encodeURIComponent(id)}`) : null
    ])
    eu.value = r.eu
    contagemBanco.value = r.contagem
    facetas.value = r.facetas
    return d?.entrada || null
  } catch (e) {
    falha.value = e.message
    return null
  } finally {
    carregando.value = false
  }
}

onMounted(() => {
  mq = window.matchMedia('(max-width: 960px)')
  ajustarTela()
  requestAnimationFrame(() => requestAnimationFrame(() => { pronto.value = true }))
  mq.addEventListener('change', ajustarTela)
  window.addEventListener('keydown', teclaEsc)
  site.value = location.origin
  if (registro.value) prepararRegistro()
  else if (conexao.value) prepararConexao()
  else if (lixeira.value) prepararLixeira()
  else prepararLista()
})

// Lista: aplica a categoria vinda da URL e mostra o aviso de "registrada".
function prepararLista() {
  const q = new URLSearchParams(location.search)
  const tipo = CATEGORIAS[q.get('tipo')] ? q.get('tipo') : ''
  const campo = tipo && CATEGORIAS[tipo].campos[q.get('campo')] ? q.get('campo') : ''
  if (tipo) {
    sel.value = { tipo, campo }
    abertas.value = new Set([tipo])
  }
  const msg = sessionStorage.getItem(CHAVE_AVISO)
  if (msg) {
    sessionStorage.removeItem(CHAVE_AVISO)
    aviso.value = msg
    tempoAviso = setTimeout(() => { aviso.value = '' }, 6000)
  }
  carregar()
}

// Registro: novo (com categoria da URL) ou edição (?id=).
async function prepararRegistro() {
  const q = new URLSearchParams(location.search)
  const id = q.get('id')
  const e = await carregarResumo(id)
  if (detalhe.value) {
    if (e) {
      vendo.value = e
      form.value = { data: e.data, tipo: e.tipo, campo: e.campo, operacao: e.operacao, ambiente: e.ambiente || '', chatbot: e.chatbot, titulo: e.titulo, detalhes: e.detalhes }
    }
    formInicial = JSON.stringify(form.value)
    return
  }
  if (id) {
    if (e && e.membro !== eu.value?.u) {
      erroForm.value = `Só ${e.nomeMembro}, que registrou essa alteração, pode editá-la. Você pode registrar uma nova.`
    } else if (e) {
      editando.value = e.id
      form.value = { data: e.data, tipo: e.tipo, campo: e.campo, operacao: e.operacao, ambiente: e.ambiente || '', chatbot: e.chatbot, titulo: e.titulo, detalhes: e.detalhes }
    } else if (!falha.value) {
      erroForm.value = 'Essa alteração não existe mais. Você pode registrar uma nova.'
    }
  } else {
    if (CATEGORIAS[q.get('tipo')]) escolherTipo(q.get('tipo'))
    if (form.value.tipo && CATEGORIAS[form.value.tipo].campos[q.get('campo')]) escolherCampo(q.get('campo'))
  }
  formInicial = JSON.stringify(form.value)
  nextTick(() => refForm.value?.querySelector('input[name="tipo"]:checked, input[name="tipo"]')?.focus())
}

// Sair de uma página para outra. Só o formulário de registrar ou editar pergunta antes,
// e só se algo foi escrito; nas outras páginas (lista, detalhe, lixeira, Claude) sai direto.
function sairDoRegistro(destino = '/') {
  const formAberto = registro.value && !detalhe.value
  if (formAberto && JSON.stringify(form.value) !== formInicial) {
    const msg = editando.value ? 'Sair sem salvar? As mudanças na alteração serão descartadas.' : 'Sair sem registrar? O que você escreveu será descartado.'
    if (!confirm(msg)) return
  }
  formInicial = JSON.stringify(form.value)
  router.go(destino)
}
onBeforeUnmount(() => {
  clearTimeout(tempoAviso)
  clearTimeout(tempoBusca)
  mq?.removeEventListener('change', ajustarTela)
  window.removeEventListener('keydown', teclaEsc)
})

// "Registrar alteração" abre a página de registro, já com a categoria escolhida no menu.
function novo() {
  const q = new URLSearchParams()
  if (sel.value.tipo) q.set('tipo', sel.value.tipo)
  if (sel.value.campo) q.set('campo', sel.value.campo)
  router.go(q.toString() ? `/registrar?${q}` : '/registrar')
}

function editar(e) {
  router.go(`/registrar?id=${encodeURIComponent(e.id)}`)
}

function exportarPdf(e) {
  gerarPdfAlteracao(e, { bloco: CATEGORIAS[e.tipo]?.rotulo || e.tipo, campo: rotuloCampo(e), quando })
}

function verDetalhe(e) {
  router.go(`/alteracao?id=${encodeURIComponent(e.id)}`)
}

// No detalhe, a caixa de Detalhes cresce até caber o texto todo.
const linhasDetalhes = computed(() => (detalhe.value ? Math.max(8, form.value.detalhes.split('\n').length + 1) : 16))

function fechar() {
  sairDoRegistro('/')
}

const detalhesIntocados = () => {
  const d = form.value.detalhes.trim()
  return !d || modelos.includes(d)
}

function escolherTipo(t) {
  if (form.value.tipo !== t) {
    form.value.tipo = t
    form.value.campo = ''
    if (detalhesIntocados()) form.value.detalhes = ''
  }
}

function escolherCampo(c) {
  form.value.campo = c
  const m = CATEGORIAS[form.value.tipo]?.campos[c]?.modelo
  if (m && detalhesIntocados()) form.value.detalhes = m
}

async function enviar() {
  if (detalhe.value) return
  if (!form.value.tipo || !form.value.campo) {
    erroForm.value = 'Escolha o bloco e o que foi alterado.'
    return
  }
  salvando.value = true
  erroForm.value = ''
  try {
    if (editando.value) {
      const { entrada } = await api('PUT', `/api/entradas?id=${encodeURIComponent(editando.value)}`, form.value)
      entradas.value = entradas.value.map((e) => (e.id === entrada.id ? entrada : e))
    } else {
      const { entrada } = await api('POST', '/api/entradas', form.value)
      entradas.value = [entrada, ...entradas.value]
    }
    sessionStorage.setItem(CHAVE_AVISO, editando.value ? 'Alteração salva.' : 'Alteração registrada.')
    formInicial = JSON.stringify(form.value)
    router.go('/')
  } catch (e) {
    erroForm.value = e.message
  } finally {
    salvando.value = false
  }
}

// Excluir manda para a lixeira: dá para desfazer na hora ou restaurar na página Lixeira.
const desfazivel = ref(null) // última alteração mandada para a lixeira nesta tela
async function remover(e) {
  if (!confirm(`Mover a alteração "${e.titulo}" para a lixeira? Você pode restaurá-la na Lixeira por 30 dias.`)) return
  try {
    await api('DELETE', `/api/entradas?id=${encodeURIComponent(e.id)}`)
    entradas.value = entradas.value.filter((x) => x.id !== e.id)
    contagemBanco.value = contagemBanco.value.map((c) => (c.tipo === e.tipo && c.campo === e.campo ? { ...c, n: c.n - 1 } : c))
    clearTimeout(tempoAviso)
    desfazivel.value = e
    aviso.value = 'Alteração movida para a lixeira.'
    tempoAviso = setTimeout(() => { aviso.value = ''; desfazivel.value = null }, 10000)
  } catch (err) {
    alert(err.message)
  }
}
async function desfazer() {
  const e = desfazivel.value
  if (!e) return
  clearTimeout(tempoAviso)
  aviso.value = ''
  desfazivel.value = null
  try {
    await api('PATCH', `/api/entradas?id=${encodeURIComponent(e.id)}`, { restaurar: true })
    await carregar()
  } catch (err) {
    alert(err.message)
  }
}

// ---- página Lixeira: só as alterações que a própria pessoa excluiu ----
const lixo = ref([])
async function prepararLixeira() {
  formInicial = JSON.stringify(form.value) // sem formulário aqui: sair não pergunta nada
  carregando.value = true
  falha.value = ''
  try {
    const [, d] = await Promise.all([carregarResumo(), api('GET', '/api/entradas?lixeira=1')])
    lixo.value = d.entradas
  } catch (err) {
    falha.value = err.message
  } finally {
    carregando.value = false
  }
}
const diasRestantes = (e) => Math.max(0, 30 - Math.floor((Date.now() - new Date(e.excluidoEm)) / 864e5))
async function restaurar(e) {
  try {
    await api('PATCH', `/api/entradas?id=${encodeURIComponent(e.id)}`, { restaurar: true })
    lixo.value = lixo.value.filter((x) => x.id !== e.id)
    contagemBanco.value = [...contagemBanco.value.filter((c) => !(c.tipo === e.tipo && c.campo === e.campo)), { tipo: e.tipo, campo: e.campo, n: (contagemBanco.value.find((c) => c.tipo === e.tipo && c.campo === e.campo)?.n || 0) + 1 }]
    clearTimeout(tempoAviso)
    aviso.value = `"${e.titulo}" voltou para a lista de alterações.`
    tempoAviso = setTimeout(() => { aviso.value = '' }, 6000)
  } catch (err) {
    alert(err.message)
  }
}
async function excluirDeVez(e) {
  if (!confirm(`Excluir de vez a alteração "${e.titulo}"? Ela será apagada e não dá para desfazer.`)) return
  try {
    await api('DELETE', `/api/entradas?id=${encodeURIComponent(e.id)}&definitivo=1`)
    lixo.value = lixo.value.filter((x) => x.id !== e.id)
  } catch (err) {
    alert(err.message)
  }
}

// ---- listas e contagens ----
const operacoes = computed(() => facetas.value.operacoes)
const ambientes = computed(() => facetas.value.ambientes)
const chatbots = computed(() => facetas.value.chatbots)
const membros = computed(() => facetas.value.membros)

// Números do menu: vêm do banco, com os filtros aplicados (sem a categoria escolhida).
const contagem = computed(() => {
  const c = { total: 0 }
  for (const { tipo, campo, n } of contagemBanco.value) {
    c.total += n
    c[tipo] = (c[tipo] || 0) + n
    c[`${tipo}/${campo}`] = (c[`${tipo}/${campo}`] || 0) + n
  }
  return c
})
// Quantas há na categoria escolhida; a lista mostra as primeiras e carrega mais sob demanda.
const totalSel = computed(() =>
  sel.value.campo ? contagem.value[`${sel.value.tipo}/${sel.value.campo}`] || 0 : sel.value.tipo ? contagem.value[sel.value.tipo] || 0 : contagem.value.total
)
const temMais = computed(() => entradas.value.length < totalSel.value)
const visiveis = computed(() => entradas.value)

// Filtros: o banco filtra; a busca espera a pessoa parar de digitar.
let tempoBusca
watch([fAmbiente, operacao, fChatbot, membro, de, ate], () => { if (!foraDaLista.value) carregar() })
watch(busca, () => {
  clearTimeout(tempoBusca)
  tempoBusca = setTimeout(() => { if (!foraDaLista.value) carregar() }, 350)
})

const porData = computed(() => {
  const grupos = []
  for (const e of visiveis.value) {
    const ultimo = grupos[grupos.length - 1]
    if (ultimo && ultimo.data === e.data) ultimo.itens.push(e)
    else grupos.push({ data: e.data, itens: [e] })
  }
  return grupos
})

const caminho = computed(() => {
  if (!sel.value.tipo) return { titulo: 'Todas as alterações', acima: 'Changelog dos chatbots' }
  const c = CATEGORIAS[sel.value.tipo]
  return sel.value.campo ? { titulo: c.campos[sel.value.campo].rotulo, acima: c.rotulo } : { titulo: c.rotulo, acima: 'Changelog dos chatbots' }
})

const temFiltro = computed(() => fAmbiente.value || operacao.value || fChatbot.value || membro.value || de.value || ate.value || busca.value)
function limpar() {
  fAmbiente.value = operacao.value = fChatbot.value = membro.value = de.value = ate.value = busca.value = ''
}

function alternar(id) {
  const s = new Set(abertos.value)
  s.has(id) ? s.delete(id) : s.add(id)
  abertos.value = s
}

function dataBR(iso) {
  const [a, m, d] = iso.split('-')
  const dia = new Date(Number(a), Number(m) - 1, Number(d)).toLocaleDateString('pt-BR', { weekday: 'long' })
  return `${dia.charAt(0).toUpperCase() + dia.slice(1)}, ${d}/${m}/${a}`
}

const quando = (iso) => new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })

// ---- conexão com o Claude (tokens pessoais) ----
const site = ref('https://changelog-equipe.vercel.app')
const tokens = ref([])
const nomeToken = ref('')
const tokenNovo = ref('') // aparece só uma vez, logo depois de gerar
const gerandoToken = ref(false)
const erroToken = ref('')
const copiado = ref('')
const urlSkill = computed(() => `${site.value}/skill/changelog-devsky.md`)

// Um comando só: guarda o token numa variável de ambiente do usuário e instala a skill.
const cmdWindows = computed(() =>
  `$t='${tokenNovo.value}'; [Environment]::SetEnvironmentVariable('CHANGELOG_DEVSKY_TOKEN', $t, 'User'); $d="$HOME\\.claude\\skills\\changelog-devsky"; New-Item -ItemType Directory -Force $d | Out-Null; curl.exe -fsS -o "$d\\SKILL.md" ${urlSkill.value}; 'Pronto. Feche e abra o Claude de novo.'`
)
const cmdUnix = computed(() =>
  `t='${tokenNovo.value}'; for f in ~/.zshrc ~/.bashrc; do printf "\\nexport CHANGELOG_DEVSKY_TOKEN='%s'\\n" "$t" >> "$f"; done; mkdir -p ~/.claude/skills/changelog-devsky && curl -fsS -o ~/.claude/skills/changelog-devsky/SKILL.md ${urlSkill.value} && echo "Pronto. Feche e abra o Claude de novo."`
)
const cmdAtualizar = computed(() => `curl.exe -fsS -o "$HOME\\.claude\\skills\\changelog-devsky\\SKILL.md" ${urlSkill.value}`)

async function prepararConexao() {
  formInicial = JSON.stringify(form.value)
  carregarResumo() // contagens do menu lateral e nome no rodapé
  try {
    tokens.value = (await api('GET', '/api/tokens')).tokens
  } catch (e) {
    erroToken.value = e.message
  }
}

async function gerarToken() {
  gerandoToken.value = true
  erroToken.value = ''
  try {
    const { token, item } = await api('POST', '/api/tokens', { nome: nomeToken.value })
    tokenNovo.value = token
    tokens.value = [item, ...tokens.value]
    nomeToken.value = ''
  } catch (e) {
    erroToken.value = e.message
  } finally {
    gerandoToken.value = false
  }
}

async function revogar(t) {
  if (!confirm(`Revogar o token "${t.nome}"? O Claude que usa esse token deixa de registrar alterações.`)) return
  try {
    await api('DELETE', `/api/tokens?id=${encodeURIComponent(t.id)}`)
    tokens.value = tokens.value.filter((x) => x.id !== t.id)
  } catch (e) {
    alert(e.message)
  }
}

async function copiar(texto, qual) {
  try {
    await navigator.clipboard.writeText(texto)
    copiado.value = qual
    setTimeout(() => { if (copiado.value === qual) copiado.value = '' }, 2500)
  } catch {
    alert('Não deu para copiar. Selecione o texto e copie com Ctrl+C.')
  }
}

// Sair encerra a sessão no servidor (POST), não só no navegador.
function sair() {
  const f = document.createElement('form')
  f.method = 'post'
  f.action = '/api/logout'
  document.body.appendChild(f)
  f.submit()
}
</script>

<template>
  <div class="app" :class="{ 'app--menu': menuAberto, 'app--movel': movel, 'app--pronto': pronto, 'app--registro': registro }">
    <a class="pular" href="#conteudo">Pular para o conteúdo</a>
    <!-- fundo de circuitos, parado (sem animação) -->
    <div class="fundo" aria-hidden="true"><img src="/fundo-app.svg" alt="" /></div>

    <!-- ===== barra do topo ===== -->
    <header class="topo">
      <button
        class="hamb"
        type="button"
        :aria-expanded="menuAberto"
        aria-controls="menu-lateral"
        :aria-label="menuAberto ? 'Ocultar menu' : 'Mostrar menu'"
        @click="alternarMenu"
      >
        <span /><span /><span />
      </button>
      <a class="marca" href="/" target="_self" aria-label="Changelog Devsky: ver todas as alterações" @click.prevent="irInicio"><img src="/logo-chatx.png" alt="" width="62" height="28" /><span class="marca__nome">Changelog Devsky</span></a>
      <button v-if="!registro" class="btn btn--primary topo__novo" type="button" @click="novo">Registrar alteração</button>
    </header>

    <!-- ===== menu lateral ===== -->
    <div v-if="movel && menuAberto" class="veu" aria-hidden="true" @click="menuAberto = false" />
    <aside id="menu-lateral" class="lateral" :inert="!menuAberto" aria-label="Categorias">
      <nav class="lateral__lista">
        <button class="item item--todas" :class="{ ativo: !sel.tipo && !conexao && !lixeira }" :aria-current="!sel.tipo && !conexao && !lixeira ? 'page' : undefined" type="button" @click="escolherMenu()">
          Todas as alterações <span class="num">{{ contagem.total || 0 }}</span>
        </button>

        <div v-for="(cat, k) in CATEGORIAS" :key="k" class="cat" :style="{ '--cor': cat.cor }">
          <div class="cat__linha" :class="{ ativo: sel.tipo === k && !sel.campo }">
            <button type="button" class="item cat__nome" :aria-current="sel.tipo === k && !sel.campo ? 'page' : undefined" @click="escolherMenu(k)">
              <i class="ponto" /> {{ cat.rotulo }} <span class="num">{{ contagem[k] || 0 }}</span>
            </button>
            <button
              type="button"
              class="cat__abrir"
              :aria-expanded="abertas.has(k)"
              :aria-label="`${abertas.has(k) ? 'Esconder' : 'Mostrar'} campos de ${cat.rotulo}`"
              @click="alternarCategoria(k)"
            >
              <svg viewBox="0 0 16 16" width="16" height="16" :class="{ girado: abertas.has(k) }" aria-hidden="true"><path d="M6 4l4 4-4 4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" /></svg>
            </button>
          </div>
          <ul v-if="abertas.has(k)" class="cat__campos">
            <li v-for="(f, ck) in cat.campos" :key="ck">
              <button
                type="button"
                class="item item--campo"
                :class="{ ativo: sel.tipo === k && sel.campo === ck, zerado: !contagem[`${k}/${ck}`] }"
                :aria-current="sel.tipo === k && sel.campo === ck ? 'page' : undefined"
                @click="escolherMenu(k, ck)"
              >
                <span>{{ f.rotulo }}</span> <span class="num">{{ contagem[`${k}/${ck}`] || 0 }}</span>
              </button>
            </li>
          </ul>
        </div>
      </nav>

      <a class="lateral__claude" href="/lixeira" target="_self" :aria-current="lixeira ? 'page' : undefined" @click.prevent="lixeira ? fecharMenuMovel() : sairDoRegistro('/lixeira')">
        <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 8.5h5.8l.6-8.5M7 7v3.5M9 7v3.5" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" /></svg>
        Lixeira
      </a>
      <a class="lateral__claude" href="/claude" target="_self" :aria-current="conexao ? 'page' : undefined" @click.prevent="conexao ? fecharMenuMovel() : sairDoRegistro('/claude')">
        <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M6.5 9.5l3-3M7 4.5l1.2-1.2a2.5 2.5 0 013.5 3.5L10.5 8M9 11.5l-1.2 1.2a2.5 2.5 0 01-3.5-3.5L5.5 8" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" /></svg>
        Conectar ao Claude
      </a>
      <footer class="lateral__pe">
        <span class="lateral__eu" v-if="eu">{{ eu.nome }}</span>
        <button class="btn btn--secondary" type="button" @click="sair">Sair</button>
      </footer>
    </aside>

    <!-- ===== conteúdo ===== -->
    <main id="conteudo" class="principal" tabindex="-1">
      <div class="miolo">
        <header v-if="conexao" class="cabeca">
          <a class="voltar link" href="/" target="_self" @click.prevent="irInicio">← Voltar para as alterações</a>
          <p class="rotulo">Integração — Claude</p>
          <h1>Conectar ao Claude</h1>
          <p class="cabeca__texto">Com um token pessoal, o Claude registra no changelog as alterações que fizer com você nos chatbots do ChatX. Ele mostra o rascunho e só envia depois do seu ok, sempre no seu nome. O token registra e edita só as suas alterações, não exclui nada e pode ser revogado aqui a qualquer momento.</p>
        </header>
        <header v-else-if="detalhe" class="cabeca">
          <a class="voltar link" href="/" target="_self" @click.prevent="fechar">← Voltar para as alterações</a>
          <p class="rotulo">Consulta — detalhe da alteração</p>
          <h1>Detalhe da alteração</h1>
          <p class="cabeca__conta" v-if="vendo">
            Registrada por {{ vendo.nomeMembro }}<template v-if="vendo.origem === 'claude'"> via Claude</template> em {{ quando(vendo.criadoEm) }}<template v-if="vendo.atualizadoEm !== vendo.criadoEm"> · editada em {{ quando(vendo.atualizadoEm) }}</template>
          </p>
        </header>
        <header v-else-if="registro" class="cabeca">
          <a class="voltar link" href="/" target="_self" @click.prevent="fechar">← Voltar para as alterações</a>
          <p class="rotulo">Registro — {{ editando ? 'editar alteração' : 'nova alteração' }}</p>
          <h1>{{ editando ? 'Editar alteração' : 'Registrar alteração' }}</h1>
          <p class="cabeca__conta">Ao salvar ou cancelar, você volta para a lista de alterações.</p>
        </header>
        <header v-else-if="lixeira" class="cabeca">
          <a class="voltar link" href="/" target="_self" @click.prevent="irInicio">← Voltar para as alterações</a>
          <p class="rotulo">Consulta — suas alterações excluídas</p>
          <h1>Lixeira</h1>
          <p class="cabeca__texto">As alterações que você exclui ficam aqui por 30 dias, fora da lista, dos filtros e do Claude. Restaure para devolvê-las à lista ou exclua de vez. Cada pessoa vê só a própria lixeira.</p>
        </header>
        <header v-else class="cabeca">
          <p class="rotulo">{{ caminho.acima }}</p>
          <h1>{{ caminho.titulo }}</h1>
          <p class="cabeca__conta" v-if="!carregando && !falha">
            {{ totalSel }} {{ totalSel === 1 ? 'alteração registrada' : 'alterações registradas' }}
          </p>
        </header>

        <p v-if="aviso" class="aviso-ok" role="status">
          {{ aviso }}
          <button v-if="desfazivel" type="button" class="link aviso-ok__acao" @click="desfazer">Desfazer</button>
        </p>

        <p v-if="registro && carregando" class="aviso">Carregando…</p>
        <div v-else-if="detalhe && !vendo" class="aviso">
          <p>{{ falha ? `Não deu para carregar a alteração: ${falha}` : 'Essa alteração não existe mais.' }}</p>
          <button class="btn btn--secondary" type="button" @click="fechar">Voltar para as alterações</button>
        </div>
        <form v-else-if="registro" ref="refForm" class="painel form" :class="{ 'form--leitura': detalhe }" :aria-label="detalhe ? 'Alteração (somente leitura)' : undefined" @submit.prevent="enviar">
          <div class="term-barra" aria-hidden="true"><i /><i /><i />zsh — {{ detalhe ? 'consulta' : editando ? 'editar' : 'registrar' }}@changelog</div>

          <fieldset class="escolha">
            <legend>Bloco ou parte do fluxo</legend>
            <label v-for="(cat, k) in CATEGORIAS" :key="k" class="opcao" :class="{ ativo: form.tipo === k }" :style="{ '--cor': cat.cor }">
              <input type="radio" name="tipo" :value="k" :checked="form.tipo === k" :disabled="detalhe" @change="escolherTipo(k)" />
              <i class="ponto" /> {{ cat.rotulo }}
            </label>
          </fieldset>

          <fieldset v-if="form.tipo" class="escolha">
            <legend>O que foi alterado</legend>
            <label v-for="(f, ck) in CATEGORIAS[form.tipo].campos" :key="ck" class="opcao" :class="{ ativo: form.campo === ck }" :style="{ '--cor': CATEGORIAS[form.tipo].cor }">
              <input type="radio" name="campo" :value="ck" :checked="form.campo === ck" :disabled="detalhe" @change="escolherCampo(ck)" />
              {{ f.rotulo }}
            </label>
          </fieldset>

          <div class="grade3">
            <label class="campo"><span>Data</span><input v-model="form.data" type="date" required :readonly="detalhe" /></label>
            <label class="campo"><span>Ambiente</span><input v-model="form.ambiente" :list="detalhe ? undefined : 'cl-ambs'" maxlength="100" :placeholder="detalhe ? '—' : 'genesistelecom'" required :readonly="detalhe" /></label>
            <label class="campo"><span>Operação</span><input v-model="form.operacao" :list="detalhe ? undefined : 'cl-ops'" maxlength="100" placeholder="Bela Car" required :readonly="detalhe" /></label>
            <label class="campo"><span>Chatbot <small v-if="!detalhe">opcional</small></span><input v-model="form.chatbot" :list="detalhe ? undefined : 'cl-bots'" maxlength="100" :placeholder="detalhe ? '—' : 'SDR vendas'" :readonly="detalhe" /></label>
          </div>
          <datalist id="cl-ops"><option v-for="o in operacoes" :key="o" :value="o" /></datalist>
          <datalist id="cl-ambs"><option v-for="a in ambientes" :key="a" :value="a" /></datalist>
          <datalist id="cl-bots"><option v-for="b in chatbots" :key="b" :value="b" /></datalist>

          <label class="campo"><span>Título</span><input v-model="form.titulo" maxlength="200" placeholder="Resumo da alteração em uma linha" required :readonly="detalhe" /></label>
          <label class="campo">
            <span>Detalhes <small v-if="!detalhe">Markdown; o modelo entra ao escolher o que foi alterado</small></span>
            <textarea v-model="form.detalhes" :rows="linhasDetalhes" maxlength="20000" :readonly="detalhe" />
          </label>

          <p v-if="erroForm" class="erro" role="alert">{{ erroForm }}</p>
          <div v-if="detalhe" class="form__acoes">
            <button type="button" class="pdf form__pdf" title="Baixar PDF para analisar no Claude" @click="exportarPdf(vendo)"><svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M8 2.5v7.5M4.8 7 8 10.2 11.2 7M3 13.5h10" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="square" /></svg>Baixar PDF</button>
            <button type="button" class="btn btn--secondary" @click="fechar">Voltar</button>
            <button v-if="vendo.membro === eu?.u" type="button" class="btn btn--primary" @click="editar(vendo)">Editar alteração</button>
          </div>
          <div v-else class="form__acoes">
            <button type="button" class="btn btn--secondary" @click="fechar">Cancelar</button>
            <button type="submit" class="btn btn--primary" :disabled="salvando">{{ salvando ? 'Salvando…' : editando ? 'Salvar alteração' : 'Registrar alteração' }}</button>
          </div>
        </form>

        <template v-if="conexao">
          <section class="painel form passos" aria-labelledby="passo-token">
            <div class="term-barra" aria-hidden="true"><i /><i /><i />zsh — token@changelog</div>
            <h2 id="passo-token">1. Gerar um token</h2>
            <form v-if="!tokenNovo" class="gerar" @submit.prevent="gerarToken">
              <label class="campo"><span>Nome do token</span><input v-model="nomeToken" maxlength="60" placeholder="Notebook do trabalho" required /></label>
              <button class="btn btn--primary" type="submit" :disabled="gerandoToken">{{ gerandoToken ? 'Gerando…' : 'Gerar token' }}</button>
            </form>
            <p v-if="erroToken" class="erro" role="alert">{{ erroToken }}</p>
            <template v-if="tokenNovo">
              <p class="aviso-ok" role="status">Token gerado. Ele aparece só agora: rode o comando abaixo antes de sair desta página.</p>
              <h2>2. Instalar no seu computador</h2>
              <p class="passos__texto">No Windows, abra o <strong>PowerShell</strong>, cole o comando e aperte Enter. Ele guarda o token numa variável de ambiente só do seu usuário (<code>CHANGELOG_DEVSKY_TOKEN</code>) e instala a skill do changelog no Claude.</p>
              <div class="cmd"><pre><code>{{ cmdWindows }}</code></pre><button type="button" class="btn btn--secondary" @click="copiar(cmdWindows, 'win')">{{ copiado === 'win' ? 'Copiado' : 'Copiar' }}</button></div>
              <details class="outro">
                <summary>macOS ou Linux</summary>
                <div class="cmd"><pre><code>{{ cmdUnix }}</code></pre><button type="button" class="btn btn--secondary" @click="copiar(cmdUnix, 'unix')">{{ copiado === 'unix' ? 'Copiado' : 'Copiar' }}</button></div>
              </details>
              <h2>3. Usar</h2>
              <p class="passos__texto">Feche e abra o Claude. Quando terminar uma alteração num chatbot, peça <strong>“registre no changelog”</strong>, ou espere o Claude sugerir. Ele monta o registro com o modelo do campo, mostra o rascunho e só envia depois do seu ok. Antes de mexer num chatbot, você também pode perguntar <strong>“o que já mudaram no chatbot X?”</strong>.</p>
              <div class="form__acoes"><button type="button" class="btn btn--secondary" @click="tokenNovo = ''">Concluído</button></div>
            </template>
          </section>

          <section class="tokens" aria-labelledby="titulo-tokens">
            <h2 id="titulo-tokens" class="historico__titulo">Seus tokens</h2>
            <p class="historico__texto">Gere um token para cada computador. Se perder um computador ou suspeitar de vazamento, revogue o token dele.</p>
            <p v-if="!tokens.length" class="tokens__vazio">Nenhum token ainda.</p>
            <ul v-else class="tokens__lista">
              <li v-for="t in tokens" :key="t.id" class="cartao tokens__item">
                <span class="tokens__info">
                  <strong>{{ t.nome }}</strong>
                  <span>termina em …{{ t.final }} · criado em {{ quando(t.criadoEm) }} · {{ t.usadoEm ? 'último uso em ' + quando(t.usadoEm) : 'nunca usado' }}</span>
                </span>
                <button type="button" class="btn btn--secondary btn--perigo" @click="revogar(t)">Revogar</button>
              </li>
            </ul>
            <details class="outro">
              <summary>Atualizar só a skill, sem trocar o token (Windows)</summary>
              <div class="cmd"><pre><code>{{ cmdAtualizar }}</code></pre><button type="button" class="btn btn--secondary" @click="copiar(cmdAtualizar, 'skill')">{{ copiado === 'skill' ? 'Copiado' : 'Copiar' }}</button></div>
            </details>
          </section>
        </template>

        <template v-else-if="lixeira">
          <p v-if="carregando" class="aviso">Carregando a lixeira…</p>
          <div v-else-if="falha" class="aviso">
            <p>Não deu para carregar a lixeira: {{ falha }}</p>
            <button class="btn btn--secondary" type="button" @click="prepararLixeira">Tentar de novo</button>
          </div>
          <p v-else-if="!lixo.length" class="aviso">A sua lixeira está vazia.</p>
          <section v-else class="dia" aria-label="Alterações na lixeira">
            <article v-for="e in lixo" :key="e.id" class="cartao lixo" :style="{ '--cor': CATEGORIAS[e.tipo]?.cor }">
              <div class="cartao__cab">
                <span class="cartao__tipo"><i class="ponto" /> {{ CATEGORIAS[e.tipo]?.rotulo || e.tipo }} <span class="sep">›</span> {{ rotuloCampo(e) }}</span>
                <h3 class="cartao__titulo">{{ e.titulo }}</h3>
                <span class="cartao__meta">
                  <span>{{ dataBR(e.data) }}</span>
                  <span v-if="e.ambiente">{{ e.ambiente }}</span>
                  <span>{{ e.operacao }}</span>
                  <span v-if="e.chatbot">{{ e.chatbot }}</span>
                </span>
              </div>
              <footer class="cartao__pe">
                <span>Excluída em {{ quando(e.excluidoEm) }} · apagada de vez em {{ diasRestantes(e) }} {{ diasRestantes(e) === 1 ? 'dia' : 'dias' }}</span>
                <span class="cartao__botoes">
                  <button type="button" class="btn btn--secondary" @click="restaurar(e)">Restaurar</button>
                  <button type="button" class="btn btn--secondary btn--perigo" @click="excluirDeVez(e)">Excluir de vez</button>
                </span>
              </footer>
            </article>
          </section>
        </template>

        <template v-else-if="!registro">
        <header class="historico">
          <p class="rotulo">Consulta — histórico</p>
          <h2 class="historico__titulo">Alterações anteriores</h2>
          <p class="historico__texto">Consulte o que a equipe já mudou antes de mexer num chatbot. Os filtros só escolhem o que aparece na lista; para registrar uma mudança, use <strong>Registrar alteração</strong>.</p>
        </header>

        <section class="filtros" aria-label="Filtrar alterações anteriores">
          <label class="campo">
            <span>Ambiente</span>
            <select v-model="fAmbiente">
              <option value="">Todos</option>
              <option v-for="a in ambientes" :key="a" :value="a">{{ a }}</option>
            </select>
          </label>
          <label class="campo">
            <span>Operação</span>
            <select v-model="operacao">
              <option value="">Todas</option>
              <option v-for="o in operacoes" :key="o" :value="o">{{ o }}</option>
            </select>
          </label>
          <label class="campo">
            <span>Chatbot</span>
            <select v-model="fChatbot">
              <option value="">Todos</option>
              <option v-for="c in chatbots" :key="c" :value="c">{{ c }}</option>
            </select>
          </label>
          <label class="campo">
            <span>Membro</span>
            <select v-model="membro">
              <option value="">Todos</option>
              <option v-for="[u, nome] in membros" :key="u" :value="u">{{ nome }}</option>
            </select>
          </label>
          <label class="campo"><span>De</span><input v-model="de" type="date" /></label>
          <label class="campo"><span>Até</span><input v-model="ate" type="date" /></label>
          <label class="campo filtros__busca" :class="{ 'filtros__busca--curta': temFiltro }"><span>Buscar</span><input v-model="busca" type="search" placeholder="Título, chatbot ou texto" /></label>
          <button v-if="temFiltro" class="btn btn--secondary" type="button" @click="limpar">Limpar filtros</button>
        </section>

        <p v-if="carregando" class="aviso">Carregando alterações…</p>
        <div v-else-if="falha" class="aviso">
          <p>Não deu para carregar as alterações: {{ falha }}</p>
          <button class="btn btn--secondary" type="button" @click="carregar">Tentar de novo</button>
        </div>
        <div v-else-if="!contagem.total && !temFiltro" class="aviso">
          <p>Nenhuma alteração registrada ainda.</p>
          <button class="btn btn--primary" type="button" @click="novo">Registrar a primeira</button>
        </div>
        <p v-else-if="!porData.length" class="aviso">Nenhuma alteração nesta categoria com esses filtros.</p>

        <section v-for="g in porData" :key="g.data" class="dia">
          <h3 class="dia__data">{{ dataBR(g.data) }}</h3>
          <article v-for="e in g.itens" :key="e.id" class="cartao" :class="{ aberto: abertos.has(e.id) }" :style="{ '--cor': CATEGORIAS[e.tipo]?.cor }">
            <button class="cartao__cab" type="button" :aria-expanded="abertos.has(e.id)" @click="alternar(e.id)">
              <span class="cartao__tipo"><i class="ponto" /> {{ CATEGORIAS[e.tipo]?.rotulo || e.tipo }} <span class="sep">›</span> {{ rotuloCampo(e) }}</span>
              <h3 class="cartao__titulo">{{ e.titulo }}</h3>
              <span class="cartao__meta">
                <span v-if="e.ambiente">{{ e.ambiente }}</span>
                <span>{{ e.operacao }}</span>
                <span v-if="e.chatbot">{{ e.chatbot }}</span>
                <span>{{ e.nomeMembro }}</span>
                <span v-if="e.origem === 'claude'" class="via-claude" title="Registrada pelo Claude, com o token pessoal de quem aparece como autor">via Claude</span>
              </span>
              <svg class="cartao__seta" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" /></svg>
            </button>
            <div v-if="abertos.has(e.id)" class="cartao__corpo">
              <div class="md" v-html="e.html" />
              <footer class="cartao__pe">
                <span>
                  Registrada<template v-if="e.origem === 'claude'"> pelo Claude</template> em {{ quando(e.criadoEm) }}
                  <template v-if="e.atualizadoEm !== e.criadoEm"> · editada em {{ quando(e.atualizadoEm) }}<template v-if="e.editadoPor"> por {{ e.editadoPor }}</template></template>
                </span>
                <span class="cartao__botoes">
                  <button type="button" class="pdf" :aria-label="`Baixar PDF da alteração ${e.titulo}`" title="Baixar PDF para analisar no Claude" @click="exportarPdf(e)"><svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M8 2.5v7.5M4.8 7 8 10.2 11.2 7M3 13.5h10" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="square" /></svg>PDF</button>
                  <button type="button" class="btn btn--secondary" @click="verDetalhe(e)">Ver detalhes</button>
                  <template v-if="e.membro === eu?.u">
                    <button type="button" class="btn btn--secondary" @click="editar(e)">Editar</button>
                    <button type="button" class="btn btn--secondary btn--perigo" @click="remover(e)">Excluir</button>
                  </template>
                </span>
              </footer>
            </div>
          </article>
        </section>
        <div v-if="!carregando && !falha && temMais" class="mais">
          <button class="btn btn--secondary" type="button" :disabled="carregandoMais" @click="carregarMais">
            {{ carregandoMais ? 'Carregando…' : 'Carregar mais alterações' }}
          </button>
          <span class="mais__conta">mostrando {{ entradas.length }} de {{ totalSel }}</span>
        </div>
        </template>
      </div>
    </main>
  </div>
</template>

<style scoped>
/* ---------- estrutura ---------- */
/* Fundo de circuitos parado, com véu para o texto continuar legível. Sem movimento. */
.fundo { position: fixed; inset: 0; z-index: 0; pointer-events: none; overflow: hidden; }
.fundo img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; object-position: 80% 50%; opacity: .75; }
.fundo::before {
  content: ""; position: absolute; z-index: 1; left: -50%; right: -50%; bottom: -10%; height: 45%;
  background:
    linear-gradient(color-mix(in srgb, var(--p-accent) 26%, transparent) 1px, transparent 1px) 0 0 / 64px 64px,
    linear-gradient(90deg, color-mix(in srgb, var(--p-accent) 26%, transparent) 1px, transparent 1px) 0 0 / 64px 64px;
  transform: perspective(520px) rotateX(62deg); transform-origin: 50% 100%;
  mask-image: linear-gradient(to top, #000 10%, transparent 85%); -webkit-mask-image: linear-gradient(to top, #000 10%, transparent 85%);
  opacity: .55;
}
.fundo::after {
  content: ""; position: absolute; z-index: 2; inset: 0;
  background: linear-gradient(90deg, color-mix(in srgb, var(--p-bg) 88%, transparent) 0%, color-mix(in srgb, var(--p-bg) 74%, transparent) 55%, color-mix(in srgb, var(--p-bg) 35%, transparent) 100%);
}
/* rótulo em letra de máquina, com traço antes (igual ao login) */
.rotulo {
  display: flex; align-items: center; gap: var(--s-3); margin: 0 0 var(--s-4);
  font: 500 12px/1.3 var(--font-mono); letter-spacing: .14em; text-transform: uppercase; color: var(--p-link);
}
.rotulo::before { content: ""; width: 32px; height: 1px; background: currentColor; flex: none; }
/* barra de janela de terminal */
.term-barra {
  display: flex; align-items: center; gap: 8px; padding: 12px 16px; border-bottom: 1px solid var(--line);
  font: 400 12px/1 var(--font-mono); color: var(--p-muted);
}
.term-barra i { width: 10px; height: 10px; border-radius: 50%; background: #ff6b6b; }
.term-barra i:nth-child(2) { background: #f5c451; }
.term-barra i:nth-child(3) { background: #4ade80; margin-right: 8px; }

.pular { position: fixed; left: var(--s-4); top: var(--s-2); z-index: 40; transform: translateY(-200%); background: var(--p-action); color: var(--p-action-ink); padding: var(--s-2) var(--s-4); border-radius: var(--r-sm); font-weight: 500; text-decoration: none; }
.pular:focus { transform: none; }

.topo {
  position: fixed; inset: 0 0 auto 0; height: var(--nav); z-index: 30;
  display: flex; align-items: center; gap: var(--s-3); padding: 0 var(--s-5) 0 var(--s-3);
  background: color-mix(in srgb, var(--p-bg) 78%, transparent); backdrop-filter: blur(8px); border-bottom: 1px solid var(--line);
}
.marca { display: inline-flex; align-items: center; gap: var(--s-3); font: 500 18px/1 var(--font-display); letter-spacing: -0.01em; white-space: nowrap; }
.marca img { border-radius: var(--r-sm); }
.marca { color: inherit; text-decoration: none; border-radius: var(--r-sm); transition: opacity var(--m-out) var(--ease); }
@media (hover: hover) and (pointer: fine) { .marca:hover { opacity: .8; transition-duration: var(--m-in); } }
.topo__novo { margin-left: auto; }

/* três barrinhas */
.hamb {
  width: 44px; height: 44px; border-radius: var(--r-btn); flex: none;
  display: inline-flex; flex-direction: column; align-items: center; justify-content: center; gap: 5px;
  transition: background-color var(--m-out) var(--ease), transform var(--m-out) var(--ease);
}
.hamb span { display: block; width: 20px; height: 2px; border-radius: 2px; background: var(--p-ink); }
@media (hover: hover) and (pointer: fine) { .hamb:hover { background: var(--tint); transition-duration: var(--m-in); } }

/* menu lateral: desliza por transform; o conteúdo ganha a largura quando ele fecha */
.lateral {
  position: fixed; top: var(--nav); bottom: 0; left: 0; width: var(--lateral); z-index: 20;
  display: flex; flex-direction: column;
  background: color-mix(in srgb, var(--p-bg) 90%, transparent); backdrop-filter: blur(8px); border-right: 1px solid var(--line);
  transform: translateX(-100%); visibility: hidden;
}
.app--menu .lateral { transform: none; visibility: visible; }
.app:not(.app--pronto) .lateral, .app:not(.app--pronto) .principal { transition: none; }
@media (max-width: 960px) {
  /* antes de o script rodar, a tela estreita já mostra o menu fechado */
  .app:not(.app--pronto) .lateral { transform: translateX(-100%); visibility: hidden; }
  .app:not(.app--pronto) .principal { padding-left: 0; }
}
.lateral__lista { flex: 1; overflow-y: auto; padding: var(--s-4) var(--s-3); overscroll-behavior: contain; }
.lateral__pe { display: flex; align-items: center; justify-content: space-between; gap: var(--s-3); padding: var(--s-3) var(--s-4); border-top: 1px solid var(--line); }
.lateral__eu { font-size: var(--t-small); color: var(--p-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

.principal { position: relative; z-index: 1; padding-top: var(--nav); min-height: 100vh; outline: none; }
.app--menu:not(.app--movel) .principal { padding-left: var(--lateral); }
.miolo { max-width: 1040px; margin: 0 auto; padding: var(--s-7) var(--s-7) var(--s-8); }

.veu { position: fixed; inset: var(--nav) 0 0 0; z-index: 15; background: color-mix(in srgb, #000 55%, transparent); }

@media (max-width: 960px) {
  .lateral { width: min(340px, 88vw); box-shadow: none; }
  .miolo { padding: var(--s-6) var(--s-5) var(--s-7); }
}
@media (max-width: 640px) {
  .topo { padding-right: var(--s-3); }
  .marca { font-size: 16px; }
  .topo__novo { padding: 0 var(--s-4); }
  .miolo { padding: var(--s-5) var(--s-4) var(--s-7); }
}
@media (max-width: 460px) {
  .app:not(.app--registro) .marca__nome { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
}

/* ---------- itens do menu ---------- */
.item {
  width: 100%; min-height: 44px; display: flex; align-items: center; gap: var(--s-3);
  padding: 0 var(--s-3); border-radius: var(--r-md); text-align: left;
  font-size: 15px; color: var(--p-muted);
  transition: background-color var(--m-out) var(--ease), color var(--m-out) var(--ease);
}
@media (hover: hover) and (pointer: fine) { .item:hover { background: var(--tint); color: var(--p-ink); transition-duration: var(--m-in); } }
.item.ativo, .item[aria-current="page"] { background: var(--tint); color: var(--p-ink); box-shadow: inset 2px 0 0 var(--p-action); }
.item--todas { font-weight: 500; color: var(--p-ink); margin-bottom: var(--s-3); }
.num { margin-left: auto; font: 500 var(--t-label)/1 var(--font-mono); color: var(--p-muted); font-variant-numeric: tabular-nums; }

.cat + .cat { margin-top: 2px; }
.cat__linha { display: flex; align-items: center; border-radius: var(--r-md); }
.cat__nome { flex: 1; font-weight: 500; color: var(--p-ink); }
.cat__abrir { width: 44px; height: 44px; flex: none; display: inline-flex; align-items: center; justify-content: center; border-radius: var(--r-md); color: var(--p-muted); transition: background-color var(--m-out) var(--ease), color var(--m-out) var(--ease); }
@media (hover: hover) and (pointer: fine) { .cat__abrir:hover { background: var(--tint); color: var(--p-ink); } }
.cat__abrir svg { transition: transform var(--m-panel) var(--ease); }
.cat__abrir svg.girado { transform: rotate(90deg); }
.cat__campos { list-style: none; margin: 2px 0 var(--s-2) 17px; padding: 0 0 0 var(--s-2); border-left: 1px solid var(--line); }
.item--campo { font-size: var(--t-small); line-height: 1.35; padding-top: var(--s-2); padding-bottom: var(--s-2); }
.item--campo.zerado .num { opacity: .5; }

.ponto { width: 8px; height: 8px; border-radius: 50%; background: var(--cor); flex: none; display: inline-block; }

/* ---------- cabeçalho do conteúdo ---------- */
.cabeca { margin-bottom: var(--s-6); }
.cabeca h1 { font-size: clamp(40px, 3.6vw + 12px, 72px); line-height: .98; letter-spacing: -0.04em; }
.cabeca__conta { margin: var(--s-4) 0 0; font: 400 13px/1.5 var(--font-mono); color: var(--p-muted); }

/* ---------- painel do formulário ---------- */
.painel {
  background: color-mix(in srgb, #0c1019 92%, transparent); border: 1px solid var(--line-strong); border-radius: var(--r-lg);
  box-shadow: 0 30px 80px -30px #000, 0 0 0 1px color-mix(in srgb, var(--p-accent) 14%, transparent);
}
.form { --pad: var(--s-6); padding: var(--pad); margin-bottom: var(--s-7); display: flex; flex-direction: column; gap: var(--s-5); scroll-margin-top: calc(var(--nav) + var(--s-4)); }
.form .term-barra { margin: calc(-1 * var(--pad)) calc(-1 * var(--pad)) 0; }
.form h2 { font-size: 24px; line-height: 1.2; }
.escolha { border: 0; margin: 0; padding: 0; display: flex; flex-wrap: wrap; gap: var(--s-2); }
.escolha legend { font: 500 14px/1.5 var(--font-mono); margin-bottom: var(--s-3); padding: 0; }
.escolha legend::before, .form .campo > span::before { content: "$ "; color: var(--p-link); }
.form .campo > span { font-family: var(--font-mono); }
.opcao {
  position: relative; min-height: 44px; display: inline-flex; align-items: center; gap: var(--s-2);
  padding: 0 var(--s-4); border: 1px solid var(--line-strong); border-radius: var(--r-btn);
  font-size: 15px; cursor: pointer; background: var(--p-bg);
  transition: border-color var(--m-out) var(--ease), background-color var(--m-out) var(--ease);
}
@media (hover: hover) and (pointer: fine) { .opcao:hover { border-color: color-mix(in srgb, var(--p-ink) 42%, transparent); transition-duration: var(--m-in); } }
.opcao.ativo { border-color: var(--p-action); background: color-mix(in srgb, var(--p-action) 12%, var(--p-bg)); }
.opcao input { position: absolute; inset: 0; opacity: 0; margin: 0; cursor: pointer; }
.opcao:has(input:focus-visible) { outline: 2px solid var(--p-action); outline-offset: 2px; }
/* detalhe: o mesmo formulário, só para leitura */
.form--leitura .opcao, .form--leitura .opcao input { cursor: default; }
.form--leitura .opcao:not(.ativo) { opacity: .45; }
.form--leitura .opcao:not(.ativo):hover { border-color: var(--line); }
.form--leitura :is(input, textarea):read-only { background: color-mix(in srgb, var(--p-ink) 3%, transparent); }
.form--leitura :is(input, textarea):read-only:focus { border-color: var(--line-strong); box-shadow: none; }
.grade3 { display: grid; grid-template-columns: 170px repeat(3, minmax(0, 1fr)); gap: var(--s-4); }
@media (max-width: 1100px) { .grade3 { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
.form__acoes { display: flex; justify-content: flex-end; gap: var(--s-3); }
.erro { margin: 0; color: var(--p-danger); font-size: var(--t-small); }
@media (max-width: 640px) {
  .form { --pad: var(--s-4); }
  .grade3 { grid-template-columns: 1fr; }
  .form__acoes { flex-direction: column-reverse; }
  .form__acoes .btn { width: 100%; }
}

/* ---------- registro ---------- */
.voltar { display: inline-block; margin-bottom: var(--s-4); font-size: var(--t-small); }
.aviso-ok { margin: 0 0 var(--s-6); padding: var(--s-3) var(--s-4); border-radius: var(--r-sm); font-size: var(--t-small);
  border: 1px solid color-mix(in srgb, #34d399 45%, transparent); background: color-mix(in srgb, #34d399 10%, transparent); color: #6ee7b7; font-family: var(--font-mono); }
.aviso-ok::before { content: "ok · "; opacity: .8; }

/* ---------- alterações anteriores (consulta) ---------- */
.historico { padding-top: var(--s-6); border-top: 1px solid var(--line); margin-bottom: var(--s-5); }
.historico__titulo { font-size: clamp(28px, 1.6vw + 16px, 40px); line-height: 1.05; letter-spacing: -0.035em; }
.historico__texto { margin: var(--s-2) 0 0; max-width: 62ch; font-size: var(--t-small); color: var(--p-muted); }
.historico__texto strong { color: var(--p-ink); font-weight: 500; }

/* ---------- filtros ---------- */
.filtros { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: var(--s-4); align-items: end; margin-bottom: var(--s-7); }
.filtros__busca { grid-column: 3 / -1; }
.filtros__busca--curta { grid-column: 3 / 4; }
.filtros .btn { align-self: end; }
@media (max-width: 1180px) { .filtros { grid-template-columns: repeat(2, minmax(0, 1fr)); } .filtros__busca, .filtros__busca--curta { grid-column: 1 / -1; } }
@media (max-width: 640px) { .filtros { grid-template-columns: 1fr; gap: var(--s-3); } .filtros .btn { width: 100%; } }

.aviso { color: var(--p-muted); padding: var(--s-7) 0; text-align: center; display: flex; flex-direction: column; align-items: center; gap: var(--s-4); }
.aviso p { margin: 0; }

/* ---------- lista ---------- */
.dia { margin-bottom: var(--s-6); }
.dia__data { display: flex; align-items: center; gap: var(--s-3); font: 500 12px/1.3 var(--font-mono); letter-spacing: .12em; text-transform: uppercase; color: var(--p-muted); margin: 0 0 var(--s-3); }
.dia__data::after { content: ""; flex: 1; height: 1px; background: var(--line); }

.cartao {
  background: color-mix(in srgb, #0c1019 88%, transparent); border: 1px solid var(--line-strong); border-radius: var(--r-lg);
  margin-bottom: var(--s-3);
}
@media (hover: hover) and (pointer: fine) {
  .cartao:not(.aberto):hover { border-color: color-mix(in srgb, var(--p-accent) 55%, transparent); }
}
.cartao__cab { width: 100%; display: grid; grid-template-columns: 1fr auto; gap: var(--s-1) var(--s-4); padding: var(--s-4) var(--s-5); text-align: left; border-radius: var(--r-lg); }
.cartao__tipo { grid-column: 1; display: inline-flex; align-items: center; gap: var(--s-2); font: 500 12px/1.4 var(--font-mono); letter-spacing: .06em; text-transform: uppercase; color: var(--p-muted); }
.cartao__tipo .sep { opacity: .6; }
.cartao__titulo { grid-column: 1; font: 500 var(--t-h3)/1.35 var(--font-text); letter-spacing: 0; color: var(--p-ink); }
.cartao__meta { grid-column: 1; display: flex; flex-wrap: wrap; gap: var(--s-1) var(--s-4); font-size: var(--t-small); color: var(--p-muted); }
.cartao__meta span + span::before { content: '·'; margin-right: var(--s-4); opacity: .6; }
.cartao__seta { grid-column: 2; grid-row: 1 / span 3; align-self: center; color: var(--p-muted); transition: transform var(--m-panel) var(--ease); }
.cartao.aberto .cartao__seta { transform: rotate(180deg); }
.cartao__corpo { padding: var(--s-2) var(--s-5) var(--s-5); border-top: 1px solid var(--line); }
.cartao__pe { display: flex; justify-content: space-between; align-items: center; gap: var(--s-4); flex-wrap: wrap; margin-top: var(--s-5); padding-top: var(--s-4); border-top: 1px solid var(--line); font-size: var(--t-label); color: var(--p-muted); }
.cartao__botoes { display: flex; align-items: center; gap: var(--s-2); }
/* PDF: discreto, só texto mono e ícone */
.pdf {
  display: inline-flex; align-items: center; gap: 6px; min-height: 36px; padding: 0 10px;
  border: 0; border-radius: var(--r-sm); background: none; cursor: pointer;
  font: 500 12px/1 var(--font-mono); letter-spacing: .06em; text-transform: uppercase; color: var(--p-muted);
}
.pdf:hover, .pdf:focus-visible { color: var(--p-link); }
.form__pdf { margin-right: auto; }
.btn--perigo { color: var(--p-danger); }
/* selo de quem registrou pelo Claude */
.cartao__meta .via-claude { font: 500 11px/1.6 var(--font-mono); letter-spacing: .06em; text-transform: uppercase; color: var(--p-link); }
.mais { display: flex; flex-direction: column; align-items: center; gap: var(--s-2); margin: var(--s-6) 0 var(--s-4); }
.aviso-ok__acao { margin-left: var(--s-3); font: inherit; font-weight: 500; background: none; border: 0; padding: 0; cursor: pointer; text-decoration: underline; color: inherit; }
.lixo .cartao__cab { cursor: default; }
.lixo .cartao__pe { padding: 0 var(--s-5) var(--s-4); margin-top: 0; }
.mais__conta { font: 400 12px/1.4 var(--font-mono); color: var(--p-muted); }

/* ---------- conexão com o Claude ---------- */
.lateral__claude {
  display: flex; align-items: center; gap: var(--s-3); min-height: 44px; margin: 0 var(--s-3) var(--s-3); padding: 0 var(--s-3);
  border-radius: var(--r-md); font-size: var(--t-small); color: var(--p-muted); text-decoration: none;
  transition: background-color var(--m-out) var(--ease), color var(--m-out) var(--ease);
}
@media (hover: hover) and (pointer: fine) { .lateral__claude:hover { background: var(--tint); color: var(--p-ink); transition-duration: var(--m-in); } }
.lateral__claude[aria-current="page"] { background: var(--tint); color: var(--p-ink); box-shadow: inset 2px 0 0 var(--p-action); }
.cabeca__texto { margin: var(--s-4) 0 0; max-width: 68ch; color: var(--p-muted); }
.passos h2 { font-size: 22px; }
.passos .aviso-ok { margin: 0; }
.passos__texto { margin: 0; max-width: 72ch; color: var(--p-muted); }
.passos__texto strong { color: var(--p-ink); font-weight: 500; }
.passos code { font: 13px var(--font-mono); color: var(--p-link); }
.gerar { display: flex; align-items: flex-end; gap: var(--s-3); }
.gerar .campo { flex: 1; max-width: 420px; }
.cmd { display: flex; align-items: flex-start; gap: var(--s-3); }
.cmd pre { flex: 1; min-width: 0; margin: 0; padding: var(--s-4); background: var(--p-bg); border: 1px solid var(--line); border-radius: var(--r-md); white-space: pre-wrap; word-break: break-all; }
.cmd code { font: 13px/1.6 var(--font-mono); color: var(--p-ink); }
.outro { margin-top: var(--s-2); }
.outro summary { cursor: pointer; font: 500 13px/1.5 var(--font-mono); color: var(--p-muted); width: fit-content; }
.outro summary:hover { color: var(--p-link); }
.outro .cmd { margin-top: var(--s-3); }
.tokens { padding-top: var(--s-6); border-top: 1px solid var(--line); }
.tokens .historico__texto { margin-bottom: var(--s-5); }
.tokens__vazio { color: var(--p-muted); }
.tokens__lista { list-style: none; margin: 0 0 var(--s-5); padding: 0; }
.tokens__item { display: flex; align-items: center; justify-content: space-between; gap: var(--s-4); padding: var(--s-4) var(--s-5); }
.tokens__info { display: flex; flex-direction: column; gap: var(--s-1); min-width: 0; }
.tokens__info strong { font-weight: 500; }
.tokens__info span { font: 400 12px/1.5 var(--font-mono); color: var(--p-muted); }
@media (max-width: 640px) {
  .gerar, .cmd, .tokens__item { flex-direction: column; align-items: stretch; }
  .gerar .campo { max-width: none; }
}
@media (max-width: 640px) {
  .cartao__cab { padding: var(--s-4); }
  .cartao__corpo { padding: var(--s-2) var(--s-4) var(--s-4); }
  .cartao__botoes, .cartao__botoes .btn { width: 100%; }
  .cartao__botoes .btn { flex: 1; }
}
</style>

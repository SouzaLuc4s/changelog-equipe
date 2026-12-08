<script setup>
import { computed, onMounted, ref, nextTick } from 'vue'
import { CATEGORIAS } from '../../../lib/tipos.js'

const eu = ref(null)
const entradas = ref([])
const carregando = ref(true)
const falha = ref('')

// ---- menu lateral (filtro por categoria / campo) ----
const sel = ref({ tipo: '', campo: '' })
const abertas = ref(new Set())
const menuMovel = ref(false)

function escolherMenu(tipo = '', campo = '') {
  sel.value = { tipo, campo }
  if (tipo) abertas.value = new Set([...abertas.value, tipo])
  menuMovel.value = false
}
function alternarCategoria(tipo) {
  const s = new Set(abertas.value)
  s.has(tipo) ? s.delete(tipo) : s.add(tipo)
  abertas.value = s
}

// ---- filtros do topo ----
const operacao = ref('')
const membro = ref('')
const de = ref('')
const ate = ref('')
const busca = ref('')
const abertos = ref(new Set())

// ---- formulário ----
const hoje = () => new Date().toLocaleDateString('sv-SE')
const vazio = () => ({ data: hoje(), tipo: '', campo: '', operacao: '', chatbot: '', titulo: '', detalhes: '' })
const form = ref(vazio())
const editando = ref(null)
const formAberto = ref(false)
const salvando = ref(false)
const erroForm = ref('')
const refForm = ref(null)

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

async function carregar() {
  carregando.value = true
  falha.value = ''
  try {
    const d = await api('GET', '/api/entradas')
    eu.value = d.eu
    entradas.value = d.entradas
  } catch (e) {
    falha.value = e.message
  } finally {
    carregando.value = false
  }
}
onMounted(carregar)

function abrirForm() {
  formAberto.value = true
  nextTick(() => refForm.value?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
}

function novo() {
  editando.value = null
  form.value = vazio()
  // Já começa na categoria/campo escolhidos no menu.
  if (sel.value.tipo) escolherTipo(sel.value.tipo)
  if (sel.value.campo) escolherCampo(sel.value.campo)
  erroForm.value = ''
  abrirForm()
}

function editar(e) {
  editando.value = e.id
  form.value = { data: e.data, tipo: e.tipo, campo: e.campo, operacao: e.operacao, chatbot: e.chatbot, titulo: e.titulo, detalhes: e.detalhes }
  erroForm.value = ''
  abrirForm()
}

function fechar() {
  formAberto.value = false
  editando.value = null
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
    entradas.value.sort((a, b) => b.data.localeCompare(a.data) || b.criadoEm.localeCompare(a.criadoEm))
    fechar()
  } catch (e) {
    erroForm.value = e.message
  } finally {
    salvando.value = false
  }
}

async function remover(e) {
  if (!confirm(`Excluir a alteração "${e.titulo}"? Não dá para desfazer.`)) return
  try {
    await api('DELETE', `/api/entradas?id=${encodeURIComponent(e.id)}`)
    entradas.value = entradas.value.filter((x) => x.id !== e.id)
  } catch (err) {
    alert(err.message)
  }
}

// ---- listas e contagens ----
const operacoes = computed(() => [...new Set(entradas.value.map((e) => e.operacao))].sort())
const chatbots = computed(() => [...new Set(entradas.value.map((e) => e.chatbot).filter(Boolean))].sort())
const membros = computed(() => {
  const m = new Map(entradas.value.map((e) => [e.membro, e.nomeMembro]))
  return [...m].sort((a, b) => a[1].localeCompare(b[1]))
})

// Filtros do topo (sem o menu): base das contagens do menu.
const semMenu = computed(() => {
  const termo = busca.value.trim().toLowerCase()
  return entradas.value.filter(
    (e) =>
      (!operacao.value || e.operacao === operacao.value) &&
      (!membro.value || e.membro === membro.value) &&
      (!de.value || e.data >= de.value) &&
      (!ate.value || e.data <= ate.value) &&
      (!termo || `${e.titulo} ${e.chatbot} ${e.operacao} ${e.detalhes}`.toLowerCase().includes(termo))
  )
})

const contagem = computed(() => {
  const c = { total: semMenu.value.length }
  for (const e of semMenu.value) {
    c[e.tipo] = (c[e.tipo] || 0) + 1
    c[`${e.tipo}/${e.campo}`] = (c[`${e.tipo}/${e.campo}`] || 0) + 1
  }
  return c
})

const visiveis = computed(() =>
  semMenu.value.filter((e) => (!sel.value.tipo || e.tipo === sel.value.tipo) && (!sel.value.campo || e.campo === sel.value.campo))
)

const porData = computed(() => {
  const grupos = []
  for (const e of visiveis.value) {
    const ultimo = grupos[grupos.length - 1]
    if (ultimo && ultimo.data === e.data) ultimo.itens.push(e)
    else grupos.push({ data: e.data, itens: [e] })
  }
  return grupos
})

const tituloSecao = computed(() => {
  if (!sel.value.tipo) return 'Todas as alterações'
  const c = CATEGORIAS[sel.value.tipo]
  return sel.value.campo ? `${c.rotulo} › ${c.campos[sel.value.campo].rotulo}` : c.rotulo
})

const temFiltro = computed(() => operacao.value || membro.value || de.value || ate.value || busca.value)
function limpar() {
  operacao.value = membro.value = de.value = ate.value = busca.value = ''
}

function alternar(id) {
  const s = new Set(abertos.value)
  s.has(id) ? s.delete(id) : s.add(id)
  abertos.value = s
}

function dataBR(iso) {
  const [a, m, d] = iso.split('-')
  const dia = new Date(Number(a), Number(m) - 1, Number(d)).toLocaleDateString('pt-BR', { weekday: 'long' })
  return `${d}/${m}/${a} · ${dia}`
}

function sair() {
  window.location.href = '/api/logout'
}
</script>

<template>
  <div class="cl">
    <!-- ===== menu lateral ===== -->
    <aside class="cl-menu" :class="{ aberto: menuMovel }">
      <button class="cl-menu-item cl-todas" :class="{ ativo: !sel.tipo }" type="button" @click="escolherMenu()">
        Todas as alterações <span class="cl-num">{{ contagem.total || 0 }}</span>
      </button>

      <div v-for="(cat, k) in CATEGORIAS" :key="k" class="cl-cat" :style="{ '--cor': cat.cor }">
        <div class="cl-cat-cab" :class="{ ativo: sel.tipo === k && !sel.campo }">
          <button type="button" class="cl-cat-nome" @click="escolherMenu(k)">
            <i class="cl-ponto" /> {{ cat.rotulo }} <span class="cl-num">{{ contagem[k] || 0 }}</span>
          </button>
          <button type="button" class="cl-seta-menu" :aria-expanded="abertas.has(k)" :aria-label="`Mostrar campos de ${cat.rotulo}`" @click="alternarCategoria(k)">
            {{ abertas.has(k) ? '▾' : '▸' }}
          </button>
        </div>
        <ul v-if="abertas.has(k)">
          <li v-for="(f, ck) in cat.campos" :key="ck">
            <button type="button" class="cl-menu-item" :class="{ ativo: sel.tipo === k && sel.campo === ck, vazio: !contagem[`${k}/${ck}`] }" @click="escolherMenu(k, ck)">
              {{ f.rotulo }} <span class="cl-num">{{ contagem[`${k}/${ck}`] || 0 }}</span>
            </button>
          </li>
        </ul>
      </div>
    </aside>

    <!-- ===== conteúdo ===== -->
    <main class="cl-principal">
      <header class="cl-topo">
        <div>
          <button class="cl-abrir-menu" type="button" @click="menuMovel = !menuMovel">☰ Categorias</button>
          <h1>{{ tituloSecao }}</h1>
          <p class="cl-sutil" v-if="!carregando">
            {{ visiveis.length }} alteraç{{ visiveis.length === 1 ? 'ão' : 'ões' }}
            <template v-if="eu"> · {{ eu.nome }}</template>
          </p>
        </div>
        <div class="cl-acoes">
          <button class="cl-primario" type="button" @click="novo">+ Nova alteração</button>
          <button class="cl-sair" type="button" @click="sair">Sair</button>
        </div>
      </header>

      <form v-if="formAberto" ref="refForm" class="cl-form" @submit.prevent="enviar">
        <h2>{{ editando ? 'Editar alteração' : 'Nova alteração' }}</h2>

        <fieldset class="cl-tipos">
          <legend>1. Bloco / parte do fluxo</legend>
          <label v-for="(cat, k) in CATEGORIAS" :key="k" :class="{ ativo: form.tipo === k }" :style="{ '--cor': cat.cor }">
            <input type="radio" name="tipo" :value="k" :checked="form.tipo === k" @change="escolherTipo(k)" />
            <i class="cl-ponto" /> {{ cat.rotulo }}
          </label>
        </fieldset>

        <fieldset v-if="form.tipo" class="cl-tipos cl-campos">
          <legend>2. O que foi alterado</legend>
          <label v-for="(f, ck) in CATEGORIAS[form.tipo].campos" :key="ck" :class="{ ativo: form.campo === ck }" :style="{ '--cor': CATEGORIAS[form.tipo].cor }">
            <input type="radio" name="campo" :value="ck" :checked="form.campo === ck" @change="escolherCampo(ck)" />
            {{ f.rotulo }}
          </label>
        </fieldset>

        <div class="cl-grade">
          <label>Data <input v-model="form.data" type="date" required /></label>
          <label>Operação <input v-model="form.operacao" list="cl-ops" maxlength="100" placeholder="Ex.: Bela Car" required /></label>
          <label>Chatbot <span class="cl-opc">(opcional)</span><input v-model="form.chatbot" list="cl-bots" maxlength="100" placeholder="Ex.: SDR vendas" /></label>
        </div>
        <datalist id="cl-ops"><option v-for="o in operacoes" :key="o" :value="o" /></datalist>
        <datalist id="cl-bots"><option v-for="b in chatbots" :key="b" :value="b" /></datalist>

        <label class="cl-linha">Título <input v-model="form.titulo" maxlength="200" placeholder="Resumo curto da alteração" required /></label>
        <label class="cl-linha">
          Detalhes <span class="cl-opc">(aceita Markdown; o modelo aparece ao escolher o que foi alterado)</span>
          <textarea v-model="form.detalhes" rows="16" maxlength="20000" />
        </label>

        <p v-if="erroForm" class="cl-erro">{{ erroForm }}</p>
        <div class="cl-form-acoes">
          <button type="button" class="cl-sair" @click="fechar">Cancelar</button>
          <button type="submit" class="cl-primario" :disabled="salvando">{{ salvando ? 'Salvando…' : editando ? 'Salvar alterações' : 'Registrar' }}</button>
        </div>
      </form>

      <section class="cl-filtros">
        <label>
          Operação
          <select v-model="operacao">
            <option value="">Todas</option>
            <option v-for="o in operacoes" :key="o" :value="o">{{ o }}</option>
          </select>
        </label>
        <label>
          Membro
          <select v-model="membro">
            <option value="">Todos</option>
            <option v-for="[u, nome] in membros" :key="u" :value="u">{{ nome }}</option>
          </select>
        </label>
        <label>De <input v-model="de" type="date" /></label>
        <label>Até <input v-model="ate" type="date" /></label>
        <label class="cl-busca">Buscar <input v-model="busca" type="search" placeholder="Título, chatbot, conteúdo…" /></label>
        <button v-if="temFiltro" class="cl-limpar" type="button" @click="limpar">Limpar filtros</button>
      </section>

      <p v-if="carregando" class="cl-vazio">Carregando…</p>
      <p v-else-if="falha" class="cl-vazio cl-erro">Não foi possível carregar: {{ falha }} <button class="cl-limpar" @click="carregar">Tentar de novo</button></p>
      <p v-else-if="!entradas.length" class="cl-vazio">Nenhuma alteração registrada ainda. Clique em <strong>+ Nova alteração</strong> para começar.</p>
      <p v-else-if="!porData.length" class="cl-vazio">Nenhuma alteração nesta categoria com esses filtros.</p>

      <section v-for="g in porData" :key="g.data" class="cl-dia">
        <h2>{{ dataBR(g.data) }}</h2>
        <article v-for="e in g.itens" :key="e.id" class="cl-item" :style="{ '--cor': CATEGORIAS[e.tipo]?.cor }">
          <button class="cl-cab" type="button" :aria-expanded="abertos.has(e.id)" @click="alternar(e.id)">
            <span class="cl-tipo">{{ CATEGORIAS[e.tipo]?.rotulo || e.tipo }} › {{ rotuloCampo(e) }}</span>
            <strong class="cl-titulo">{{ e.titulo }}</strong>
            <span class="cl-meta">
              <span class="cl-chip">Operação: {{ e.operacao }}</span>
              <span v-if="e.chatbot" class="cl-chip">Chatbot: {{ e.chatbot }}</span>
              <span class="cl-chip">{{ e.nomeMembro }}</span>
            </span>
            <span class="cl-seta" aria-hidden="true">{{ abertos.has(e.id) ? '−' : '+' }}</span>
          </button>
          <div v-if="abertos.has(e.id)" class="cl-corpo">
            <div class="vp-doc" v-html="e.html" />
            <footer class="cl-rodape">
              <span>
                Registrado em {{ new Date(e.criadoEm).toLocaleString('pt-BR') }}
                <template v-if="e.atualizadoEm !== e.criadoEm"> · editado em {{ new Date(e.atualizadoEm).toLocaleString('pt-BR') }}<template v-if="e.editadoPor"> por {{ e.editadoPor }}</template></template>
              </span>
              <span class="cl-botoes">
                <button type="button" @click="editar(e)">Editar</button>
                <button type="button" class="cl-perigo" @click="remover(e)">Excluir</button>
              </span>
            </footer>
          </div>
        </article>
      </section>
    </main>
  </div>
</template>

<style scoped>
.cl { display: grid; grid-template-columns: 280px 1fr; gap: 32px; max-width: 1360px; margin: 0 auto; padding: 24px 24px 64px; align-items: start; }

/* menu lateral */
.cl-menu { position: sticky; top: calc(var(--vp-nav-height) + 16px); max-height: calc(100vh - var(--vp-nav-height) - 32px); overflow-y: auto; border-right: 1px solid var(--vp-c-divider); padding-right: 16px; }
.cl-menu ul { list-style: none; margin: 2px 0 8px; padding: 0 0 0 14px; border-left: 1px solid var(--vp-c-divider); margin-left: 11px; }
.cl-menu-item { width: 100%; display: flex; justify-content: space-between; align-items: center; gap: 8px; text-align: left; padding: 5px 10px; border-radius: 6px; font-size: 13px; color: var(--vp-c-text-2); line-height: 1.35; }
.cl-menu-item:hover { color: var(--vp-c-text-1); background: var(--vp-c-default-soft); }
.cl-menu-item.ativo { color: var(--vp-c-text-1); background: var(--vp-c-default-soft); font-weight: 600; }
.cl-menu-item.vazio .cl-num { opacity: .45; }
.cl-todas { font-size: 14px; font-weight: 600; margin-bottom: 10px; }
.cl-cat { margin-bottom: 2px; }
.cl-cat-cab { display: flex; align-items: center; border-radius: 6px; }
.cl-cat-cab:hover, .cl-cat-cab.ativo { background: var(--vp-c-default-soft); }
.cl-cat-nome { flex: 1; display: flex; align-items: center; gap: 8px; padding: 7px 4px 7px 10px; font-size: 14px; font-weight: 600; color: var(--vp-c-text-1); text-align: left; }
.cl-cat-nome .cl-num { margin-left: auto; }
.cl-seta-menu { padding: 6px 10px; color: var(--vp-c-text-3); font-size: 12px; }
.cl-seta-menu:hover { color: var(--vp-c-text-1); }
.cl-num { font-size: 11px; font-weight: 500; background: var(--vp-c-default-soft); border-radius: 10px; padding: 0 7px; font-variant-numeric: tabular-nums; color: var(--vp-c-text-2); }
.cl-ponto { width: 8px; height: 8px; border-radius: 50%; background: var(--cor); display: inline-block; flex: none; }
.cl-abrir-menu { display: none; }

@media (max-width: 860px) {
  .cl { grid-template-columns: 1fr; gap: 16px; }
  .cl-menu { display: none; position: static; max-height: none; border: 1px solid var(--vp-c-divider); border-radius: 10px; padding: 10px; }
  .cl-menu.aberto { display: block; }
  .cl-abrir-menu { display: inline-block; border: 1px solid var(--vp-c-divider); border-radius: 8px; padding: 4px 12px; font-size: 13px; margin-bottom: 10px; color: var(--vp-c-text-2); }
}

/* topo */
.cl-principal { min-width: 0; }
.cl-topo { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; margin-bottom: 20px; flex-wrap: wrap; }
.cl-topo h1 { font-size: 26px; font-weight: 700; line-height: 1.25; margin: 0; }
.cl-sutil { color: var(--vp-c-text-2); margin: 4px 0 0; font-size: 14px; }
.cl-acoes { display: flex; gap: 8px; }
.cl-primario { background: var(--vp-c-brand-1); color: var(--vp-c-white); border-radius: 8px; padding: 7px 16px; font-size: 14px; font-weight: 600; }
.cl-primario:hover { background: var(--vp-c-brand-2); }
.cl-primario:disabled { opacity: .6; cursor: wait; }
.cl-sair { border: 1px solid var(--vp-c-divider); border-radius: 8px; padding: 6px 14px; font-size: 14px; color: var(--vp-c-text-2); }
.cl-sair:hover { color: var(--vp-c-text-1); border-color: var(--vp-c-text-3); }

/* formulário */
.cl-form { border: 1px solid var(--vp-c-divider); border-radius: 12px; padding: 20px; margin-bottom: 28px; background: var(--vp-c-bg-soft); display: flex; flex-direction: column; gap: 14px; scroll-margin-top: calc(var(--vp-nav-height) + 16px); }
.cl-form h2 { font-size: 18px; font-weight: 700; margin: 0; }
.cl-form label { display: flex; flex-direction: column; gap: 4px; font-size: 12px; font-weight: 600; color: var(--vp-c-text-2); }
.cl-form input:not([type=radio]), .cl-form textarea { border: 1px solid var(--vp-c-divider); border-radius: 8px; padding: 8px 10px; font-size: 14px; font-weight: 400; color: var(--vp-c-text-1); background: var(--vp-c-bg); font-family: inherit; }
.cl-form textarea { font-family: var(--vp-font-family-mono); font-size: 13px; line-height: 1.5; resize: vertical; }
.cl-form input:focus, .cl-form textarea:focus { outline: 2px solid var(--vp-c-brand-1); outline-offset: -1px; }
.cl-opc { font-weight: 400; color: var(--vp-c-text-3); }
.cl-tipos { border: 0; padding: 0; margin: 0; display: flex; flex-wrap: wrap; gap: 8px; }
.cl-tipos legend { font-size: 12px; font-weight: 600; color: var(--vp-c-text-2); margin-bottom: 6px; }
.cl-tipos label { flex-direction: row; align-items: center; gap: 6px; border: 1px solid var(--vp-c-divider); border-radius: 8px; padding: 7px 12px; font-size: 14px; font-weight: 500; color: var(--vp-c-text-1); background: var(--vp-c-bg); cursor: pointer; }
.cl-tipos label.ativo { border-color: var(--cor); box-shadow: inset 0 0 0 1px var(--cor); }
.cl-campos label { font-size: 13px; padding: 6px 10px; }
.cl-tipos input { position: absolute; opacity: 0; pointer-events: none; }
.cl-grade { display: grid; grid-template-columns: 170px 1fr 1fr; gap: 12px; }
@media (max-width: 640px) { .cl-grade { grid-template-columns: 1fr; } }
.cl-form-acoes { display: flex; justify-content: flex-end; gap: 8px; }
.cl-erro { color: var(--vp-c-danger-1); font-size: 14px; margin: 0; }

/* filtros */
.cl-filtros { display: flex; flex-wrap: wrap; gap: 12px; align-items: flex-end; margin-bottom: 24px; }
.cl-filtros label { display: flex; flex-direction: column; gap: 4px; font-size: 12px; font-weight: 600; color: var(--vp-c-text-2); }
.cl-filtros select, .cl-filtros input { border: 1px solid var(--vp-c-divider); border-radius: 8px; padding: 6px 10px; font-size: 14px; font-weight: 400; color: var(--vp-c-text-1); background: var(--vp-c-bg); min-width: 140px; }
.cl-busca { flex: 1; min-width: 200px; }
.cl-limpar { font-size: 13px; color: var(--vp-c-brand-1); padding: 6px 4px; }

.cl-vazio { color: var(--vp-c-text-2); padding: 32px 0; text-align: center; }

/* lista */
.cl-dia { margin-bottom: 28px; }
.cl-dia h2 { font-size: 13px; font-weight: 600; text-transform: uppercase; letter-spacing: .04em; color: var(--vp-c-text-2); margin: 0 0 10px; }
.cl-item { border: 1px solid var(--vp-c-divider); border-left: 3px solid var(--cor); border-radius: 8px; margin-bottom: 8px; background: var(--vp-c-bg); }
.cl-cab { width: 100%; display: grid; grid-template-columns: 1fr auto; gap: 4px 12px; text-align: left; padding: 12px 16px; }
.cl-tipo { grid-column: 1; font-size: 12px; font-weight: 600; color: var(--cor); }
.cl-titulo { grid-column: 1; font-size: 15px; color: var(--vp-c-text-1); }
.cl-meta { grid-column: 1; display: flex; flex-wrap: wrap; gap: 6px; margin-top: 4px; }
.cl-chip { font-size: 12px; color: var(--vp-c-text-2); background: var(--vp-c-default-soft); border-radius: 6px; padding: 1px 8px; }
.cl-seta { grid-column: 2; grid-row: 1 / span 3; align-self: center; font-size: 20px; color: var(--vp-c-text-3); width: 20px; text-align: center; }
.cl-corpo { padding: 0 16px 12px; border-top: 1px solid var(--vp-c-divider); }
.cl-corpo :deep(h2) { font-size: 15px; margin: 16px 0 6px; padding: 0; border: 0; letter-spacing: 0; line-height: 1.4; }
.cl-corpo :deep(h3) { font-size: 14px; margin: 12px 0 4px; }
.cl-corpo :deep(p), .cl-corpo :deep(ul) { margin: 6px 0; }
.cl-rodape { display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; margin-top: 12px; padding-top: 10px; border-top: 1px dashed var(--vp-c-divider); font-size: 12px; color: var(--vp-c-text-3); }
.cl-botoes { display: flex; gap: 6px; }
.cl-botoes button { border: 1px solid var(--vp-c-divider); border-radius: 6px; padding: 3px 12px; font-size: 13px; color: var(--vp-c-text-1); }
.cl-botoes button:hover { border-color: var(--vp-c-text-3); }
.cl-botoes .cl-perigo { color: var(--vp-c-danger-1); }
</style>

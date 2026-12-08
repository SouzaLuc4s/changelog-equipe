<script setup>
import { computed, onMounted, ref, nextTick } from 'vue'
import { TIPOS, MODELOS } from '../../../lib/tipos.js'

const eu = ref(null)
const entradas = ref([])
const carregando = ref(true)
const falha = ref('')

const aba = ref('todos')
const operacao = ref('')
const membro = ref('')
const de = ref('')
const ate = ref('')
const busca = ref('')
const abertos = ref(new Set())

// ---- formulário ----
const hoje = () => new Date().toLocaleDateString('sv-SE')
const vazio = () => ({ data: hoje(), tipo: '', operacao: '', chatbot: '', titulo: '', detalhes: '' })
const form = ref(vazio())
const editando = ref(null) // id da entrada em edição, ou null para nova
const formAberto = ref(false)
const salvando = ref(false)
const erroForm = ref('')
const campoTitulo = ref(null)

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

function novo() {
  editando.value = null
  form.value = vazio()
  erroForm.value = ''
  formAberto.value = true
}

function editar(e) {
  editando.value = e.id
  form.value = { data: e.data, tipo: e.tipo, operacao: e.operacao, chatbot: e.chatbot, titulo: e.titulo, detalhes: e.detalhes }
  erroForm.value = ''
  formAberto.value = true
  nextTick(() => campoTitulo.value?.scrollIntoView({ behavior: 'smooth', block: 'center' }))
}

function fechar() {
  formAberto.value = false
  editando.value = null
}

// Ao escolher o tipo, preenche os detalhes com o modelo se ainda estiverem vazios
// (ou se ainda forem o modelo de outro tipo, sem alterações).
function escolherTipo(t) {
  const d = form.value.detalhes.trim()
  if (!d || Object.values(MODELOS).some((m) => m.trim() === d)) form.value.detalhes = MODELOS[t]
  form.value.tipo = t
}

async function enviar() {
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

const podeMexer = (e) => eu.value && (eu.value.admin || e.membro === eu.value.u)

// ---- filtros ----
const operacoes = computed(() => [...new Set(entradas.value.map((e) => e.operacao))].sort())
const chatbots = computed(() => [...new Set(entradas.value.map((e) => e.chatbot).filter(Boolean))].sort())
const membros = computed(() => {
  const m = new Map(entradas.value.map((e) => [e.membro, e.nomeMembro]))
  return [...m].sort((a, b) => a[1].localeCompare(b[1]))
})

const semAba = computed(() => {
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
  const c = { todos: semAba.value.length }
  for (const k of Object.keys(TIPOS)) c[k] = semAba.value.filter((e) => e.tipo === k).length
  return c
})

const visiveis = computed(() => (aba.value === 'todos' ? semAba.value : semAba.value.filter((e) => e.tipo === aba.value)))

const porData = computed(() => {
  const grupos = []
  for (const e of visiveis.value) {
    const ultimo = grupos[grupos.length - 1]
    if (ultimo && ultimo.data === e.data) ultimo.itens.push(e)
    else grupos.push({ data: e.data, itens: [e] })
  }
  return grupos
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

const titulo = computed(() => (eu.value ? (eu.value.admin ? 'Changelog — Equipe toda' : `Changelog — ${eu.value.nome}`) : 'Changelog'))

function sair() {
  window.location.href = '/api/logout'
}
</script>

<template>
  <div class="cl">
    <header class="cl-topo">
      <div>
        <h1>{{ titulo }}</h1>
        <p class="cl-sutil" v-if="!carregando">
          {{ entradas.length }} alteraç{{ entradas.length === 1 ? 'ão registrada' : 'ões registradas' }}
          <template v-if="eu"> · {{ eu.nome }}{{ eu.admin ? ' (admin)' : '' }}</template>
        </p>
      </div>
      <div class="cl-acoes">
        <button class="cl-primario" type="button" @click="novo">+ Nova alteração</button>
        <button class="cl-sair" type="button" @click="sair">Sair</button>
      </div>
    </header>

    <form v-if="formAberto" class="cl-form" @submit.prevent="enviar">
      <h2>{{ editando ? 'Editar alteração' : 'Nova alteração' }}</h2>

      <fieldset class="cl-tipos">
        <legend>Tipo de alteração</legend>
        <label v-for="(t, k) in TIPOS" :key="k" :class="{ ativo: form.tipo === k }" :style="{ '--cor': t.cor }">
          <input type="radio" name="tipo" :value="k" :checked="form.tipo === k" @change="escolherTipo(k)" required />
          <i class="cl-ponto" /> {{ t.rotulo }}
        </label>
      </fieldset>

      <div class="cl-grade">
        <label>Data <input v-model="form.data" type="date" required /></label>
        <label>Operação <input v-model="form.operacao" list="cl-ops" maxlength="100" placeholder="Ex.: Bela Car" required /></label>
        <label>Chatbot <span class="cl-opc">(opcional)</span><input v-model="form.chatbot" list="cl-bots" maxlength="100" placeholder="Ex.: Atendimento Vendas" /></label>
      </div>
      <datalist id="cl-ops"><option v-for="o in operacoes" :key="o" :value="o" /></datalist>
      <datalist id="cl-bots"><option v-for="b in chatbots" :key="b" :value="b" /></datalist>

      <label class="cl-linha">Título <input ref="campoTitulo" v-model="form.titulo" maxlength="200" placeholder="Resumo curto da alteração" required /></label>
      <label class="cl-linha">
        Detalhes <span class="cl-opc">(aceita Markdown: ## título, - lista, ```bloco de código```)</span>
        <textarea v-model="form.detalhes" rows="14" maxlength="20000" placeholder="Escolha o tipo para preencher um modelo" />
      </label>

      <p v-if="erroForm" class="cl-erro">{{ erroForm }}</p>
      <div class="cl-form-acoes">
        <button type="button" class="cl-sair" @click="fechar">Cancelar</button>
        <button type="submit" class="cl-primario" :disabled="salvando">{{ salvando ? 'Salvando…' : editando ? 'Salvar alterações' : 'Registrar' }}</button>
      </div>
    </form>

    <nav class="cl-abas" role="tablist">
      <button role="tab" :aria-selected="aba === 'todos'" :class="{ ativo: aba === 'todos' }" @click="aba = 'todos'">
        Todas <span>{{ contagem.todos }}</span>
      </button>
      <button v-for="(t, k) in TIPOS" :key="k" role="tab" :aria-selected="aba === k" :class="{ ativo: aba === k }" :style="{ '--cor': t.cor }" @click="aba = k">
        <i class="cl-ponto" /> {{ t.rotulo }} <span>{{ contagem[k] }}</span>
      </button>
    </nav>

    <section class="cl-filtros">
      <label>
        Operação
        <select v-model="operacao">
          <option value="">Todas</option>
          <option v-for="o in operacoes" :key="o" :value="o">{{ o }}</option>
        </select>
      </label>
      <label v-if="eu?.admin">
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
    <p v-else-if="!porData.length" class="cl-vazio">Nenhuma alteração encontrada com esses filtros.</p>

    <section v-for="g in porData" :key="g.data" class="cl-dia">
      <h2>{{ dataBR(g.data) }}</h2>
      <article v-for="e in g.itens" :key="e.id" class="cl-item" :style="{ '--cor': TIPOS[e.tipo]?.cor }">
        <button class="cl-cab" type="button" :aria-expanded="abertos.has(e.id)" @click="alternar(e.id)">
          <span class="cl-tipo">{{ TIPOS[e.tipo]?.rotulo }}</span>
          <strong class="cl-titulo">{{ e.titulo }}</strong>
          <span class="cl-meta">
            <span class="cl-chip">Operação: {{ e.operacao }}</span>
            <span v-if="e.chatbot" class="cl-chip">Chatbot: {{ e.chatbot }}</span>
            <span v-if="eu?.admin" class="cl-chip">{{ e.nomeMembro }}</span>
          </span>
          <span class="cl-seta" aria-hidden="true">{{ abertos.has(e.id) ? '−' : '+' }}</span>
        </button>
        <div v-if="abertos.has(e.id)" class="cl-corpo">
          <div class="vp-doc" v-html="e.html" />
          <footer class="cl-rodape">
            <span>Registrado em {{ new Date(e.criadoEm).toLocaleString('pt-BR') }}<template v-if="e.atualizadoEm !== e.criadoEm"> · editado em {{ new Date(e.atualizadoEm).toLocaleString('pt-BR') }}</template></span>
            <span v-if="podeMexer(e)" class="cl-botoes">
              <button type="button" @click="editar(e)">Editar</button>
              <button type="button" class="cl-perigo" @click="remover(e)">Excluir</button>
            </span>
          </footer>
        </div>
      </article>
    </section>
  </div>
</template>

<style scoped>
.cl { max-width: 1040px; margin: 0 auto; padding: 32px 24px 64px; }
.cl-topo { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; margin-bottom: 20px; flex-wrap: wrap; }
.cl-topo h1 { font-size: 28px; font-weight: 700; line-height: 1.2; margin: 0; }
.cl-sutil { color: var(--vp-c-text-2); margin: 4px 0 0; font-size: 14px; }
.cl-acoes { display: flex; gap: 8px; }
.cl-primario { background: var(--vp-c-brand-1); color: var(--vp-c-white); border-radius: 8px; padding: 7px 16px; font-size: 14px; font-weight: 600; }
.cl-primario:hover { background: var(--vp-c-brand-2); }
.cl-primario:disabled { opacity: .6; cursor: wait; }
.cl-sair { border: 1px solid var(--vp-c-divider); border-radius: 8px; padding: 6px 14px; font-size: 14px; color: var(--vp-c-text-2); }
.cl-sair:hover { color: var(--vp-c-text-1); border-color: var(--vp-c-text-3); }

.cl-form { border: 1px solid var(--vp-c-divider); border-radius: 12px; padding: 20px; margin-bottom: 28px; background: var(--vp-c-bg-soft); display: flex; flex-direction: column; gap: 14px; }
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
.cl-tipos input { position: absolute; opacity: 0; pointer-events: none; }
.cl-grade { display: grid; grid-template-columns: 170px 1fr 1fr; gap: 12px; }
@media (max-width: 640px) { .cl-grade { grid-template-columns: 1fr; } }
.cl-form-acoes { display: flex; justify-content: flex-end; gap: 8px; }
.cl-erro { color: var(--vp-c-danger-1); font-size: 14px; margin: 0; }

.cl-abas { display: flex; flex-wrap: wrap; gap: 6px; border-bottom: 1px solid var(--vp-c-divider); margin-bottom: 16px; }
.cl-abas button { display: inline-flex; align-items: center; gap: 6px; padding: 8px 12px; font-size: 14px; color: var(--vp-c-text-2); border-bottom: 2px solid transparent; margin-bottom: -1px; }
.cl-abas button:hover { color: var(--vp-c-text-1); }
.cl-abas button.ativo { color: var(--vp-c-text-1); border-bottom-color: var(--cor, var(--vp-c-brand-1)); font-weight: 600; }
.cl-abas button span { font-size: 12px; background: var(--vp-c-default-soft); border-radius: 10px; padding: 0 7px; font-variant-numeric: tabular-nums; }
.cl-ponto { width: 8px; height: 8px; border-radius: 50%; background: var(--cor); display: inline-block; }

.cl-filtros { display: flex; flex-wrap: wrap; gap: 12px; align-items: flex-end; margin-bottom: 24px; }
.cl-filtros label { display: flex; flex-direction: column; gap: 4px; font-size: 12px; font-weight: 600; color: var(--vp-c-text-2); }
.cl-filtros select, .cl-filtros input { border: 1px solid var(--vp-c-divider); border-radius: 8px; padding: 6px 10px; font-size: 14px; font-weight: 400; color: var(--vp-c-text-1); background: var(--vp-c-bg); min-width: 150px; }
.cl-busca { flex: 1; min-width: 220px; }
.cl-limpar { font-size: 13px; color: var(--vp-c-brand-1); padding: 6px 4px; }

.cl-vazio { color: var(--vp-c-text-2); padding: 32px 0; text-align: center; }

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

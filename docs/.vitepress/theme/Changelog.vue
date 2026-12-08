<script setup>
import { computed, ref } from 'vue'
import { TIPOS } from '../../../lib/tipos.js'

const props = defineProps({
  entradas: { type: Array, required: true },
  titulo: { type: String, default: 'Changelog' },
  mostrarMembro: { type: Boolean, default: false }
})

const aba = ref('todos')
const operacao = ref('')
const membro = ref('')
const de = ref('')
const ate = ref('')
const busca = ref('')
const abertos = ref(new Set())

const operacoes = computed(() => [...new Set(props.entradas.map((e) => e.operacao))].sort())
const membros = computed(() => {
  const m = new Map(props.entradas.map((e) => [e.membro, e.nomeMembro]))
  return [...m].sort((a, b) => a[1].localeCompare(b[1]))
})

// Filtros, menos a aba: usado para contar quantas entradas cada aba teria.
const semAba = computed(() => {
  const termo = busca.value.trim().toLowerCase()
  return props.entradas.filter(
    (e) =>
      (!operacao.value || e.operacao === operacao.value) &&
      (!membro.value || e.membro === membro.value) &&
      (!de.value || e.data >= de.value) &&
      (!ate.value || e.data <= ate.value) &&
      (!termo || `${e.titulo} ${e.chatbot} ${e.operacao} ${e.html}`.toLowerCase().includes(termo))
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

function sair() {
  window.location.href = '/api/logout'
}
</script>

<template>
  <div class="cl">
    <header class="cl-topo">
      <div>
        <h1>{{ titulo }}</h1>
        <p class="cl-sutil">{{ entradas.length }} alteraç{{ entradas.length === 1 ? 'ão registrada' : 'ões registradas' }}</p>
      </div>
      <button class="cl-sair" type="button" @click="sair">Sair</button>
    </header>

    <nav class="cl-abas" role="tablist">
      <button role="tab" :aria-selected="aba === 'todos'" :class="{ ativo: aba === 'todos' }" @click="aba = 'todos'">
        Todas <span>{{ contagem.todos }}</span>
      </button>
      <button
        v-for="(t, k) in TIPOS"
        :key="k"
        role="tab"
        :aria-selected="aba === k"
        :class="{ ativo: aba === k }"
        :style="{ '--cor': t.cor }"
        @click="aba = k"
      >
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
      <label v-if="mostrarMembro">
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

    <p v-if="!porData.length" class="cl-vazio">Nenhuma alteração encontrada com esses filtros.</p>

    <section v-for="g in porData" :key="g.data" class="cl-dia">
      <h2>{{ dataBR(g.data) }}</h2>
      <article v-for="e in g.itens" :key="e.id" class="cl-item" :style="{ '--cor': TIPOS[e.tipo].cor }">
        <button class="cl-cab" type="button" :aria-expanded="abertos.has(e.id)" @click="alternar(e.id)">
          <span class="cl-tipo">{{ TIPOS[e.tipo].rotulo }}</span>
          <strong class="cl-titulo">{{ e.titulo }}</strong>
          <span class="cl-meta">
            <span class="cl-chip">Operação: {{ e.operacao }}</span>
            <span v-if="e.chatbot" class="cl-chip">Chatbot: {{ e.chatbot }}</span>
            <span v-if="mostrarMembro" class="cl-chip">{{ e.nomeMembro }}</span>
          </span>
          <span class="cl-seta" aria-hidden="true">{{ abertos.has(e.id) ? '−' : '+' }}</span>
        </button>
        <div v-if="abertos.has(e.id)" class="cl-corpo vp-doc" v-html="e.html" />
      </article>
    </section>
  </div>
</template>

<style scoped>
.cl { max-width: 1040px; margin: 0 auto; padding: 32px 24px 64px; }
.cl-topo { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; margin-bottom: 20px; }
.cl-topo h1 { font-size: 28px; font-weight: 700; line-height: 1.2; margin: 0; }
.cl-sutil { color: var(--vp-c-text-2); margin: 4px 0 0; font-size: 14px; }
.cl-sair { border: 1px solid var(--vp-c-divider); border-radius: 8px; padding: 6px 14px; font-size: 14px; color: var(--vp-c-text-2); }
.cl-sair:hover { color: var(--vp-c-text-1); border-color: var(--vp-c-text-3); }

.cl-abas { display: flex; flex-wrap: wrap; gap: 6px; border-bottom: 1px solid var(--vp-c-divider); margin-bottom: 16px; }
.cl-abas button { display: inline-flex; align-items: center; gap: 6px; padding: 8px 12px; font-size: 14px; color: var(--vp-c-text-2); border-bottom: 2px solid transparent; margin-bottom: -1px; }
.cl-abas button:hover { color: var(--vp-c-text-1); }
.cl-abas button.ativo { color: var(--vp-c-text-1); border-bottom-color: var(--cor, var(--vp-c-brand-1)); font-weight: 600; }
.cl-abas button span { font-size: 12px; background: var(--vp-c-default-soft); border-radius: 10px; padding: 0 7px; font-variant-numeric: tabular-nums; }
.cl-ponto { width: 8px; height: 8px; border-radius: 50%; background: var(--cor); }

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
.cl-corpo { padding: 0 16px 8px; border-top: 1px solid var(--vp-c-divider); }
.cl-corpo :deep(h2) { font-size: 15px; margin: 16px 0 6px; padding: 0; border: 0; letter-spacing: 0; line-height: 1.4; }
.cl-corpo :deep(h3) { font-size: 14px; margin: 12px 0 4px; }
.cl-corpo :deep(p), .cl-corpo :deep(ul) { margin: 6px 0; }
</style>

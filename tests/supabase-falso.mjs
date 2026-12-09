// Supabase falso em memória, só o que lib/db.js usa (tests/api.test.mjs troca o pacote por este).
// As funções do banco (rpc) imitam as de scripts/criar-tabelas.sql.
export const db = {
  usuarios: [{ usuario: 'lucas', nome: 'Lucas', sessao: 0, admin: true }, { usuario: 'maria', nome: 'Maria', sessao: 0, admin: false }],
  entradas: [{ id: '22222222-2222-4222-8222-222222222222', membro: 'maria', data: '2026-12-01', tipo: 'agente', campo: 'prompt', operacao: 'Bela Car', ambiente: 'genesistelecom', chatbot: 'SDR', titulo: 'De Maria', detalhes: '', criado_em: '2026-12-01T10:00:00Z', atualizado_em: '2026-12-01T10:00:00Z', editado_por: null }],
  tokens_claude: [],
  limites: {}
}
let n = 0
const uuid = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`
const juntar = (t, r) => {
  const o = { ...r }
  const u = db.usuarios.find((x) => x.usuario === (r.membro || r.usuario))
  if (t !== 'usuarios') o.usuarios = u ? { nome: u.nome } : null
  return o
}
const chave = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim().replace(/\s+/g, ' ')
export function createClient() {
  return {
    rpc(nome, a) {
      const passa = (e) => !e.excluido_em && (!a.p_operacao || chave(e.operacao) === chave(a.p_operacao)) && (!a.p_ambiente || chave(e.ambiente) === chave(a.p_ambiente)) && (!a.p_chatbot || chave(e.chatbot) === chave(a.p_chatbot)) && (!a.p_membro || e.membro === a.p_membro) && (!a.p_de || e.data >= a.p_de) && (!a.p_ate || e.data <= a.p_ate) && (!a.p_busca || [e.titulo, e.chatbot, e.operacao, e.ambiente, e.detalhes].join(' ').toLowerCase().includes(a.p_busca.toLowerCase()))
      const ordem = (x, y) => (y.data + y.criado_em + y.id).localeCompare(x.data + x.criado_em + x.id)
      if (nome === 'listar_entradas') { const l = db.entradas.filter((e) => passa(e) && (!a.p_tipo || e.tipo === a.p_tipo) && (!a.p_campo || e.campo === a.p_campo)).sort(ordem).slice(a.p_offset, a.p_offset + Math.min(a.p_limite, 100)); return Promise.resolve({ data: l.map((e) => ({ ...e, nome_membro: db.usuarios.find((u) => u.usuario === e.membro)?.nome })) }) }
      if (nome === 'contar_entradas') { const c = {}; for (const e of db.entradas.filter(passa)) { const k = e.tipo + '/' + e.campo; c[k] = c[k] || { tipo: e.tipo, campo: e.campo, n: 0 }; c[k].n++ } return Promise.resolve({ data: Object.values(c) }) }
      if (nome === 'facetas_entradas') { const vivas = db.entradas.filter((e) => !e.excluido_em); const u = (k) => [...new Set(vivas.map((e) => e[k]).filter(Boolean))].sort(); return Promise.resolve({ data: { operacoes: u('operacao'), ambientes: u('ambiente'), chatbots: u('chatbot'), membros: db.usuarios.filter((x) => vivas.some((e) => e.membro === x.usuario)).map((x) => [x.usuario, x.nome]) } }) }
      if (nome === 'normalizar_nomes') { const o = {}; for (const c of ['operacao', 'ambiente', 'chatbot']) { const n = {}; for (const e of db.entradas) if (!e.excluido_em && e.id !== a.p_excluir && e[c] && chave(e[c]) === chave(a['p_' + c])) n[e[c]] = (n[e[c]] || 0) + 1; o[c] = Object.entries(n).sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0]))[0]?.[0] ?? String(a['p_' + c] || '').trim().replace(/\s+/g, ' ') } return Promise.resolve({ data: o }) }
      if (nome === 'consumir_tentativa') { db.limites[a.p_chave] = (db.limites[a.p_chave] || 0) + 1; return Promise.resolve({ data: db.limites[a.p_chave] <= a.p_max }) }
      return Promise.resolve({ data: null })
    },
    from(t) {
      const filtros = []; let modo = 'select', dados, opts = {}, lim
      const acha = () => (Array.isArray(db[t]) ? db[t] : []).filter((r) => filtros.every((f) => f(r)))
      const roda = () => {
        if (modo === 'insert') {
          const r = { id: uuid(), origem: 'site', criado_em: new Date().toISOString(), atualizado_em: new Date().toISOString(), usado_em: null, editado_por: null, excluido_em: null, ...dados }
          if (t === 'tokens_claude' && db[t].some((x) => x.hash === r.hash)) return { error: { message: 'dup' } }
          db[t].push(r); return { data: [juntar(t, r)] }
        }
        const l = acha()
        if (modo === 'delete') for (const r of l) db[t].splice(db[t].indexOf(r), 1)
        if (modo === 'update') for (const r of l) Object.assign(r, dados)
        if (opts.head) return { count: l.length, data: null }
        return { data: l.slice(0, lim ?? l.length).map((r) => juntar(t, r)) }
      }
      const q = {
        select(_c, o = {}) { if (modo === 'select') opts = o; return q },
        insert(d) { modo = 'insert'; dados = d; return q },
        update(d) { modo = 'update'; dados = d; return q },
        delete() { modo = 'delete'; return q },
        eq(k, v) { filtros.push((r) => r[k] === v); return q },
        is(k, v) { filtros.push((r) => (r[k] ?? null) === v); return q },
        not(k, op, v) { if (op !== 'is') throw new Error('not: só "is"'); filtros.push((r) => (r[k] ?? null) !== v); return q },
        lt(k, v) { filtros.push((r) => r[k] != null && r[k] < v); return q },
        in(k, l) { filtros.push((r) => l.includes(r[k])); return q },
        ilike(k, v) { const alvo = v.replace(/\\(.)/g, '$1').toLowerCase(); filtros.push((r) => String(r[k] || '').toLowerCase() === alvo); return q },
        order() { return q }, limit(x) { lim = x; return q },
        single() { const r = roda(); return Promise.resolve(r.error ? r : { data: r.data[0] }) },
        maybeSingle() { const r = roda(); return Promise.resolve({ data: r.data[0] || null }) },
        then(res, rej) { return Promise.resolve(roda()).then(res, rej) }
      }
      return q
    }
  }
}

// Lê as entradas em changelog/<membro>/*.md e gera as páginas do VitePress:
//   docs/membros/<membro>/index.md + entradas.json  (só o membro e admins acessam)
//   docs/admin/index.md + todas.json                (só admins acessam)
// Cada página importa o próprio JSON, então os dados de um membro ficam só no
// chunk dele (assets/membros_<membro>_*) e o middleware consegue bloquear.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import matter from 'gray-matter'
import MarkdownIt from 'markdown-it'
import { TIPOS, USUARIO_RE } from '../lib/tipos.js'

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const pastaChangelog = path.join(raiz, 'changelog')
const pastaDocs = path.join(raiz, 'docs')
const md = new MarkdownIt({ html: false, linkify: true, breaks: true })

const membros = JSON.parse(fs.readFileSync(path.join(pastaChangelog, 'membros.json'), 'utf8'))
const erros = []
const todas = []

function dataTexto(v) {
  // gray-matter converte 2026-12-08 em Date; volta para AAAA-MM-DD.
  if (v instanceof Date) return v.toISOString().slice(0, 10)
  return String(v ?? '').trim()
}

fs.rmSync(path.join(pastaDocs, 'membros'), { recursive: true, force: true })
fs.rmSync(path.join(pastaDocs, 'admin'), { recursive: true, force: true })

for (const [usuario, info] of Object.entries(membros)) {
  if (!USUARIO_RE.test(usuario)) {
    erros.push(`membros.json: usuário "${usuario}" inválido (use só a-z, 0-9 e -)`)
    continue
  }
  const pasta = path.join(pastaChangelog, usuario)
  fs.mkdirSync(pasta, { recursive: true })
  const entradas = []

  for (const arquivo of fs.readdirSync(pasta).filter((f) => f.endsWith('.md')).sort()) {
    const { data: fm, content } = matter(fs.readFileSync(path.join(pasta, arquivo), 'utf8'))
    const ref = `changelog/${usuario}/${arquivo}`
    const data = dataTexto(fm.data)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) erros.push(`${ref}: "data" deve ser AAAA-MM-DD`)
    if (!TIPOS[fm.tipo]) erros.push(`${ref}: "tipo" deve ser um de: ${Object.keys(TIPOS).join(', ')}`)
    if (!fm.operacao) erros.push(`${ref}: "operacao" é obrigatório`)
    if (!fm.titulo) erros.push(`${ref}: "titulo" é obrigatório`)

    entradas.push({
      id: `${usuario}/${arquivo.replace(/\.md$/, '')}`,
      membro: usuario,
      nomeMembro: info.nome || usuario,
      data,
      tipo: fm.tipo,
      operacao: String(fm.operacao ?? ''),
      chatbot: fm.chatbot ? String(fm.chatbot) : '',
      titulo: String(fm.titulo ?? ''),
      html: md.render(content)
    })
  }

  entradas.sort((a, b) => b.data.localeCompare(a.data) || a.titulo.localeCompare(b.titulo))
  todas.push(...entradas)

  const saida = path.join(pastaDocs, 'membros', usuario)
  fs.mkdirSync(saida, { recursive: true })
  fs.writeFileSync(path.join(saida, 'entradas.json'), JSON.stringify(entradas))
  fs.writeFileSync(
    path.join(saida, 'index.md'),
    `---
title: Changelog — ${info.nome || usuario}
layout: page
---

<script setup>
import entradas from './entradas.json'
</script>

<Changelog :entradas="entradas" titulo="Changelog — ${(info.nome || usuario).replace(/"/g, '')}" />
`
  )
}

todas.sort((a, b) => b.data.localeCompare(a.data) || a.nomeMembro.localeCompare(b.nomeMembro))
fs.mkdirSync(path.join(pastaDocs, 'admin'), { recursive: true })
fs.writeFileSync(path.join(pastaDocs, 'admin', 'todas.json'), JSON.stringify(todas))
fs.writeFileSync(
  path.join(pastaDocs, 'admin', 'index.md'),
  `---
title: Changelog — Equipe toda
layout: page
---

<script setup>
import entradas from './todas.json'
</script>

<Changelog :entradas="entradas" titulo="Changelog — Equipe toda" mostrar-membro />
`
)

if (erros.length) {
  console.error('Entradas com problema:\n- ' + erros.join('\n- '))
  process.exit(1)
}
console.log(`Changelog gerado: ${Object.keys(membros).length} membro(s), ${todas.length} entrada(s).`)

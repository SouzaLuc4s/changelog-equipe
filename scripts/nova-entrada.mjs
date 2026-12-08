// npm run nova  → pergunta os dados e cria changelog/<membro>/<data>-<titulo>.md
import fs from 'node:fs'
import path from 'node:path'
import readline from 'node:readline/promises'
import { fileURLToPath } from 'node:url'
import { TIPOS, MODELOS } from '../lib/tipos.js'

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const membros = JSON.parse(fs.readFileSync(path.join(raiz, 'changelog', 'membros.json'), 'utf8'))
const rl = readline.createInterface({ input: process.stdin, output: process.stdout })

async function escolher(pergunta, opcoes) {
  opcoes.forEach(([, rotulo], i) => console.log(`  ${i + 1}) ${rotulo}`))
  for (;;) {
    const r = Number(await rl.question(`${pergunta} [1-${opcoes.length}]: `))
    if (r >= 1 && r <= opcoes.length) return opcoes[r - 1][0]
  }
}

async function obrigatorio(pergunta, padrao = '') {
  for (;;) {
    const r = (await rl.question(`${pergunta}${padrao ? ` [${padrao}]` : ''}: `)).trim() || padrao
    if (r) return r
  }
}

const hoje = new Date().toLocaleDateString('sv-SE') // AAAA-MM-DD no fuso local

const membro = await escolher('Membro', Object.entries(membros).map(([u, i]) => [u, `${i.nome} (${u})`]))
const tipo = await escolher('Tipo de alteração', Object.entries(TIPOS).map(([k, t]) => [k, t.rotulo]))
let data
do data = await obrigatorio('Data (AAAA-MM-DD)', hoje)
while (!/^\d{4}-\d{2}-\d{2}$/.test(data))
const operacao = await obrigatorio('Operação')
const chatbot = (await rl.question('Chatbot (opcional): ')).trim()
const titulo = await obrigatorio('Título curto')
rl.close()

const slug = titulo.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50)
const aspas = (s) => JSON.stringify(s)
const conteudo = `---
data: ${data}
tipo: ${tipo}
operacao: ${aspas(operacao)}
${chatbot ? `chatbot: ${aspas(chatbot)}\n` : ''}titulo: ${aspas(titulo)}
---

${MODELOS[tipo]}`

let arquivo = path.join(raiz, 'changelog', membro, `${data}-${slug}.md`)
for (let n = 2; fs.existsSync(arquivo); n++) arquivo = path.join(raiz, 'changelog', membro, `${data}-${slug}-${n}.md`)
fs.mkdirSync(path.dirname(arquivo), { recursive: true })
fs.writeFileSync(arquivo, conteudo)
console.log(`\nCriado: ${path.relative(raiz, arquivo)}\nPreencha os detalhes no arquivo e faça commit/push para publicar.`)

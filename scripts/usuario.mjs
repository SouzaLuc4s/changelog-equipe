// Gerencia logins. Os dados ficam em usuarios.local.json (fora do git) e o
// script imprime o valor da variável USUARIOS para colar na Vercel.
//
//   npm run usuario -- add <usuario> "<Nome>" [--admin]   (pede a senha)
//   npm run usuario -- senha <usuario>                    (troca a senha)
//   npm run usuario -- remover <usuario>
//   npm run usuario -- listar
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import readline from 'node:readline/promises'
import { fileURLToPath } from 'node:url'
import { hashSenha } from '../lib/auth.js'
import { USUARIO_RE } from '../lib/tipos.js'

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const arqUsuarios = path.join(raiz, 'usuarios.local.json')
const arqMembros = path.join(raiz, 'changelog', 'membros.json')
const arqEnv = path.join(raiz, '.env.local')

const ler = (f, padrao) => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : padrao)
const usuarios = ler(arqUsuarios, {})
const membros = ler(arqMembros, {})

async function pedirSenha() {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout })
  const s = await rl.question('Senha (mín. 8 caracteres): ')
  rl.close()
  if (s.length < 8) throw new Error('Senha curta demais.')
  return s
}

function salvar() {
  fs.writeFileSync(arqUsuarios, JSON.stringify(usuarios, null, 2))
  fs.writeFileSync(arqMembros, JSON.stringify(membros, null, 2) + '\n')
  // .env.local para testar com `vercel dev`; o AUTH_SECRET é criado uma vez só.
  const envAtual = fs.existsSync(arqEnv) ? fs.readFileSync(arqEnv, 'utf8') : ''
  const segredo = envAtual.match(/^AUTH_SECRET=(.+)$/m)?.[1] || crypto.randomBytes(32).toString('base64url')
  const valor = JSON.stringify(usuarios)
  fs.writeFileSync(arqEnv, `AUTH_SECRET=${segredo}\nUSUARIOS='${valor}'\n`)
  console.log('\nCole na Vercel (Settings → Environment Variables) como USUARIOS:\n')
  console.log(valor)
  console.log('\nE depois faça Redeploy para valer.')
}

const [cmd, usuario, nome] = process.argv.slice(2)
const admin = process.argv.includes('--admin')

try {
  if (cmd === 'add') {
    if (!USUARIO_RE.test(usuario || '')) throw new Error('Usuário deve ter só a-z, 0-9 e - (ex.: maria-silva).')
    if (!nome) throw new Error('Informe o nome: npm run usuario -- add maria "Maria Silva"')
    usuarios[usuario] = { nome, senha: await hashSenha(await pedirSenha()), admin }
    membros[usuario] = { nome }
    fs.mkdirSync(path.join(raiz, 'changelog', usuario), { recursive: true })
    salvar()
  } else if (cmd === 'senha') {
    if (!usuarios[usuario]) throw new Error(`Usuário ${usuario} não existe.`)
    usuarios[usuario].senha = await hashSenha(await pedirSenha())
    salvar()
  } else if (cmd === 'remover') {
    delete usuarios[usuario]
    salvar()
    console.log(`(A pasta changelog/${usuario} e o registro em membros.json foram mantidos — apague se quiser tirar o histórico.)`)
  } else if (cmd === 'listar') {
    for (const [u, i] of Object.entries(usuarios)) console.log(`${u}\t${i.nome}${i.admin ? '\t(admin)' : ''}`)
  } else {
    console.log('Uso: npm run usuario -- add <usuario> "<Nome>" [--admin] | senha <usuario> | remover <usuario> | listar')
  }
} catch (e) {
  console.error(e.message)
  process.exit(1)
}

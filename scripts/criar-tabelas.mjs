// Cria as tabelas no Supabase. Uso (na pasta do projeto, com as variáveis da Vercel no .env.local):
//   node scripts/criar-tabelas.mjs
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import postgres from 'postgres'

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const env = fs.existsSync(path.join(raiz, '.env.local')) ? fs.readFileSync(path.join(raiz, '.env.local'), 'utf8') : ''
const ler = (k) => process.env[k] || env.match(new RegExp(`^${k}=(.*)$`, 'm'))?.[1]?.replace(/^["'](.*)["']$/, '$1')

const url = ler('POSTGRES_URL_NON_POOLING') || ler('POSTGRES_URL')
if (!url) {
  console.error('POSTGRES_URL_NON_POOLING não encontrado. Rode `npx vercel env pull .env.local` antes.')
  process.exit(1)
}

const sql = postgres(url, { ssl: 'require', max: 1, onnotice: () => {} })
await sql.unsafe(fs.readFileSync(path.join(raiz, 'scripts', 'criar-tabelas.sql'), 'utf8'))
const tabelas = await sql`select table_name from information_schema.tables where table_schema = 'public' order by 1`
console.log('Tabelas:', tabelas.map((t) => t.table_name).join(', '))
await sql.end()

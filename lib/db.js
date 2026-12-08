// Banco Upstash Redis (criado pelo Marketplace da Vercel).
// Chaves:
//   cl:entrada:<id>          → JSON da entrada
//   cl:membro:<usuario>      → conjunto com os ids das entradas do membro
//   cl:membros               → conjunto com os usuários que já registraram algo
import { Redis } from '@upstash/redis'

let cliente
function redis() {
  if (!cliente) {
    const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL
    const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN
    if (!url || !token) throw new Error('Banco não configurado (KV_REST_API_URL / KV_REST_API_TOKEN).')
    cliente = new Redis({ url, token })
  }
  return cliente
}

const kEntrada = (id) => `cl:entrada:${id}`
const kMembro = (u) => `cl:membro:${u}`

export async function listarDoMembro(usuario) {
  const ids = await redis().smembers(kMembro(usuario))
  if (!ids.length) return []
  return (await redis().mget(...ids.map(kEntrada))).filter(Boolean)
}

export async function listarTodas() {
  const membros = await redis().smembers('cl:membros')
  const listas = await Promise.all(membros.map(listarDoMembro))
  return listas.flat()
}

export async function buscar(id) {
  return redis().get(kEntrada(id))
}

export async function salvar(entrada) {
  await redis()
    .multi()
    .set(kEntrada(entrada.id), entrada)
    .sadd(kMembro(entrada.membro), entrada.id)
    .sadd('cl:membros', entrada.membro)
    .exec()
}

export async function excluir(entrada) {
  await redis().multi().del(kEntrada(entrada.id)).srem(kMembro(entrada.membro), entrada.id).exec()
}

// Validação de uma alteração, usada pelo site (/api/entradas) e pelo Claude (/api/claude).
import { CATEGORIAS, campoValido } from './tipos.js'

export function validarEntrada(c) {
  const v = {
    data: String(c.data || '').trim(),
    tipo: String(c.tipo || '').trim(),
    campo: String(c.campo || '').trim(),
    operacao: String(c.operacao || '').trim(),
    ambiente: String(c.ambiente || '').trim(),
    chatbot: String(c.chatbot || '').trim(),
    titulo: String(c.titulo || '').trim(),
    detalhes: String(c.detalhes || '')
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v.data) || isNaN(Date.parse(v.data))) return [null, 'Data inválida.']
  if (!CATEGORIAS[v.tipo]) return [null, 'Escolha o tipo de bloco.']
  if (!campoValido(v.tipo, v.campo)) return [null, 'Escolha o que foi alterado.']
  if (!v.ambiente) return [null, 'Informe o ambiente.']
  if (!v.operacao) return [null, 'Informe a operação.']
  if (!v.titulo) return [null, 'Informe o título.']
  if (v.operacao.length > 100 || v.ambiente.length > 100 || v.chatbot.length > 100) return [null, 'Operação, ambiente e chatbot com no máximo 100 caracteres.']
  if (v.titulo.length > 200) return [null, 'Título com no máximo 200 caracteres.']
  if (v.detalhes.length > 20000) return [null, 'Detalhes com no máximo 20.000 caracteres.']
  return [v, null]
}

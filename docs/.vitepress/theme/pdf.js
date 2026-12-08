// Gera o PDF de uma alteração no próprio navegador, sem biblioteca: texto puro
// (dá para selecionar e para o Claude ler), fontes padrão do PDF e codificação
// WinAnsi, que cobre os acentos do português.

const LARG = 595.28 // A4 em pontos
const ALT = 841.89
const MARGEM = 52
const UTIL = LARG - 2 * MARGEM

// Caracteres fora do Latin-1 que o WinAnsi tem em 0x80–0x9F.
const WIN = { '€': 0x80, '‚': 0x82, '„': 0x84, '…': 0x85, '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '•': 0x95, '–': 0x96, '—': 0x97, '™': 0x99, '›': 0x9b, '‹': 0x8b }
const TROCA = { '→': '->', '←': '<-', '✓': 'v', '✔': 'v', '✗': 'x', '≥': '>=', '≤': '<=', ' ': ' ' }

function winAnsi(txt) {
  let s = ''
  for (const ch of String(txt).normalize('NFC').replace(/\t/g, '    ')) {
    const c = ch.codePointAt(0)
    if (WIN[ch]) s += String.fromCharCode(WIN[ch])
    else if (TROCA[ch]) s += TROCA[ch]
    else if ((c >= 0x20 && c < 0x7f) || (c >= 0xa0 && c <= 0xff)) s += ch
    else if (c > 0xffff || (c >= 0xfe00 && c <= 0xfe0f) || c === 0x200d) continue // emoji: some
    else s += '?'
  }
  return s
}

const escapar = (s) => s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)')

// Largura média por caractere (fração do corpo): Courier é exata; Helvetica, aproximada.
const FONTES = { mono: ['F1', 0.6], monoNegrito: ['F2', 0.6], titulo: ['F3', 0.56], texto: ['F4', 0.5] }

function quebrar(txt, fonte, corpo) {
  const max = Math.max(10, Math.floor(UTIL / (FONTES[fonte][1] * corpo)))
  const linhas = []
  for (const par of String(txt).split(/\r?\n/).map(winAnsi)) {
    if (par.length <= max) { linhas.push(par); continue }
    let resto = par
    const recuo = (par.match(/^\s*/)[0] || '').slice(0, 8)
    let primeira = true
    while (resto.length > (primeira ? max : max - recuo.length)) {
      const lim = primeira ? max : max - recuo.length
      let corte = resto.lastIndexOf(' ', lim)
      if (corte < lim * 0.4) corte = lim
      linhas.push((primeira ? '' : recuo) + resto.slice(0, corte).trimEnd())
      resto = resto.slice(corte).replace(/^ /, '')
      primeira = false
    }
    linhas.push((primeira ? '' : recuo) + resto)
  }
  return linhas
}

// blocos: [{ fonte, corpo, texto, antes }] → páginas com as linhas posicionadas
function paginar(blocos) {
  const paginas = [[]]
  let y = ALT - MARGEM
  for (const b of blocos) {
    const passo = b.corpo * 1.38
    y -= b.antes || 0
    for (const l of quebrar(b.texto, b.fonte, b.corpo)) {
      if (y - passo < MARGEM + 18) { paginas.push([]); y = ALT - MARGEM }
      y -= passo
      paginas.at(-1).push({ f: FONTES[b.fonte][0], corpo: b.corpo, y, txt: l, cor: b.cor })
    }
  }
  return paginas
}

function montar(paginas, rodape) {
  const objs = [] // conteúdo de cada objeto, em ordem; o número do objeto é índice + 1
  const add = (s) => objs.push(s) && objs.length
  const catalogo = add('') // preenchido no fim
  const arvore = add('')
  const fontes = ['Courier', 'Courier-Bold', 'Helvetica-Bold', 'Helvetica'].map((n) => add(`<< /Type /Font /Subtype /Type1 /BaseFont /${n} /Encoding /WinAnsiEncoding >>`))
  const recursos = `<< /Font << /F1 ${fontes[0]} 0 R /F2 ${fontes[1]} 0 R /F3 ${fontes[2]} 0 R /F4 ${fontes[3]} 0 R >> >>`
  const kids = []
  paginas.forEach((linhas, i) => {
    let c = 'BT\n'
    for (const l of linhas) {
      c += `${l.cor || '0.1 0.11 0.14'} rg /${l.f} ${l.corpo} Tf 1 0 0 1 ${MARGEM} ${l.y.toFixed(2)} Tm (${escapar(l.txt)}) Tj\n`
    }
    c += `0.45 0.47 0.52 rg /F4 8 Tf 1 0 0 1 ${MARGEM} ${MARGEM - 14} Tm (${escapar(winAnsi(`${rodape} · página ${i + 1} de ${paginas.length}`))}) Tj\nET`
    const conteudo = add(`<< /Length ${c.length} >>\nstream\n${c}\nendstream`)
    kids.push(add(`<< /Type /Page /Parent ${arvore} 0 R /MediaBox [0 0 ${LARG} ${ALT}] /Resources ${recursos} /Contents ${conteudo} 0 R >>`))
  })
  objs[arvore - 1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] /Count ${kids.length} >>`
  objs[catalogo - 1] = `<< /Type /Catalog /Pages ${arvore} 0 R >>`

  let pdf = '%PDF-1.4\n%\xe2\xe3\xcf\xd3\n'
  const pos = []
  objs.forEach((o, i) => { pos.push(pdf.length); pdf += `${i + 1} 0 obj\n${o}\nendobj\n` })
  const xref = pdf.length
  pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${pos.map((p) => `${String(p).padStart(10, '0')} 00000 n \n`).join('')}`
  pdf += `trailer\n<< /Size ${objs.length + 1} /Root ${catalogo} 0 R >>\nstartxref\n${xref}\n%%EOF\n`
  return Uint8Array.from(pdf, (ch) => ch.charCodeAt(0) & 0xff)
}

const nomeArquivo = (e) =>
  `alteracao-${e.data}-${(e.titulo || 'sem-titulo').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'sem-titulo'}.pdf`

// e: alteração da API; extra: { bloco, campo, quando } já em texto.
export function gerarPdfAlteracao(e, extra) {
  const url = URL.createObjectURL(new Blob([pdfAlteracao(e, extra)], { type: 'application/pdf' }))
  const a = document.createElement('a')
  a.href = url
  a.download = nomeArquivo(e)
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10000)
}

export function pdfAlteracao(e, extra) {
  const ROXO = '0.39 0.34 0.9'
  const CINZA = '0.42 0.44 0.5'
  const campo = (rotulo, valor) => ({ fonte: 'mono', corpo: 10, texto: `${rotulo.padEnd(16, ' ')}${valor || '—'}`, antes: 1 })
  const blocos = [
    { fonte: 'monoNegrito', corpo: 9, texto: 'CHANGELOG DEVSKY · ALTERAÇÃO DE CHATBOT (CHATX)', cor: ROXO },
    { fonte: 'titulo', corpo: 18, texto: e.titulo, antes: 10 },
    { fonte: 'texto', corpo: 9, texto: `${extra.bloco} › ${extra.campo}`, cor: CINZA, antes: 4 },
    { fonte: 'monoNegrito', corpo: 10, texto: '## Dados da alteração', antes: 18 },
    campo('Data', e.data),
    campo('Ambiente', e.ambiente),
    campo('Operação', e.operacao),
    campo('Chatbot', e.chatbot),
    campo('Bloco', extra.bloco),
    campo('O que mudou', extra.campo),
    campo('Registrada por', `${e.nomeMembro} (${e.membro}) em ${extra.quando(e.criadoEm)}${e.origem === 'claude' ? ', pelo Claude' : ''}`),
    ...(e.atualizadoEm !== e.criadoEm ? [campo('Editada em', `${extra.quando(e.atualizadoEm)}${e.editadoPor ? ` por ${e.editadoPor}` : ''}`)] : []),
    campo('ID', e.id),
    { fonte: 'monoNegrito', corpo: 10, texto: '## Detalhes (Markdown, como foi registrado)', antes: 18 },
    { fonte: 'mono', corpo: 9.5, texto: (e.detalhes || '').trim() || '(sem detalhes)', antes: 4 }
  ]
  return montar(paginar(blocos), `Changelog Devsky · ${e.titulo}`.slice(0, 90))
}

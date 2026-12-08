// Categorias de alteração aceitas no campo `tipo` de cada entrada.
// A chave é o que vai no frontmatter; o rótulo é o que aparece no site.
export const TIPOS = {
  prompt: { rotulo: 'Alteração de prompt', cor: '#7c3aed' },
  bloco: { rotulo: 'Blocos', cor: '#0284c7' },
  funcao: { rotulo: 'Criação de funções de chatbot', cor: '#059669' },
  condicional: { rotulo: 'Blocos condicionais', cor: '#d97706' }
}

// Modelo do corpo de cada tipo, usado pelo `npm run nova`.
export const MODELOS = {
  prompt: `## Onde
- Bloco / agente:

## Prompt anterior
\`\`\`text

\`\`\`

## Prompt novo
\`\`\`text

\`\`\`

## Motivo
`,
  bloco: `## Bloco(s)
- Nome:
- Ação: criado / alterado / removido

## O que mudou

## Motivo
`,
  funcao: `## Função
- Nome:
- Parâmetros:
- Retorno:

## O que faz

## Onde é usada
`,
  condicional: `## Bloco condicional
- Nome:

## Condições / saídas
| Condição | Vai para |
| --- | --- |
|  |  |

## Motivo
`
}

export const USUARIO_RE = /^[a-z0-9-]+$/

// Catálogo do que pode ser alterado num chatbot do ChatX.
// Cada CATEGORIA é um tipo de bloco (ou parte do fluxo) e vira um grupo no menu lateral.
// Cada CAMPO é o que foi alterado dentro dela e tem um modelo para o campo "Detalhes".
// A entrada grava `tipo` (chave da categoria) e `campo` (chave do campo).

const antesDepois = (oQue, extra = '') => `## Onde
- Chatbot / bloco:
${extra}
## ${oQue} anterior
\`\`\`text

\`\`\`

## ${oQue} novo
\`\`\`text

\`\`\`

## Motivo
`

const tabela = (coluna) => `## Onde
- Chatbot / bloco:

## Alteração
| ${coluna} | Antes | Depois |
| --- | --- | --- |
|  |  |  |

## Motivo
`

const acaoBloco = (oQue) => `## ${oQue}
- Nome:
- Ação: criado / alterado / removido

## O que mudou

## Motivo
`

export const CATEGORIAS = {
  agente: {
    rotulo: 'Agente de IA',
    cor: '#7c3aed',
    campos: {
      prompt: { rotulo: 'Prompt do agente', modelo: antesDepois('Prompt', '- Agente:\n') },
      funcoes: {
        rotulo: 'Funções do agente',
        modelo: `## Função
- Agente:
- Nome da função:
- Ação: criada / alterada / removida

## Descrição para a IA (quando chamar)

## Parâmetros
| Parâmetro | Tipo | Obrigatório | Descrição |
| --- | --- | --- | --- |
|  |  |  |  |

## Saída (para onde o fluxo vai)

## Motivo
`
      },
      parametros: { rotulo: 'Parâmetros (interações, tentativas, campo da resposta)', modelo: tabela('Parâmetro') },
      falha: { rotulo: 'Mensagem de falha', modelo: antesDepois('Mensagem') },
      contexto: {
        rotulo: 'Contexto enviado ao agente',
        modelo: `## Onde
- Bloco / ação "Adicionar contexto ao agente":

## Campo enviado

## Envia mensagem após adicionar o contexto?
- Sim / Não

## Motivo
`
      },
      arquivos: { rotulo: 'Arquivos / base de conhecimento', modelo: acaoBloco('Arquivo') },
      saidas: { rotulo: 'Follow-up e IA indisponível', modelo: tabela('Saída') },
      transcricao: { rotulo: 'Transcrição de áudio', modelo: tabela('Configuração') }
    }
  },

  conteudo: {
    rotulo: 'Conteúdo',
    cor: '#0284c7',
    campos: {
      texto: { rotulo: 'Texto da mensagem', modelo: antesDepois('Texto') },
      pergunta: { rotulo: 'Pergunta (campo, formato, tentativas)', modelo: tabela('Configuração da pergunta') },
      lista: {
        rotulo: 'Lista / botões',
        modelo: `## Onde
- Chatbot / bloco:
- Lista:

## Opções anteriores
-

## Opções novas
-

## Condições que leem essas opções foram ajustadas?
- Sim / Não

## Motivo
`
      },
      midia: { rotulo: 'Mídia (imagem, áudio, arquivo)', modelo: acaoBloco('Mídia') }
    }
  },

  acao: {
    rotulo: 'Ação',
    cor: '#ea580c',
    campos: {
      transferencia: { rotulo: 'Transferência / departamento', modelo: tabela('Transferência') },
      inserir: { rotulo: 'Inserir valor em campo', modelo: tabela('Campo') },
      limpar: { rotulo: 'Limpar campos', modelo: acaoBloco('Campos limpos') },
      etiqueta: { rotulo: 'Etiqueta (tag)', modelo: acaoBloco('Etiqueta') },
      enviar_midia: { rotulo: 'Enviar mídia ao contato', modelo: acaoBloco('Envio de mídia') },
      outras: { rotulo: 'Outras ações (finalização, ordem…)', modelo: acaoBloco('Ação') }
    }
  },

  condicao: {
    rotulo: 'Condição',
    cor: '#d97706',
    campos: {
      regra: {
        rotulo: 'Regra (campo, operador, valor)',
        modelo: `## Onde
- Chatbot / bloco condicional:

## Regras
| Grupo | Campo | Operador | Valor | Vai para |
| --- | --- | --- | --- | --- |
|  |  |  |  |  |

## Senão vai para

## Motivo
`
      },
      grupos: { rotulo: 'Grupos (TODAS / QUALQUER) e senão', modelo: tabela('Grupo') },
      horario: { rotulo: 'Horário / data de atendimento', modelo: tabela('Faixa') }
    }
  },

  integracao: {
    rotulo: 'Integração (API)',
    cor: '#059669',
    campos: {
      endpoint: { rotulo: 'Endpoint e método', modelo: tabela('Item') },
      cabecalhos: { rotulo: 'Cabeçalhos e autenticação (sem a credencial!)', modelo: tabela('Cabeçalho') },
      corpo: { rotulo: 'Corpo (body)', modelo: antesDepois('Body') },
      mapeamento: {
        rotulo: 'Mapeamento da resposta',
        modelo: `## Onde
- Chatbot / bloco de integração:

## Mapeamentos
| Caminho na resposta | Campo | Ação |
| --- | --- | --- |
|  |  | criado / alterado / removido |

## Motivo
`
      },
      erro: { rotulo: 'Campo de erro / tratamento', modelo: tabela('Tratamento') }
    }
  },

  codigo: {
    rotulo: 'Código (script)',
    cor: '#0891b2',
    campos: {
      script: {
        rotulo: 'Script',
        modelo: `## Onde
- Chatbot / bloco de código:

## O que o script faz agora

## Trecho alterado
\`\`\`js

\`\`\`

## Testado com (JSON da aba Teste)
\`\`\`json

\`\`\`

## Motivo
`
      },
      saidas: { rotulo: 'Saídas e campo de erro', modelo: tabela('Chave → campo') },
      vinculos: { rotulo: 'Integrações vinculadas / timeout', modelo: tabela('Vínculo') }
    }
  },

  fluxo: {
    rotulo: 'Fluxo e chatbot',
    cor: '#475569',
    campos: {
      blocos: { rotulo: 'Blocos criados / removidos', modelo: acaoBloco('Bloco') },
      ligacoes: {
        rotulo: 'Ligações entre blocos',
        modelo: `## Onde
- Chatbot:

## Ligações
| De (bloco / saída) | Antes ia para | Agora vai para |
| --- | --- | --- |
|  |  |  |

## Motivo
`
      },
      conexao: { rotulo: 'Conexão com outro chatbot', modelo: tabela('Conexão') },
      chatbot: { rotulo: 'Chatbot (nome, descrição, status)', modelo: tabela('Configuração') },
      canvas: { rotulo: 'Organização do canvas', modelo: acaoBloco('Organização') }
    }
  },

  campos: {
    rotulo: 'Campos / variáveis',
    cor: '#be185d',
    campos: {
      criar: { rotulo: 'Campo criado', modelo: acaoBloco('Campo') },
      editar: { rotulo: 'Nome / descrição do campo', modelo: tabela('Campo') }
    }
  }
}

export const USUARIO_RE = /^[a-z0-9-]+$/

export const campoValido = (tipo, campo) => !!CATEGORIAS[tipo]?.campos[campo]

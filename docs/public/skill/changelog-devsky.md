---
name: changelog-devsky
description: Registra no Changelog Devsky (changelog-equipe.vercel.app) as alterações feitas em chatbots do ChatX e consulta o histórico da equipe. Use SEMPRE que terminar de criar, alterar ou corrigir algo num chatbot do ChatX nesta conversa (prompt ou função de agente, texto, pergunta, lista, ação, transferência, condição, integração, código, ligações, campos), quando o usuário pedir para "registrar no changelog", "lançar a alteração" ou "anotar o que mudou", e antes de mexer num chatbot, para ver o que a equipe já mudou nele.
---

# Changelog Devsky

O changelog da equipe guarda cada alteração feita nos chatbots do ChatX. Esta skill monta o
registro a partir do que foi feito na conversa, mostra o rascunho e só envia depois do "ok" do
usuário. A alteração entra no nome do dono do token.

API: `https://changelog-equipe.vercel.app/api/claude`

## Regras

1. **O token é segredo.** Ele fica na variável de ambiente `CHANGELOG_DEVSKY_TOKEN`. Use sempre a
   variável no comando (`$CHANGELOG_DEVSKY_TOKEN` no Bash, `$env:CHANGELOG_DEVSKY_TOKEN` no
   PowerShell). Nunca mostre, imprima, copie ou grave o valor, e nunca peça para o usuário colar o
   token no chat.
2. **Nada é enviado sem o "ok" do usuário** para aquele rascunho. Se ele pedir mudanças, mostre o
   rascunho novo e peça o "ok" de novo.
3. **Nunca coloque credenciais nos Detalhes:** senhas, tokens, chaves de API e cabeçalhos de
   autenticação viram `(credencial omitida)`.
4. Registre só o que de fato foi feito e conferido. O que não foi testado fica escrito como não
   testado.
5. Esta API não exclui. Para excluir, o usuário usa o site.

## 1. Conferir o token

Bash (Git Bash, macOS, Linux):

```bash
[ -n "$CHANGELOG_DEVSKY_TOKEN" ] && echo "token ok" || echo "token ausente"
```

PowerShell:

```powershell
if ($env:CHANGELOG_DEVSKY_TOKEN) { 'token ok' } else { 'token ausente' }
```

Se faltar, diga ao usuário: abrir https://changelog-equipe.vercel.app/claude, gerar um token,
rodar o comando que a página mostra e reabrir o Claude. Pare aí.

## 2. Ler o catálogo

```bash
curl -sS -w "\nHTTP %{http_code}\n" -H "Authorization: Bearer $CHANGELOG_DEVSKY_TOKEN" "https://changelog-equipe.vercel.app/api/claude"
```

No PowerShell, troque `curl` por `curl.exe`, `$CHANGELOG_DEVSKY_TOKEN` por
`$env:CHANGELOG_DEVSKY_TOKEN` e `\n` por `` `n ``.

A resposta traz:

- `eu`: dono do token (nome de quem vai aparecer como autor);
- `hoje`: a data de hoje em Brasília (AAAA-MM-DD);
- `categorias`: cada **tipo** (bloco ou parte do fluxo) com os seus **campos** (o que foi alterado),
  e o `modelo` em Markdown dos Detalhes de cada campo;
- `ambientes`, `operacoes`, `chatbots`: os nomes já usados. Reaproveite o nome igual, com a mesma
  grafia, em vez de inventar uma variação.

## 3. Consultar o histórico (antes de mexer num chatbot)

```bash
curl -sS -G -H "Authorization: Bearer $CHANGELOG_DEVSKY_TOKEN" "https://changelog-equipe.vercel.app/api/claude" --data-urlencode "historico=1" --data-urlencode "operacao=Bela Car" --data-urlencode "chatbot=SDR vendas" --data-urlencode "limite=20"
```

Filtros opcionais: `operacao`, `ambiente`, `chatbot` (nome exato, sem diferenciar maiúsculas) e
`limite` (1 a 50). Resuma para o usuário o que já foi mudado e por quem, com os links `url`.

## 4. Montar o rascunho

Um registro por mudança: se a conversa mexeu em duas coisas diferentes (por exemplo, o prompt de um
agente e uma condição), proponha dois registros.

| Campo | O que vai |
| --- | --- |
| `data` | `hoje`, a não ser que a mudança tenha sido feita em outro dia |
| `tipo` | a chave da categoria no catálogo (ex.: `agente`, `condicao`, `integracao`) |
| `campo` | a chave do campo dentro da categoria (ex.: `prompt`, `regra`, `endpoint`) |
| `ambiente` | a instância do ChatX (ex.: `genesistelecom`). Obrigatório |
| `operacao` | a operação/cliente (ex.: `Bela Car`). Obrigatório |
| `chatbot` | o nome do chatbot. Opcional, mas preencha quando souber |
| `titulo` | uma linha que diz o que mudou e por quê (até 200 caracteres) |
| `detalhes` | o `modelo` do campo preenchido com o que aconteceu: onde, antes, depois e motivo |

Nos Detalhes, siga o modelo do campo e preencha com dados reais da conversa: nomes de blocos e
campos, o texto ou a regra antes e depois, o motivo e como foi testado. Apague as linhas do modelo
que não se aplicam em vez de deixá-las vazias.

Se ambiente ou operação não estiverem claros na conversa, pergunte. Não chute.

Mostre o rascunho assim e pergunte "Posso registrar no changelog?":

> **Bloco › campo:** Agente de IA › Prompt do agente
> **Ambiente · Operação · Chatbot:** genesistelecom · Bela Car · SDR vendas
> **Data:** 08/12/2026
> **Título:** …
> **Detalhes:** (o Markdown completo)

## 5. Enviar (só depois do "ok")

1. Grave o JSON num arquivo temporário com a ferramenta de escrita de arquivo (UTF-8), por exemplo
   `changelog-rascunho.json` na pasta temporária da sessão:

   ```json
   { "data": "2026-12-08", "tipo": "agente", "campo": "prompt", "ambiente": "genesistelecom", "operacao": "Bela Car", "chatbot": "SDR vendas", "titulo": "…", "detalhes": "…" }
   ```

2. Envie o arquivo (troque o caminho):

   ```bash
   curl -sS -w "\nHTTP %{http_code}\n" -X POST -H "Authorization: Bearer $CHANGELOG_DEVSKY_TOKEN" -H "Content-Type: application/json; charset=utf-8" --data-binary @"/caminho/changelog-rascunho.json" "https://changelog-equipe.vercel.app/api/claude"
   ```

3. `HTTP 201`: mostre ao usuário o link `url` da resposta. Apague o arquivo temporário.
4. Outro código: mostre a mensagem `erro` da resposta e corrija o rascunho. Não tente de novo em
   laço.

| Código | O que fazer |
| --- | --- |
| 400 | Campo faltando ou inválido: corrija conforme a mensagem |
| 401 | Token inválido ou revogado: peça para gerar outro em /claude |
| 403 | A alteração é de outra pessoa (na edição) |
| 429 | Muitos pedidos: espere e tente mais tarde |
| 500 | Erro no servidor: tente de novo uma vez, depois avise |

## Editar um registro

Só os registros do dono do token. Use `PUT` com o `id` do registro e **todos** os campos (o objeto
completo, não só o que mudou), com o mesmo cuidado de rascunho e "ok":

```bash
curl -sS -w "\nHTTP %{http_code}\n" -X PUT -H "Authorization: Bearer $CHANGELOG_DEVSKY_TOKEN" -H "Content-Type: application/json; charset=utf-8" --data-binary @"/caminho/changelog-rascunho.json" "https://changelog-equipe.vercel.app/api/claude?id=ID_DO_REGISTRO"
```

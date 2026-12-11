---
name: changelog-devsky
description: Registra no Changelog Devsky (changelog-equipe.vercel.app) as alterações feitas em chatbots do ChatX e consulta o histórico da equipe. Use SEMPRE que terminar de criar, alterar ou corrigir algo num chatbot do ChatX nesta conversa (prompt ou função de agente, texto, pergunta, lista, ação, transferência, condição, integração, código, ligações, campos), quando o usuário pedir para "registrar no changelog", "lançar a alteração" ou "anotar o que mudou", e antes de tratar um erro ou mexer num chatbot, para ver o que a equipe já mudou nele e avisar sobre conflitos.
---

# Changelog Devsky

O changelog da equipe guarda cada alteração feita nos chatbots do ChatX. Esta skill monta o
registro a partir do que foi feito na conversa, mostra o rascunho e só envia depois do "ok" do
usuário. A alteração entra no nome do dono do token.

API: `https://changelog-equipe.vercel.app/api/claude`

## Regras

1. **O token é segredo.** Ele fica na variável de ambiente `CHANGELOG_DEVSKY_TOKEN`. Pegue-o sempre
   com a **linha do token** (abaixo), dentro do próprio comando. Nunca mostre, imprima, copie ou
   grave o valor, e nunca peça para o usuário colar o token no chat.
2. **Nada é enviado sem o "ok" do usuário** para aquele rascunho. Se ele pedir mudanças, mostre o
   rascunho novo e peça o "ok" de novo.
3. **Registro completo ou nenhum.** Antes de montar o rascunho, confira se você tem os fatos do
   campo (veja "O que cada registro precisa"). Faltando algum, **pergunte primeiro**, listando o que
   falta. Nunca invente valores nem preencha com "não informado" por conta própria.
4. **Nunca coloque credenciais nos Detalhes:** senhas, tokens, chaves de API e cabeçalhos de
   autenticação viram `(credencial omitida)`.
5. Registre só o que de fato foi feito e conferido. O que não foi testado fica escrito como não
   testado.
6. Esta API não exclui. Excluir é só pelo site e só o administrador (usuário `lucas`) pode: a
   alteração vai para a Lixeira, de onde ele pode restaurá-la por 30 dias. Se o usuário pedir para
   excluir, diga isso e sugira pedir ao administrador. O que está na lixeira não aparece no catálogo nem no
   histórico, e não pode ser editado.

## A linha do token

Cada comando roda num shell novo, então **todo comando começa com a linha do token**. Ela usa a
variável da sessão e, no Windows, se a sessão foi aberta antes da instalação (o Claude não foi
reaberto), lê a mesma variável direto do usuário do Windows. O valor nunca aparece na tela.

Bash (Git Bash, macOS, Linux):

```bash
T="${CHANGELOG_DEVSKY_TOKEN:-$(powershell.exe -NoProfile -Command "[Environment]::GetEnvironmentVariable('CHANGELOG_DEVSKY_TOKEN','User')" 2>/dev/null | tr -d '\r')}"
```

PowerShell:

```powershell
$T = $env:CHANGELOG_DEVSKY_TOKEN; if (-not $T) { $T = [Environment]::GetEnvironmentVariable('CHANGELOG_DEVSKY_TOKEN', 'User') }
```

Nos comandos abaixo, o cabeçalho é `-H "Authorization: Bearer $T"`. No PowerShell, troque também
`curl` por `curl.exe` e `\n` por `` `n ``.

## 1. Conferir o token

```bash
T="${CHANGELOG_DEVSKY_TOKEN:-$(powershell.exe -NoProfile -Command "[Environment]::GetEnvironmentVariable('CHANGELOG_DEVSKY_TOKEN','User')" 2>/dev/null | tr -d '\r')}"; [ -n "$T" ] && echo "token ok" || echo "token ausente"
```

```powershell
$T = $env:CHANGELOG_DEVSKY_TOKEN; if (-not $T) { $T = [Environment]::GetEnvironmentVariable('CHANGELOG_DEVSKY_TOKEN', 'User') }; if ($T) { 'token ok' } else { 'token ausente' }
```

Se faltar, diga ao usuário: abrir https://changelog-equipe.vercel.app/claude, gerar um token e
rodar o comando que a página mostra. Pare aí.

## 2. Ler o catálogo

```bash
T="${CHANGELOG_DEVSKY_TOKEN:-$(powershell.exe -NoProfile -Command "[Environment]::GetEnvironmentVariable('CHANGELOG_DEVSKY_TOKEN','User')" 2>/dev/null | tr -d '\r')}"; curl -sS -w "\nHTTP %{http_code}\n" -H "Authorization: Bearer $T" "https://changelog-equipe.vercel.app/api/claude"
```

A resposta traz:

- `eu`: dono do token (nome de quem vai aparecer como autor);
- `hoje`: a data de hoje em Brasília (AAAA-MM-DD);
- `categorias`: cada **tipo** (bloco ou parte do fluxo) com os seus **campos** (o que foi alterado),
  e o `modelo` em Markdown dos Detalhes de cada campo;
- `ambientes`, `operacoes`, `chatbots`: os nomes já usados. Reaproveite o nome igual, com a mesma
  grafia, em vez de inventar uma variação. Se você mandar "bela car" e já existir "Bela Car", a API
  grava "Bela Car" (ela ignora maiúsculas, acentos e espaços); mostre ao usuário a grafia do catálogo.

## 3. Consultar o histórico (antes de tratar um erro ou mexer num chatbot)

Consulte em duas etapas, para gastar poucos tokens: primeiro o resumo, depois só o que importa.

**3a. Resumo:** uma linha por alteração (id, data, quem, bloco, campo, título), sem os Detalhes.

```bash
T="${CHANGELOG_DEVSKY_TOKEN:-$(powershell.exe -NoProfile -Command "[Environment]::GetEnvironmentVariable('CHANGELOG_DEVSKY_TOKEN','User')" 2>/dev/null | tr -d '\r')}"; curl -sS -G -H "Authorization: Bearer $T" "https://changelog-equipe.vercel.app/api/claude" --data-urlencode "historico=1" --data-urlencode "resumo=1" --data-urlencode "operacao=Bela Car" --data-urlencode "chatbot=SDR vendas" --data-urlencode "limite=20"
```

Filtros: `operacao`, `ambiente`, `chatbot` (nome completo, sem diferenciar maiúsculas, acentos e
espaços) e `limite` (1 a 50). Filtre sempre pelo chatbot quando souber. O que veio no filtro não
se repete nas linhas.

**3b. Abrir as relevantes:** escolha pelo resumo as que tocam o mesmo bloco ou campo, ou cujo título
lembra o erro ou a mudança da conversa, e peça só essas, até 10 de uma vez:

```bash
T="${CHANGELOG_DEVSKY_TOKEN:-$(powershell.exe -NoProfile -Command "[Environment]::GetEnvironmentVariable('CHANGELOG_DEVSKY_TOKEN','User')" 2>/dev/null | tr -d '\r')}"; curl -sS -G -H "Authorization: Bearer $T" "https://changelog-equipe.vercel.app/api/claude" --data-urlencode "ids=ID1,ID2"
```

Se nenhuma linha do resumo for relevante, não abra nada. Na dúvida sobre uma linha, abra: comparar
errado custa mais do que uma alteração a mais.

Com as completas em mãos:

- Resuma para o usuário o que já foi mudado e por quem, com os links `url`. O link de uma linha do
  resumo é `https://changelog-equipe.vercel.app/alteracao?id=ID`.
- Compare com o pedido e **avise antes de agir** se a mudança desfaz uma anterior (conflito), se
  o chatbot já está com o valor pedido (repetição) ou se o mesmo campo mudou há pouco (relacionada).
  O usuário decide se segue. No rascunho do registro, cite a alteração anterior.
- Num erro, procure primeiro uma alteração anterior com a mesma causa ou uma mudança recente no
  mesmo ponto, antes de exportar ou investigar o chatbot inteiro.

## 4. Conferir se o registro está completo

Antes de qualquer rascunho, junte da conversa os fatos abaixo. **Se faltar algum, pare e pergunte**
numa única mensagem, listando só o que falta, com um exemplo do que você espera. Exemplo:

> Para registrar, falta:
> - qual parâmetro do agente você mudou (ex.: tempo de espera, número de interações);
> - o valor de antes e o de depois.

O que cada registro precisa:

| Sempre | |
| --- | --- |
| Ambiente e operação | Obrigatórios na API |
| Chatbot | Pergunte se a conversa não disser; o usuário pode responder que não se aplica |
| O que mudou, **antes e depois** | O texto, a regra, o valor ou a configuração de antes e a de depois |
| Motivo | O problema relatado ou o objetivo da mudança |
| Teste | Como foi conferido, ou que não foi testado |

| Campo do catálogo | O "antes e depois" é |
| --- | --- |
| Prompt, texto, mensagem de falha, body | O trecho do texto antes e o trecho depois (só a parte que mudou, se for longo) |
| Parâmetros, configurações, transferência, cabeçalhos, endpoint | O nome de cada item, o valor antigo e o novo |
| Regra ou grupo de condição | Campo, operador, valor e destino, antes e depois |
| Lista ou botões | As opções antes e depois |
| Função de agente, mapeamento, saídas | O nome de cada item e se foi criado, alterado ou removido, com o que mudou |
| Script | O trecho alterado e o que o script passou a fazer |
| Blocos, ligações, campos | Os nomes dos blocos ou campos, e de onde para onde mudou a ligação |

Só use "não informado" num item se o **usuário** disser que não sabe ou não lembra. Nesse caso,
escreva "não informado pelo usuário" e avise no rascunho que o registro ficou incompleto.

## 5. Montar o rascunho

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

Nos Detalhes, siga o modelo do campo e preencha com os fatos do passo 4: nomes de blocos e campos,
antes e depois, motivo e como foi testado. Apague as linhas do modelo que não se aplicam em vez de
deixá-las vazias.

Mostre o rascunho assim e pergunte "Posso registrar no changelog?":

> **Bloco › campo:** Agente de IA › Prompt do agente
> **Ambiente · Operação · Chatbot:** genesistelecom · Bela Car · SDR vendas
> **Data:** 08/12/2026
> **Título:** …
> **Detalhes:** (o Markdown completo)

## 6. Enviar (só depois do "ok")

1. Grave o JSON num arquivo temporário com a ferramenta de escrita de arquivo (UTF-8), por exemplo
   `changelog-rascunho.json` na pasta temporária da sessão:

   ```json
   { "data": "2026-12-08", "tipo": "agente", "campo": "prompt", "ambiente": "genesistelecom", "operacao": "Bela Car", "chatbot": "SDR vendas", "titulo": "…", "detalhes": "…" }
   ```

2. Envie o arquivo (troque o caminho):

   ```bash
   T="${CHANGELOG_DEVSKY_TOKEN:-$(powershell.exe -NoProfile -Command "[Environment]::GetEnvironmentVariable('CHANGELOG_DEVSKY_TOKEN','User')" 2>/dev/null | tr -d '\r')}"; curl -sS -w "\nHTTP %{http_code}\n" -X POST -H "Authorization: Bearer $T" -H "Content-Type: application/json; charset=utf-8" --data-binary @"/caminho/changelog-rascunho.json" "https://changelog-equipe.vercel.app/api/claude"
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
T="${CHANGELOG_DEVSKY_TOKEN:-$(powershell.exe -NoProfile -Command "[Environment]::GetEnvironmentVariable('CHANGELOG_DEVSKY_TOKEN','User')" 2>/dev/null | tr -d '\r')}"; curl -sS -w "\nHTTP %{http_code}\n" -X PUT -H "Authorization: Bearer $T" -H "Content-Type: application/json; charset=utf-8" --data-binary @"/caminho/changelog-rascunho.json" "https://changelog-equipe.vercel.app/api/claude?id=ID_DO_REGISTRO"
```

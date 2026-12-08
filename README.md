# Changelog da Equipe

Site em VitePress, publicado na Vercel, com login por usuário e senha.
Cada membro só vê o próprio changelog (`/membros/<usuario>/`). Admins veem todos em `/admin/`.

Cada alteração tem **data**, **operação**, **tipo** e (opcional) **chatbot**. Tipos:

| `tipo` | Aba no site |
| --- | --- |
| `prompt` | Alteração de prompt |
| `bloco` | Blocos |
| `funcao` | Criação de funções de chatbot |
| `condicional` | Blocos condicionais |

## Registrar uma alteração

```powershell
npm run nova
```

O script pergunta membro, tipo, data, operação, chatbot e título, e cria
`changelog/<usuario>/<data>-<titulo>.md` com um modelo para o tipo escolhido.
Preencha o arquivo e faça commit/push — a Vercel publica sozinha.

Formato do arquivo (pode criar à mão também):

```md
---
data: 2026-12-08
tipo: prompt
operacao: "Bela Car"
chatbot: "Atendimento Vendas"
titulo: "Agente de vendas passa a pedir o modelo antes do orçamento"
---

## Prompt anterior
...
```

Se faltar campo ou o tipo/data estiver errado, o build falha e diz qual arquivo corrigir.

## Usuários e senhas

```powershell
npm run usuario -- add maria "Maria Silva"
npm run usuario -- add lucas "Lucas" --admin
npm run usuario -- senha maria
npm run usuario -- remover maria
npm run usuario -- listar
```

- As senhas ficam só como hash (PBKDF2) em `usuarios.local.json`, que **não vai para o git**.
- O comando imprime o valor da variável `USUARIOS`: cole na Vercel e faça Redeploy.
- `add` também cria `changelog/<usuario>/` e registra o membro em `changelog/membros.json` (esse vai para o git).
- Remover da variável `USUARIOS` corta o acesso na hora, mesmo com sessão aberta.

## Publicar na Vercel

1. Suba a pasta para um repositório **privado** no GitHub e importe na Vercel (o `vercel.json` já define build e saída).
2. Em *Settings → Environment Variables* crie:
   - `AUTH_SECRET` — texto aleatório com 32+ caracteres (o `npm run usuario` gera um em `.env.local`).
   - `USUARIOS` — o JSON impresso pelo `npm run usuario`.
3. Deploy.

## Como a proteção funciona

- `middleware.js` (Vercel Routing Middleware) roda antes de qualquer arquivo: sem sessão → `/login`; membro tentando abrir outro membro ou `/admin` → 403.
- `scripts/gerar.mjs` gera uma página por membro que importa só o próprio JSON, então os dados de cada um ficam em `assets/membros_<usuario>_*.js`, que o middleware também bloqueia.
- A busca local do VitePress está desligada de propósito: o índice juntaria todos os membros num arquivo só.
- Sessão em cookie HttpOnly assinado (HMAC), válido por 12 h.

## Rodar localmente

```powershell
npm install
npm run dev
```

O `vitepress dev` **não** aplica o login (o middleware só roda na Vercel). Para testar com login: `npx vercel dev`.
Depois de criar/editar entradas com o `dev` rodando, rode `npm run gerar` para atualizar.

# Changelog da Equipe

Site em VitePress, publicado na Vercel, com login por usuário e senha.
Cada pessoa cadastra as próprias alterações pelo site, no botão **+ Nova alteração**.
Membros veem e editam só as próprias alterações; admins veem, editam e excluem todas.

Cada alteração tem **data**, **operação**, **tipo**, **título**, **chatbot** (opcional) e **detalhes** (aceita Markdown).
Tipos, cada um com uma aba no site:

| Tipo | Modelo dos detalhes |
| --- | --- |
| Alteração de prompt | onde, prompt anterior, prompt novo, motivo |
| Blocos | bloco(s), ação, o que mudou, motivo |
| Criação de funções de chatbot | nome, parâmetros, retorno, onde é usada |
| Blocos condicionais | condições/saídas em tabela, motivo |

Os modelos ficam em `lib/tipos.js`.

## Usuários e senhas

No PowerShell deste PC o `npm run` é bloqueado, então chame o `node` direto:

```powershell
node scripts\usuario.mjs add maria "Maria Silva"
node scripts\usuario.mjs add joao "Joao" --admin
node scripts\usuario.mjs senha maria
node scripts\usuario.mjs remover maria
node scripts\usuario.mjs listar
```

- As senhas ficam só como hash (PBKDF2) em `usuarios.local.json`, que **não vai para o git**.
- O comando imprime o valor de `USUARIOS`. Cole na Vercel em *Settings → Environment Variables* e faça **Redeploy**.
  Não envie o valor com pipe do PowerShell (`valor | vercel env add`): o PowerShell coloca um caractere invisível no início.
- Remover alguém de `USUARIOS` corta o acesso na hora. As alterações dessa pessoa continuam no banco.

## Onde ficam os dados

Num banco **Upstash Redis** ligado ao projeto pela Vercel (Storage). A Vercel cria as variáveis
`KV_REST_API_URL` e `KV_REST_API_TOKEN`. As chaves usam o prefixo `cl:`.

## Variáveis na Vercel

| Variável | O que é |
| --- | --- |
| `AUTH_SECRET` | Texto aleatório de 32+ caracteres que assina a sessão |
| `USUARIOS` | JSON com usuários, nomes, hash das senhas e quem é admin |
| `KV_REST_API_URL` / `KV_REST_API_TOKEN` | Criadas pela Vercel ao ligar o banco |

## Como a proteção funciona

- `middleware.js` roda antes de tudo: sem sessão, as páginas vão para `/login` e a API responde 401.
- Os dados não ficam em arquivos do site: vêm só de `api/entradas.js`, que filtra pelo usuário da sessão.
- A sessão fica num cookie HttpOnly assinado, válido por 12 h.

## Publicar

Cada push na `main` publica sozinho. Os commits precisam usar o e-mail noreply do GitHub
(já configurado neste repositório), senão a Vercel bloqueia o deploy.

## Rodar localmente

```powershell
npm install
npx vercel dev
```

O `vitepress dev` sozinho mostra só a página, sem login e sem dados, porque o login e os dados dependem da Vercel.

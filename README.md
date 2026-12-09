# Changelog Devsky

Site em VitePress, publicado na Vercel, com cadastro e login pelo próprio site.
Usuários e alterações ficam no **Supabase** (ligado ao projeto pelo Marketplace da Vercel).
Todos os usuários veem e registram alterações; cada um só edita e exclui as que registrou.

O Claude também registra alterações: cada um gera um token pessoal na página `/claude` e instala a skill `changelog-devsky` com o comando que a página mostra. O Claude usa `/api/claude` com esse token, mostra o rascunho e só envia depois do ok; registra e edita só as alterações do dono do token e não exclui nada.

## Como a equipe usa

1. Abrir o site → **Criar conta** → nome, usuário, senha e o **código de convite**.
2. Entrar e usar **+ Nova alteração**: tipo, data, operação, chatbot (opcional), título e detalhes (Markdown).

Tipos, cada um com sua aba e um modelo pronto nos detalhes (em `lib/tipos.js`):
alteração de prompt, blocos, criação de funções de chatbot e blocos condicionais.

## Código de convite

Fica na variável `CODIGO_CONVITE` da Vercel. Sem ele, ninguém consegue se cadastrar.
Para trocar: *Settings → Environment Variables* na Vercel (ou `npx vercel env add CODIGO_CONVITE production --force`) e depois Redeploy.

## Banco (Supabase)

Tabelas criadas por `scripts/criar-tabelas.sql` (rodar com `node scripts/criar-tabelas.mjs`):

| Tabela | Conteúdo |
| --- | --- |
| `usuarios` | usuário, nome, `senha_hash` (PBKDF2-SHA256, 210 mil iterações, sal aleatório) |
| `entradas` | as alterações; `membro` é quem registrou, `editado_por` quem editou por último |
| `limites` | conta tentativas de login e cadastro (por IP, por usuário e por usuário + IP) |

O RLS está ligado e sem políticas: a chave pública não lê nada. Só as funções em `api/`, com a
chave service_role, acessam o banco. O navegador nunca fala direto com o Supabase.

Para apagar um usuário ou trocar a senha de alguém, use o Table Editor do Supabase
(o hash de senha não pode ser editado à mão; apague o usuário e peça para ele se cadastrar de novo).

## Variáveis na Vercel

| Variável | O que é |
| --- | --- |
| `AUTH_SECRET` | Texto aleatório de 32+ caracteres que assina a sessão (cookie HttpOnly, 12 h) |
| `CODIGO_CONVITE` | Código exigido no cadastro |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `POSTGRES_*`… | Criadas pela integração do Supabase |

Só o administrador exclui (coluna `admin` da tabela `usuarios` no Supabase, hoje o usuário `lucas`), e pode
excluir a alteração de qualquer pessoa. Excluir manda para a **Lixeira** (link no menu lateral,
só para ele): a alteração some da lista, dos filtros e do Claude, e pode ser restaurada ou
apagada de vez por 30 dias. Depois disso ela é apagada sozinha. Os demais registram e editam só
as próprias alterações.

## Testes

```powershell
npm test
```

Os testes de `tests/api.test.mjs` chamam as rotas da API direto, sem rede e sem banco: o pacote do
Supabase é trocado por `tests/supabase-falso.mjs`, que imita as funções de
`scripts/criar-tabelas.sql`. Ao mudar uma função do banco, mude também a imitação. O GitHub
Actions (`.github/workflows/testes.yml`) roda os testes e o build a cada push e pull request.

## Publicar

Cada push na `main` publica sozinho. Os commits precisam usar o e-mail noreply do GitHub
(já configurado neste repositório), senão a Vercel bloqueia o deploy.

## Rodar localmente

```powershell
npm install
npx vercel dev
```

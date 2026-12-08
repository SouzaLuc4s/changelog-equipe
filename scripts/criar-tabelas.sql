-- Estrutura do banco no Supabase. Rodada por scripts/criar-tabelas.mjs (pode rodar de novo sem problema).
-- RLS ligado e sem políticas: a chave pública (anon) não lê nada; só o servidor,
-- com a chave service_role, acessa as tabelas.

create table if not exists public.usuarios (
  usuario     text primary key check (usuario ~ '^[a-z0-9-]{2,40}$'),
  nome        text not null check (length(nome) between 1 and 80),
  senha_hash  text not null,
  criado_em   timestamptz not null default now()
);

create table if not exists public.entradas (
  id             uuid primary key default gen_random_uuid(),
  membro         text not null references public.usuarios(usuario) on update cascade,
  data           date not null,
  tipo           text not null check (tipo in ('prompt', 'bloco', 'funcao', 'condicional')),
  operacao       text not null,
  chatbot        text not null default '',
  titulo         text not null,
  detalhes       text not null default '',
  criado_em      timestamptz not null default now(),
  atualizado_em  timestamptz not null default now(),
  editado_por    text
);
create index if not exists entradas_data_idx on public.entradas (data desc, criado_em desc);

-- Freio para tentativa de senha: bloqueia o usuário por 15 min após 10 erros.
create table if not exists public.tentativas_login (
  usuario       text primary key,
  falhas        int not null default 0,
  bloqueado_ate timestamptz
);

alter table public.usuarios enable row level security;
alter table public.entradas enable row level security;
alter table public.tentativas_login enable row level security;

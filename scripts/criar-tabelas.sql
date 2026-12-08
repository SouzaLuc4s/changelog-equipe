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
  tipo           text not null,   -- categoria (lib/tipos.js), validada na API
  campo          text not null default '',
  operacao       text not null,
  chatbot        text not null default '',
  titulo         text not null,
  detalhes       text not null default '',
  criado_em      timestamptz not null default now(),
  atualizado_em  timestamptz not null default now(),
  editado_por    text
);
create index if not exists entradas_data_idx on public.entradas (data desc, criado_em desc);

-- Migração dez/2026: categorias do ChatX (tipo = bloco, campo = o que foi alterado).
alter table public.entradas add column if not exists campo text not null default '';
alter table public.entradas drop constraint if exists entradas_tipo_check;
update public.entradas set tipo = 'agente',   campo = 'prompt'  where tipo = 'prompt';
update public.entradas set tipo = 'agente',   campo = 'funcoes' where tipo = 'funcao';
update public.entradas set tipo = 'fluxo',    campo = 'blocos'  where tipo = 'bloco';
update public.entradas set tipo = 'condicao', campo = 'regra'   where tipo = 'condicional';

-- Freio para tentativa de senha: bloqueia o usuário por 15 min após 10 erros.
create table if not exists public.tentativas_login (
  usuario       text primary key,
  falhas        int not null default 0,
  bloqueado_ate timestamptz
);

alter table public.usuarios enable row level security;
alter table public.entradas enable row level security;
alter table public.tentativas_login enable row level security;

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
  ambiente       text not null default '',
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

-- ---------------------------------------------------------------------------
-- Segurança (dez/2026)
-- ---------------------------------------------------------------------------

-- Limite de tentativas por chave (usuário, usuário+IP, IP), em janela fixa.
-- A contagem é feita numa única instrução, então pedidos simultâneos não passam juntos.
create table if not exists public.limites (
  chave      text primary key check (length(chave) <= 200),
  inicio     timestamptz not null default now(),
  tentativas int not null default 0
);
alter table public.limites enable row level security;

-- Conta uma tentativa e devolve true se ainda está dentro do limite.
create or replace function public.consumir_tentativa(p_chave text, p_max int, p_janela_seg int)
returns boolean
language plpgsql
set search_path = public
as $$
declare
  v_ok boolean;
begin
  insert into public.limites as l (chave, inicio, tentativas)
  values (p_chave, now(), 1)
  on conflict (chave) do update set
    inicio     = case when l.inicio < now() - make_interval(secs => p_janela_seg) then now() else l.inicio end,
    tentativas = case when l.inicio < now() - make_interval(secs => p_janela_seg) then 1 else l.tentativas + 1 end
  returning tentativas <= p_max into v_ok;
  -- faxina ocasional das janelas vencidas
  if random() < 0.02 then
    delete from public.limites where inicio < now() - interval '1 day';
  end if;
  return v_ok;
end;
$$;

-- Só o servidor (service_role) pode chamar; a chave pública não.
revoke all on function public.consumir_tentativa(text, int, int) from public, anon, authenticated;
grant execute on function public.consumir_tentativa(text, int, int) to service_role;

-- Versão da sessão: sair aumenta o número e invalida todos os cookies daquele usuário.
alter table public.usuarios add column if not exists sessao int not null default 0;

create or replace function public.encerrar_sessoes(p_usuario text)
returns void
language sql
set search_path = public
as $$
  update public.usuarios set sessao = sessao + 1 where usuario = p_usuario;
$$;
revoke all on function public.encerrar_sessoes(text) from public, anon, authenticated;
grant execute on function public.encerrar_sessoes(text) to service_role;

-- A tabela antiga de tentativas não é mais usada.
drop table if exists public.tentativas_login;

-- Ambiente da alteração (antes da operação no registro). Obrigatório para novas alterações (conferido na API); as antigas ficam vazias.
alter table public.entradas add column if not exists ambiente text not null default '';

-- Tokens do Claude (dez/2026): cada usuário gera tokens pessoais na página /claude.
-- Guarda só o SHA-256 do token; "final" são os últimos 4 caracteres, para reconhecer.
-- Apagar o usuário apaga os tokens dele.
create table if not exists public.tokens_claude (
  id         uuid primary key default gen_random_uuid(),
  usuario    text not null references public.usuarios(usuario) on update cascade on delete cascade,
  nome       text not null check (length(nome) between 1 and 60),
  hash       text not null unique check (hash ~ '^[0-9a-f]{64}$'),
  final      text not null,
  criado_em  timestamptz not null default now(),
  usado_em   timestamptz
);
create index if not exists tokens_claude_usuario_idx on public.tokens_claude (usuario);
alter table public.tokens_claude enable row level security;

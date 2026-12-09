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

-- ---------------------------------------------------------------------------
-- Origem e paginação (dez/2026)
-- ---------------------------------------------------------------------------

-- De onde veio o registro: o formulário do site ou o Claude (/api/claude).
alter table public.entradas add column if not exists origem text not null default 'site';
alter table public.entradas drop constraint if exists entradas_origem_check;
alter table public.entradas add constraint entradas_origem_check check (origem in ('site', 'claude'));

-- Índices para a lista filtrada e paginada.
create index if not exists entradas_operacao_idx on public.entradas (operacao);
create index if not exists entradas_membro_idx on public.entradas (membro);

-- Lixeira (dez/2026): excluir marca a hora; a alteração some da lista, do menu, dos filtros e
-- do Claude, e o autor pode restaurar por 30 dias (depois disso ela é apagada de vez).
alter table public.entradas add column if not exists excluido_em timestamptz;
create index if not exists entradas_lixeira_idx on public.entradas (membro, excluido_em) where excluido_em is not null;

-- Versões antigas (antes dos filtros de ambiente e chatbot), trocadas pelas de baixo.
drop function if exists public.listar_entradas(text, text, date, date, text, text, text, int, int);
drop function if exists public.contar_entradas(text, text, date, date, text);
drop function if exists public.entrada_passa(public.entradas, text, text, date, date, text);

-- Chave de comparação de nomes: sem diferença de maiúsculas, acentos e espaços repetidos.
-- "Bela Car", "bela  car" e "BELA CAR" têm a mesma chave.
create or replace function public.chave_nome(p text)
returns text
language sql immutable
set search_path = public
as $$
  select regexp_replace(btrim(translate(lower(coalesce(p, '')), 'áàâãäéèêëíìîïóòôõöúùûüç', 'aaaaaeeeeiiiiooooouuuuc')), '\s+', ' ', 'g');
$$;

-- Filtros da lista, iguais nas três funções abaixo; o que está na lixeira nunca passa. Operação, ambiente e chatbot comparam
-- pela chave do nome. A busca procura o texto (sem diferenciar maiúsculas) em título,
-- chatbot, operação, ambiente e detalhes.
create or replace function public.entrada_passa(e public.entradas, p_operacao text, p_membro text, p_de date, p_ate date, p_busca text, p_ambiente text, p_chatbot text)
returns boolean
language sql immutable
set search_path = public
as $$
  select e.excluido_em is null
     and (p_operacao is null or public.chave_nome(e.operacao) = public.chave_nome(p_operacao))
     and (p_ambiente is null or public.chave_nome(e.ambiente) = public.chave_nome(p_ambiente))
     and (p_chatbot is null or public.chave_nome(e.chatbot) = public.chave_nome(p_chatbot))
     and (p_membro is null or e.membro = p_membro)
     and (p_de is null or e.data >= p_de)
     and (p_ate is null or e.data <= p_ate)
     and (p_busca is null or strpos(lower(e.titulo || ' ' || e.chatbot || ' ' || e.operacao || ' ' || e.ambiente || ' ' || e.detalhes), lower(p_busca)) > 0);
$$;

-- Uma página da lista, mais recentes primeiro, com o nome de quem registrou.
create or replace function public.listar_entradas(
  p_operacao text default null, p_membro text default null, p_de date default null, p_ate date default null,
  p_busca text default null, p_tipo text default null, p_campo text default null,
  p_limite int default 30, p_offset int default 0, p_ambiente text default null, p_chatbot text default null)
returns jsonb
language sql stable
set search_path = public
as $$
  select coalesce(jsonb_agg(to_jsonb(x) order by x.data desc, x.criado_em desc, x.id desc), '[]'::jsonb)
  from (
    select e.*, u.nome as nome_membro
    from public.entradas e left join public.usuarios u on u.usuario = e.membro
    where public.entrada_passa(e, p_operacao, p_membro, p_de, p_ate, p_busca, p_ambiente, p_chatbot)
      and (p_tipo is null or e.tipo = p_tipo)
      and (p_campo is null or e.campo = p_campo)
    order by e.data desc, e.criado_em desc, e.id desc
    limit greatest(0, least(p_limite, 100)) offset greatest(0, p_offset)
  ) x;
$$;

-- Quantas alterações há em cada bloco › campo com os filtros (para o menu lateral).
create or replace function public.contar_entradas(
  p_operacao text default null, p_membro text default null, p_de date default null, p_ate date default null,
  p_busca text default null, p_ambiente text default null, p_chatbot text default null)
returns jsonb
language sql stable
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object('tipo', tipo, 'campo', campo, 'n', n)), '[]'::jsonb)
  from (
    select e.tipo, e.campo, count(*) as n
    from public.entradas e
    where public.entrada_passa(e, p_operacao, p_membro, p_de, p_ate, p_busca, p_ambiente, p_chatbot)
    group by e.tipo, e.campo
  ) c;
$$;

-- Nomes já usados (filtros, sugestões do formulário e catálogo do Claude).
create or replace function public.facetas_entradas()
returns jsonb
language sql stable
set search_path = public
as $$
  select jsonb_build_object(
    'operacoes', coalesce((select jsonb_agg(v order by v) from (select distinct operacao v from public.entradas where operacao <> '' and excluido_em is null) a), '[]'::jsonb),
    'ambientes', coalesce((select jsonb_agg(v order by v) from (select distinct ambiente v from public.entradas where ambiente <> '' and excluido_em is null) a), '[]'::jsonb),
    'chatbots',  coalesce((select jsonb_agg(v order by v) from (select distinct chatbot v from public.entradas where chatbot <> '' and excluido_em is null) a), '[]'::jsonb),
    'membros',   coalesce((select jsonb_agg(jsonb_build_array(u.usuario, u.nome) order by u.nome) from public.usuarios u where exists (select 1 from public.entradas e where e.membro = u.usuario and e.excluido_em is null)), '[]'::jsonb)
  );
$$;

-- Grafia já usada: ao salvar, um nome que só difere de um existente em maiúsculas, acentos
-- ou espaços vira o existente (o mais usado, se houver mais de um). p_excluir = a alteração
-- que está sendo editada, para que corrigir a grafia de um nome usado só nela funcione.
create or replace function public.normalizar_nomes(p_operacao text, p_ambiente text, p_chatbot text, p_excluir uuid default null)
returns jsonb
language sql stable
set search_path = public
as $$
  with outras as (select * from public.entradas where excluido_em is null and (p_excluir is null or id <> p_excluir)),
  usados as (
    select 'operacao' c, operacao v from outras union all
    select 'ambiente', ambiente from outras union all
    select 'chatbot', chatbot from outras
  ),
  pedidos as (select 'operacao' c, p_operacao v union all select 'ambiente', p_ambiente union all select 'chatbot', p_chatbot)
  select jsonb_object_agg(p.c, coalesce(
    (select u.v from usados u where u.c = p.c and u.v <> '' and public.chave_nome(u.v) = public.chave_nome(p.v)
     group by u.v order by count(*) desc, u.v limit 1),
    regexp_replace(btrim(coalesce(p.v, '')), '\s+', ' ', 'g')))
  from pedidos p;
$$;

revoke all on function public.chave_nome(text) from public, anon, authenticated;
revoke all on function public.entrada_passa(public.entradas, text, text, date, date, text, text, text) from public, anon, authenticated;
revoke all on function public.listar_entradas(text, text, date, date, text, text, text, int, int, text, text) from public, anon, authenticated;
revoke all on function public.contar_entradas(text, text, date, date, text, text, text) from public, anon, authenticated;
revoke all on function public.facetas_entradas() from public, anon, authenticated;
revoke all on function public.normalizar_nomes(text, text, text, uuid) from public, anon, authenticated;
grant execute on function public.chave_nome(text) to service_role;
grant execute on function public.entrada_passa(public.entradas, text, text, date, date, text, text, text) to service_role;
grant execute on function public.listar_entradas(text, text, date, date, text, text, text, int, int, text, text) to service_role;
grant execute on function public.contar_entradas(text, text, date, date, text, text, text) to service_role;
grant execute on function public.facetas_entradas() to service_role;
grant execute on function public.normalizar_nomes(text, text, text, uuid) to service_role;

-- Administrador (dez/2026): quem exclui alterações, de qualquer pessoa, e mexe na Lixeira.
-- Fica no banco, não no nome do usuário: uma conta nova com o mesmo nome não herda a permissão.
-- "lucas" vira administrador só na criação da coluna; depois, a coluna é a única fonte.
do $$
begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'usuarios' and column_name = 'admin') then
    alter table public.usuarios add column admin boolean not null default false;
    update public.usuarios set admin = true where usuario = 'lucas';
  end if;
end $$;

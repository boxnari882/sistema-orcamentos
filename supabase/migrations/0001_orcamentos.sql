-- =====================================================================
-- Sistema de Orçamentos e Separação — etapa 1: base e Orçamentos
-- Rode este arquivo inteiro no SQL Editor do Supabase (uma vez).
-- =====================================================================


-- ---------------------------------------------------------------------
-- Usuários (perfil ligado ao login do Supabase)
-- ---------------------------------------------------------------------
create table public.perfis (
  id uuid primary key references auth.users (id) on delete cascade,
  nome text not null default '',
  email text not null default '',
  admin boolean not null default false,
  criado_em timestamptz not null default now()
);

-- Cria o perfil automaticamente. O primeiro usuário vira administrador.
create or replace function public.criar_perfil()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.perfis (id, nome, email, admin)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'nome', split_part(new.email, '@', 1)),
    new.email,
    not exists (select 1 from public.perfis)
  );
  return new;
end;
$$;

create trigger ao_criar_usuario
after insert on auth.users
for each row execute function public.criar_perfil();

create or replace function public.sou_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select admin from public.perfis where id = auth.uid()), false);
$$;

-- ---------------------------------------------------------------------
-- Empresas (JR e B&B)
-- ---------------------------------------------------------------------
create table public.empresas (
  id smallint primary key,
  nome text not null unique,
  deposito_origem text not null default 'almoxarifado',
  deposito_destino text not null default 'Oficina'
);

insert into public.empresas (id, nome) values (1, 'JR'), (2, 'B&B');

-- ---------------------------------------------------------------------
-- Veículos
-- ---------------------------------------------------------------------
create table public.veiculos (
  id uuid primary key default gen_random_uuid(),
  placa text not null unique,
  modelo text not null default '',
  ano text not null default '',
  chassi text not null default '',
  cor text not null default '',
  cliente text not null default '',
  criado_em timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Orçamentos e itens
-- ---------------------------------------------------------------------
create type public.situacao_item as enum (
  'PEDIR', 'AGUARDAR', 'PEDIDO', 'RESERVADO', 'ESTOQUE', 'SEPARADO'
);

create table public.orcamentos (
  id uuid primary key default gen_random_uuid(),
  numero text not null unique,
  empresa_id smallint not null references public.empresas (id),
  veiculo_id uuid references public.veiculos (id) on delete set null,
  seguradora text not null default '',
  prioritario boolean not null default false,
  observacao text not null default '',
  arquivado boolean not null default false,
  criado_em timestamptz not null default now(),
  criado_por uuid references auth.users (id) default auth.uid()
);

create table public.itens_orcamento (
  id uuid primary key default gen_random_uuid(),
  orcamento_id uuid not null references public.orcamentos (id) on delete cascade,
  ordem integer not null default 0,
  qtd numeric(12, 2) not null default 1,
  codigo text not null default '',
  titulo text not null default '',
  fornecimento text not null default '',
  preco_original numeric(12, 2) not null default 0,
  desconto numeric(12, 2) not null default 0,
  preco_liquido numeric(12, 2) not null default 0,
  sku text not null default '',
  pv text not null default '',
  situacao public.situacao_item not null default 'PEDIR',
  situacao_desde timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create index itens_orcamento_orcamento_idx on public.itens_orcamento (orcamento_id, ordem);
create index itens_orcamento_pv_idx on public.itens_orcamento (pv) where pv <> '';

-- ---------------------------------------------------------------------
-- Fornecedores e cotações (comparativo de preços)
-- ---------------------------------------------------------------------
create table public.fornecedores (
  id uuid primary key default gen_random_uuid(),
  nome text not null unique,
  tiny_id text not null default '',
  ativo boolean not null default true
);

create table public.cotacoes (
  item_id uuid not null references public.itens_orcamento (id) on delete cascade,
  fornecedor_id uuid not null references public.fornecedores (id) on delete cascade,
  preco numeric(12, 2) not null,
  atualizado_em timestamptz not null default now(),
  primary key (item_id, fornecedor_id)
);

-- ---------------------------------------------------------------------
-- Histórico de mudanças dos itens
-- ---------------------------------------------------------------------
create table public.historico (
  id bigint generated always as identity primary key,
  tabela text not null,
  registro_id uuid not null,
  campo text not null,
  de text,
  para text,
  usuario uuid default auth.uid(),
  em timestamptz not null default now()
);

create index historico_registro_idx on public.historico (registro_id, em desc);

create or replace function public.registrar_mudanca_item()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.situacao is distinct from old.situacao then
    new.situacao_desde := now();
    insert into public.historico (tabela, registro_id, campo, de, para)
    values ('itens_orcamento', new.id, 'situacao', old.situacao::text, new.situacao::text);
  end if;
  if new.preco_liquido is distinct from old.preco_liquido then
    insert into public.historico (tabela, registro_id, campo, de, para)
    values ('itens_orcamento', new.id, 'preco_liquido', old.preco_liquido::text, new.preco_liquido::text);
  end if;
  if new.pv is distinct from old.pv then
    insert into public.historico (tabela, registro_id, campo, de, para)
    values ('itens_orcamento', new.id, 'pv', old.pv, new.pv);
  end if;
  if new.fornecimento is distinct from old.fornecimento then
    insert into public.historico (tabela, registro_id, campo, de, para)
    values ('itens_orcamento', new.id, 'fornecimento', old.fornecimento, new.fornecimento);
  end if;
  new.atualizado_em := now();
  return new;
end;
$$;

create trigger ao_alterar_item
before update on public.itens_orcamento
for each row execute function public.registrar_mudanca_item();

-- ---------------------------------------------------------------------
-- Resumo por orçamento (lista e dashboard)
-- ---------------------------------------------------------------------
create or replace view public.resumo_orcamentos
with (security_invoker = true)
as
select
  o.id,
  o.numero,
  o.empresa_id,
  e.nome as empresa,
  o.prioritario,
  o.arquivado,
  o.criado_em,
  o.seguradora,
  v.placa,
  v.modelo,
  count(i.id) as total_itens,
  count(i.id) filter (where i.situacao in ('ESTOQUE', 'SEPARADO')) as itens_concluidos,
  count(i.id) filter (where i.situacao = 'PEDIR') as itens_pedir,
  count(i.id) filter (where i.situacao = 'AGUARDAR') as itens_aguardar,
  count(i.id) filter (where i.situacao = 'PEDIDO') as itens_pedido,
  coalesce(sum(i.qtd * i.preco_original), 0) as total_original,
  coalesce(sum(i.qtd * i.preco_liquido), 0) as total_liquido,
  case when count(i.id) = 0 then 0
       else round(100.0 * count(i.id) filter (where i.situacao in ('ESTOQUE', 'SEPARADO')) / count(i.id))
  end as percentual
from public.orcamentos o
join public.empresas e on e.id = o.empresa_id
left join public.veiculos v on v.id = o.veiculo_id
left join public.itens_orcamento i on i.orcamento_id = o.id
group by o.id, e.nome, v.placa, v.modelo;

-- ---------------------------------------------------------------------
-- Regras de acesso: só usuários logados leem e escrevem.
-- ---------------------------------------------------------------------
alter table public.perfis enable row level security;
alter table public.empresas enable row level security;
alter table public.veiculos enable row level security;
alter table public.orcamentos enable row level security;
alter table public.itens_orcamento enable row level security;
alter table public.fornecedores enable row level security;
alter table public.cotacoes enable row level security;
alter table public.historico enable row level security;

create policy "perfis: leitura" on public.perfis for select to authenticated using (true);
create policy "perfis: o próprio nome" on public.perfis for update to authenticated
  using (id = auth.uid() or public.sou_admin())
  with check (id = auth.uid() or public.sou_admin());

create policy "empresas: leitura" on public.empresas for select to authenticated using (true);
create policy "empresas: admin altera" on public.empresas for update to authenticated
  using (public.sou_admin()) with check (public.sou_admin());

create policy "veiculos: tudo" on public.veiculos for all to authenticated using (true) with check (true);
create policy "orcamentos: tudo" on public.orcamentos for all to authenticated using (true) with check (true);
create policy "itens: tudo" on public.itens_orcamento for all to authenticated using (true) with check (true);
create policy "fornecedores: tudo" on public.fornecedores for all to authenticated using (true) with check (true);
create policy "cotacoes: tudo" on public.cotacoes for all to authenticated using (true) with check (true);
create policy "historico: leitura" on public.historico for select to authenticated using (true);

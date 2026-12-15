-- =====================================================================
-- Etapa 2b: Separação de insumos (Uso e Consumo → Oficina)
-- Rode este arquivo inteiro no SQL Editor do Supabase (uma vez).
-- =====================================================================

alter table public.empresas add column deposito_insumos text not null default 'Uso e Consumo';

-- Catálogo de insumos: produtos com estoque no depósito de insumos.
-- Entram ao serem buscados pelo SKU e têm o saldo atualizado a partir do Tiny.
create table public.insumos (
  empresa_id smallint not null references public.empresas (id),
  codigo text not null,
  id_produto text not null,
  nome text not null default '',
  unidade text not null default '',
  imagem_url text not null default '',
  saldo numeric(12, 3),
  saldo_em timestamptz,
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  primary key (empresa_id, codigo)
);

-- Retirada de insumos (equivale à separação de um P.V).
create table public.retiradas_insumos (
  id uuid primary key default gen_random_uuid(),
  numero bigint generated always as identity,
  empresa_id smallint not null references public.empresas (id),
  responsavel text not null,
  observacao text not null default '',
  situacao text not null default 'aberta'
    check (situacao in ('aberta', 'finalizada', 'estornada')),
  ciclo integer not null default 1,
  criada_em timestamptz not null default now(),
  finalizada_em timestamptz,
  usuario uuid default auth.uid()
);

create index retiradas_insumos_data_idx on public.retiradas_insumos (criada_em desc);

create table public.itens_retirada_insumos (
  id uuid primary key default gen_random_uuid(),
  retirada_id uuid not null references public.retiradas_insumos (id) on delete cascade,
  ordem integer not null default 0,
  codigo text not null,
  id_produto text not null,
  nome text not null default '',
  imagem_url text not null default '',
  quantidade numeric(12, 3) not null check (quantidade > 0)
);

-- Os movimentos de estoque passam a apontar também para retiradas de insumos.
alter table public.movimentos_estoque
  add column retirada_id uuid references public.retiradas_insumos (id) on delete set null,
  add column item_retirada_id uuid references public.itens_retirada_insumos (id) on delete set null;

create index movimentos_retirada_idx on public.movimentos_estoque (item_retirada_id, ciclo, deposito, estorno);

alter table public.insumos enable row level security;
alter table public.retiradas_insumos enable row level security;
alter table public.itens_retirada_insumos enable row level security;

create policy "insumos: leitura" on public.insumos for select to authenticated using (true);
create policy "insumos: ocultar" on public.insumos for update to authenticated using (true) with check (true);
create policy "retiradas: tudo" on public.retiradas_insumos for all to authenticated using (true) with check (true);
create policy "itens_retirada: tudo" on public.itens_retirada_insumos for all to authenticated using (true) with check (true);

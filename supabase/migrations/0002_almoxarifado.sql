-- =====================================================================
-- Etapa 2: Almoxarifado (separação por P.V e movimentos de estoque)
-- Rode este arquivo inteiro no SQL Editor do Supabase (uma vez).
-- =====================================================================

-- Produtos do Tiny já consultados (id e foto), para não repetir chamadas.
create table public.produtos_tiny (
  empresa_id smallint not null references public.empresas (id),
  codigo text not null,
  id_produto text not null default '',
  descricao text not null default '',
  imagem_url text not null default '',
  consultado_em timestamptz not null default now(),
  primary key (empresa_id, codigo)
);

create table public.separacoes (
  id uuid primary key default gen_random_uuid(),
  empresa_id smallint not null references public.empresas (id),
  numero_pv text not null,
  id_pedido text not null default '',
  id_separacao text not null,
  cliente text not null default '',
  observacao_interna text not null default '',
  data_pedido text not null default '',
  vendedor text not null default '',
  situacao text not null default 'em_separacao'
    check (situacao in ('em_separacao', 'finalizada', 'estornada')),
  responsavel text not null default '',
  -- Aumenta a cada reabertura depois de um estorno.
  ciclo integer not null default 1,
  iniciada_em timestamptz not null default now(),
  finalizada_em timestamptz,
  usuario uuid default auth.uid(),
  unique (empresa_id, id_separacao)
);

create index separacoes_pv_idx on public.separacoes (empresa_id, numero_pv);
create index separacoes_data_idx on public.separacoes (iniciada_em desc);

create table public.itens_separacao (
  id uuid primary key default gen_random_uuid(),
  separacao_id uuid not null references public.separacoes (id) on delete cascade,
  ordem integer not null default 0,
  codigo text not null default '',
  descricao text not null default '',
  quantidade numeric(12, 3) not null default 0,
  localizacao text not null default '',
  id_produto text not null default '',
  imagem_url text not null default '',
  imagem_consultada boolean not null default false,
  qtd_bipada numeric(12, 3) not null default 0,
  responsavel text not null default ''
);

create index itens_separacao_sep_idx on public.itens_separacao (separacao_id, ordem);

-- Cada leitura do código de barras (ou marcação manual).
create table public.leituras_separacao (
  id bigint generated always as identity primary key,
  separacao_id uuid not null references public.separacoes (id) on delete cascade,
  item_id uuid references public.itens_separacao (id) on delete cascade,
  codigo text not null,
  quantidade numeric(12, 3) not null default 1,
  responsavel text not null default '',
  usuario uuid default auth.uid(),
  em timestamptz not null default now()
);

-- Lançamentos feitos no Tiny (saída no almoxarifado, entrada na Oficina).
create table public.movimentos_estoque (
  id bigint generated always as identity primary key,
  separacao_id uuid references public.separacoes (id) on delete set null,
  item_id uuid references public.itens_separacao (id) on delete set null,
  empresa_id smallint not null references public.empresas (id),
  numero_pv text not null default '',
  codigo text not null,
  id_produto text not null default '',
  ciclo integer not null default 1,
  tipo char(1) not null check (tipo in ('E', 'S')),
  deposito text not null,
  quantidade numeric(12, 3) not null,
  estorno boolean not null default false,
  tiny_id text not null default '',
  saldo numeric(12, 3),
  observacao text not null default '',
  usuario uuid,
  em timestamptz not null default now()
);

create index movimentos_data_idx on public.movimentos_estoque (em desc);
create index movimentos_item_idx on public.movimentos_estoque (item_id, ciclo, deposito, estorno);

alter table public.produtos_tiny enable row level security;
alter table public.separacoes enable row level security;
alter table public.itens_separacao enable row level security;
alter table public.leituras_separacao enable row level security;
alter table public.movimentos_estoque enable row level security;

create policy "produtos_tiny: leitura" on public.produtos_tiny for select to authenticated using (true);
create policy "separacoes: leitura" on public.separacoes for select to authenticated using (true);
create policy "separacoes: responsável" on public.separacoes for update to authenticated using (true) with check (true);
create policy "itens_separacao: leitura" on public.itens_separacao for select to authenticated using (true);
create policy "itens_separacao: bipagem" on public.itens_separacao for update to authenticated using (true) with check (true);
create policy "leituras: tudo" on public.leituras_separacao for all to authenticated using (true) with check (true);
-- Movimentos só são gravados pelo servidor (chave secreta); usuários só leem.
create policy "movimentos: leitura" on public.movimentos_estoque for select to authenticated using (true);

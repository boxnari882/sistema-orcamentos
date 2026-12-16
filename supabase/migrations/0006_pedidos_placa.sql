-- =====================================================================
-- Busca de P.V pela placa: guarda os pedidos do Tiny já lidos e as placas
-- encontradas no campo Observações, para não consultar o Tiny toda vez.
-- Rode este arquivo no SQL Editor do Supabase (pode rodar de novo sem problema).
-- =====================================================================

create table if not exists public.pedidos_tiny (
  empresa_id smallint not null references public.empresas (id),
  id_pedido text not null,
  numero text not null,
  data_pedido date,
  cliente text not null default '',
  situacao text not null default '',
  observacoes text not null default '',
  placas text[] not null default '{}',
  obs_lida boolean not null default false,
  consultado_em timestamptz not null default now(),
  primary key (empresa_id, id_pedido)
);

create index if not exists pedidos_tiny_placas_idx on public.pedidos_tiny using gin (placas);

alter table public.pedidos_tiny enable row level security;
drop policy if exists "pedidos_tiny: leitura" on public.pedidos_tiny;
create policy "pedidos_tiny: leitura" on public.pedidos_tiny for select to authenticated using (true);

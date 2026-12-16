-- =====================================================================
-- Separação parcial: a separação finalizada com quantidade faltando
-- fica "parcial" até ser regularizada (finalizada de novo com tudo).
-- Rode este arquivo no SQL Editor do Supabase (pode rodar de novo sem problema).
-- =====================================================================

alter table public.separacoes drop constraint if exists separacoes_situacao_check;
alter table public.separacoes add constraint separacoes_situacao_check
  check (situacao in ('em_separacao', 'parcial', 'finalizada', 'estornada'));

-- Estorno por item: marca o item que teve a transferência desfeita.
alter table public.itens_separacao add column if not exists estornado boolean not null default false;

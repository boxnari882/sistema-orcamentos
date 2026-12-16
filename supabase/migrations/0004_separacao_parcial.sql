-- =====================================================================
-- Separação parcial: a separação finalizada com quantidade faltando
-- fica "parcial" até ser regularizada (finalizada de novo com tudo).
-- Rode este arquivo uma vez no SQL Editor do Supabase.
-- =====================================================================

alter table public.separacoes drop constraint if exists separacoes_situacao_check;
alter table public.separacoes add constraint separacoes_situacao_check
  check (situacao in ('em_separacao', 'parcial', 'finalizada', 'estornada'));

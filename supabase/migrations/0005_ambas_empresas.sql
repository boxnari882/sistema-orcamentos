-- =====================================================================
-- Orçamento das duas empresas (JR e B&B).
-- Rode este arquivo no SQL Editor do Supabase (pode rodar de novo sem problema).
-- =====================================================================

alter table public.orcamentos add column if not exists ambas_empresas boolean not null default false;

-- Resumo por orçamento (lista e dashboard)
-- ---------------------------------------------------------------------
create or replace view public.resumo_orcamentos
with (security_invoker = true)
as
select
  o.id,
  o.numero,
  o.empresa_id,
  case when o.ambas_empresas then 'JR e B&B' else e.nome end as empresa,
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
  end as percentual,
  o.ambas_empresas
from public.orcamentos o
join public.empresas e on e.id = o.empresa_id
left join public.veiculos v on v.id = o.veiculo_id
left join public.itens_orcamento i on i.orcamento_id = o.id
group by o.id, e.nome, v.placa, v.modelo;

-- Em orçamento das duas empresas, cada item diz de qual empresa é o P.V dele.
alter table public.itens_orcamento add column if not exists pv_empresa_id smallint references public.empresas (id);

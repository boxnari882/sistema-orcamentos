export const SITUACOES = ["PEDIR", "AGUARDAR", "PEDIDO", "RESERVADO", "ESTOQUE", "SEPARADO"] as const;
export type Situacao = (typeof SITUACOES)[number];

/** Situações que contam como concluídas no percentual do orçamento. */
export const SITUACOES_CONCLUIDAS: Situacao[] = ["ESTOQUE", "SEPARADO"];

export const COR_SITUACAO: Record<Situacao, string> = {
  PEDIR: "bg-red-100 text-red-800 border-red-200",
  AGUARDAR: "bg-amber-100 text-amber-800 border-amber-200",
  PEDIDO: "bg-blue-100 text-blue-800 border-blue-200",
  RESERVADO: "bg-violet-100 text-violet-800 border-violet-200",
  ESTOQUE: "bg-teal-100 text-teal-800 border-teal-200",
  SEPARADO: "bg-green-100 text-green-800 border-green-200",
};

export type Empresa = { id: number; nome: string };

export type Veiculo = {
  id: string;
  placa: string;
  modelo: string;
  ano: string;
  chassi: string;
  cor: string;
  cliente: string;
};

export type Orcamento = {
  id: string;
  numero: string;
  empresa_id: number;
  veiculo_id: string | null;
  seguradora: string;
  prioritario: boolean;
  observacao: string;
  arquivado: boolean;
  criado_em: string;
  /** Orçamento das duas empresas (JR e B&B). */
  ambas_empresas?: boolean;
};

export type Item = {
  id: string;
  orcamento_id: string;
  ordem: number;
  qtd: number;
  codigo: string;
  titulo: string;
  fornecimento: string;
  preco_original: number;
  desconto: number;
  preco_liquido: number;
  sku: string;
  pv: string;
  situacao: Situacao;
  situacao_desde: string;
  /** Em orçamento das duas empresas: empresa do P.V deste item. */
  pv_empresa_id?: number | null;
};

export type Fornecedor = { id: string; nome: string; ativo: boolean };

export type Cotacao = { item_id: string; fornecedor_id: string; preco: number };

export type ResumoOrcamento = {
  id: string;
  numero: string;
  empresa_id: number;
  empresa: string;
  prioritario: boolean;
  arquivado: boolean;
  criado_em: string;
  seguradora: string;
  placa: string | null;
  modelo: string | null;
  total_itens: number;
  itens_concluidos: number;
  itens_pedir: number;
  itens_aguardar: number;
  itens_pedido: number;
  total_original: number;
  total_liquido: number;
  percentual: number;
  ambas_empresas?: boolean;
};

/** Valor do seletor de empresa do orçamento: "1", "2" ou "ambas". */
export function valorEmpresa(o: { empresa_id: number; ambas_empresas?: boolean }): string {
  return o.ambas_empresas ? "ambas" : String(o.empresa_id);
}

/** Converte o valor do seletor nos campos do orçamento. */
export function camposEmpresa(valor: string): { empresa_id: number; ambas_empresas: boolean } {
  return valor === "ambas" ? { empresa_id: 1, ambas_empresas: true } : { empresa_id: Number(valor), ambas_empresas: false };
}

/** Filtro por empresa: um orçamento das duas aparece no filtro de cada uma. */
export function orcamentoDaEmpresa(o: { empresa_id: number; ambas_empresas?: boolean }, filtro: string): boolean {
  if (!filtro) return true;
  if (filtro === "ambas") return Boolean(o.ambas_empresas);
  return Boolean(o.ambas_empresas) || String(o.empresa_id) === filtro;
}

export type Separacao = {
  id: string;
  empresa_id: number;
  numero_pv: string;
  id_separacao: string;
  cliente: string;
  observacao_interna: string;
  data_pedido: string;
  vendedor: string;
  situacao: "em_separacao" | "parcial" | "finalizada" | "estornada";
  responsavel: string;
  ciclo: number;
  iniciada_em: string;
  finalizada_em: string | null;
};

export type ItemSeparacao = {
  id: string;
  separacao_id: string;
  ordem: number;
  codigo: string;
  descricao: string;
  quantidade: number;
  localizacao: string;
  imagem_url: string;
  imagem_consultada: boolean;
  qtd_bipada: number;
  responsavel: string;
  /** A transferência deste item foi estornada (volta a amarelo). */
  estornado?: boolean;
};

export type Movimento = {
  id: number;
  separacao_id: string | null;
  item_id?: string | null;
  ciclo?: number;
  empresa_id: number;
  numero_pv: string;
  codigo: string;
  tipo: "E" | "S";
  deposito: string;
  quantidade: number;
  estorno: boolean;
  tiny_id: string;
  saldo: number | null;
  observacao: string;
  em: string;
};

export const NOME_EMPRESA: Record<number, string> = { 1: "JR", 2: "B&B" };

export const ROTULO_SEPARACAO: Record<Separacao["situacao"], string> = {
  em_separacao: "Em separação",
  parcial: "Separada parcial",
  finalizada: "Finalizada",
  estornada: "Estornada",
};

export type Insumo = {
  empresa_id: number;
  codigo: string;
  id_produto: string;
  nome: string;
  unidade: string;
  imagem_url: string;
  saldo: number | null;
  saldo_em: string | null;
  ativo: boolean;
};

export type RetiradaInsumos = {
  id: string;
  numero: number;
  empresa_id: number;
  responsavel: string;
  observacao: string;
  situacao: "aberta" | "finalizada" | "estornada";
  ciclo: number;
  criada_em: string;
  finalizada_em: string | null;
};

export type ItemRetirada = {
  id: string;
  retirada_id: string;
  ordem: number;
  codigo: string;
  id_produto: string;
  nome: string;
  imagem_url: string;
  quantidade: number;
};

export const ROTULO_RETIRADA: Record<RetiradaInsumos["situacao"], string> = {
  aberta: "Aberta (não transferida)",
  finalizada: "Finalizada",
  estornada: "Estornada",
};

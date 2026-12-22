import { httpClient, unwrapArray } from '@/services/fiscalShared';

// Reforma tributária (IBS/CBS — LC 214/2025): tabela oficial de cClassTrib,
// alíquotas por ano da empresa e cClassTrib padrão por CFOP.
const BASE = '/api/fiscal/reforma';

export interface ClassificacaoIBSCBS {
  cclass_trib: string;
  cst: string;
  cst_descricao: string;
  descricao: string;
  exige_tributacao: boolean;
  reducao_aliquota: boolean;
  diferimento: boolean;
  perc_reducao_ibs: number;
  perc_reducao_cbs: number;
  tributacao_regular: boolean;
  aceita_nfe: boolean;
  vigencia_inicio: string;
  vigencia_fim?: string;
  url_legislacao?: string;
  versao_tabela: string;
  vigente_hoje: boolean;
  /** A emissão monta o grupo deste CST (os demais exigem grupos ainda não suportados). */
  suportado_emissao: boolean;
}

/** AUTOMATICO: modelo atual + grupo IBS/CBS; SOMENTE_ATUAL: só o modelo atual. */
export type ModoReforma = 'AUTOMATICO' | 'SOMENTE_ATUAL';
/**
 * Preço com o IBS/CBS a partir de 01/03/2027. POR_FORA: o preço é o valor do produto
 * e o cliente paga preço + IBS + CBS. EMBUTIDO: o preço negociado já contém o
 * IBS/CBS e a nota do pedido tira o tributo do preço. Em 2026 não muda nada.
 */
export type CobrancaIBSCBS = 'POR_FORA' | 'EMBUTIDO';
/** Simples Nacional (NT 2026.005): alíquotas efetivas do DAS, obrigatórias a partir de 01/03/2027. */
export interface SimplesReforma { aliq_ibs: number | null; aliq_cbs: number | null; atividade: string; regime_regular: boolean; }
export interface ModoReformaInfo { modo: ModoReforma; cobranca?: CobrancaIBSCBS; motivo?: string; updated_at?: string; simples?: SimplesReforma; }

export async function obterModo(): Promise<ModoReformaInfo> {
  const { data } = await httpClient.get(`${BASE}/modo`);
  return data as ModoReformaInfo;
}
export async function salvarModo(modo: ModoReforma, motivo?: string, cobranca?: CobrancaIBSCBS, simples?: SimplesReforma): Promise<void> {
  await httpClient.put(`${BASE}/modo`, { modo, motivo: motivo || null, ...(cobranca ? { cobranca } : {}), ...(simples ? { simples } : {}) });
}

/** EMPRESA: cadastro da empresa; LEI: padrão da LC 214; PENDENTE: falta alíquota. */
export type FonteAliquota = 'EMPRESA' | 'LEI' | 'PENDENTE';

export interface AliquotasIBSCBS {
  ano: number;
  ibs_uf: number | null;
  ibs_mun: number | null;
  cbs: number | null;
  fonte: FonteAliquota;
  fundamento: string;
  pendencia?: string;
  updated_at?: string;
}

export interface SalvarAliquotasDTO {
  ibs_uf: number;
  ibs_mun: number;
  cbs: number;
  fundamento: string;
}

export interface CFOPClassTrib {
  cfop: string;
  cclass_trib: string;
  descricao: string;
  observacao?: string;
  updated_at: string;
}

export async function listarClassificacoes(filtro: { cst?: string; busca?: string; somenteNFe?: boolean } = {}): Promise<ClassificacaoIBSCBS[]> {
  const params: Record<string, string> = {};
  if (filtro.cst) params.cst = filtro.cst;
  if (filtro.busca) params.busca = filtro.busca;
  if (filtro.somenteNFe === false) params.somente_nfe = 'false';
  const { data } = await httpClient.get(`${BASE}/classificacoes`, { params });
  return unwrapArray(data) as ClassificacaoIBSCBS[];
}

export async function listarAliquotas(): Promise<AliquotasIBSCBS[]> {
  const { data } = await httpClient.get(`${BASE}/aliquotas`);
  return unwrapArray(data) as AliquotasIBSCBS[];
}

export async function salvarAliquotas(ano: number, dto: SalvarAliquotasDTO): Promise<void> {
  await httpClient.put(`${BASE}/aliquotas/${ano}`, dto);
}

export async function excluirAliquotas(ano: number): Promise<void> {
  await httpClient.delete(`${BASE}/aliquotas/${ano}`);
}

export async function listarCFOP(): Promise<CFOPClassTrib[]> {
  const { data } = await httpClient.get(`${BASE}/cfop`);
  return unwrapArray(data) as CFOPClassTrib[];
}

export async function salvarCFOP(cfop: string, cclassTrib: string, observacao?: string): Promise<void> {
  await httpClient.put(`${BASE}/cfop/${encodeURIComponent(cfop)}`, { cclass_trib: cclassTrib, observacao: observacao || null });
}

export async function excluirCFOP(cfop: string): Promise<void> {
  await httpClient.delete(`${BASE}/cfop/${encodeURIComponent(cfop)}`);
}

/** cClassTrib próprio de uma linha de NF-e em rascunho; vazio volta ao padrão. */
export async function definirClassTribDaLinha(notaId: number, linhaId: number, cclassTrib: string | null): Promise<void> {
  await httpClient.put(`/api/fiscal/exits/${notaId}/itens/${linhaId}/cclass-trib`, { cclass_trib: cclassTrib || null });
}

/** Pendência da empresa para emitir em 2027, com a tela que a resolve. */
export interface PendenciaProntidao { nivel: 'ATENCAO' | 'INFO'; assunto: string; mensagem: string; tela: string; }
export async function listarProntidao(): Promise<PendenciaProntidao[]> {
  const { data } = await httpClient.get(`${BASE}/prontidao`);
  return (data ?? []) as PendenciaProntidao[];
}

/** Venda a ente governamental (gCompraGov): clientes marcados e redutor por ano. */
export interface ClienteEnte { code: number; nome: string; ente: number; nome_ente: string; }
export interface RedutorCompraGov { ano: number; redutor: string; observacao?: string; atualizado_em: string; }
export interface CompraGovCadastro { clientes: ClienteEnte[]; redutores: RedutorCompraGov[]; }
export const ENTES_GOVERNAMENTAIS: { valor: number; rotulo: string }[] = [
  { valor: 1, rotulo: "1 — União" }, { valor: 2, rotulo: "2 — Estado" }, { valor: 3, rotulo: "3 — Distrito Federal" }, { valor: 4, rotulo: "4 — Município" },
];

export async function obterCompraGov(): Promise<CompraGovCadastro> {
  const { data } = await httpClient.get(`${BASE}/compra-gov`);
  const o = (data ?? {}) as Partial<CompraGovCadastro>;
  return { clientes: unwrapArray(o.clientes) as ClienteEnte[], redutores: unwrapArray(o.redutores) as RedutorCompraGov[] };
}

export async function salvarRedutorCompraGov(ano: number, redutor: string, observacao?: string): Promise<void> {
  await httpClient.put(`${BASE}/compra-gov/redutor/${ano}`, { redutor, observacao: observacao || null });
}

/** ente nulo retira a marcação do cliente. */
export async function definirEnteDoCliente(code: number, ente: number | null): Promise<void> {
  await httpClient.put(`${BASE}/compra-gov/clientes/${code}`, { ente });
}

/** Crédito presumido a apropriar na compra de resíduos sólidos (cClassTrib 410016, art. 170). */
export interface LinhaCreditoPresumido {
  origem: "PROPRIA" | "RECEBIDA"; nota_id: number; numero: number; data: string; fornecedor: string; ncm: string; descricao: string;
  valor: string; perc_cbs: string; perc_ibs: string; credito_cbs: string; credito_ibs: string; excluida?: string;
}
export interface CreditoPresumido { competencia: string; linhas: LinhaCreditoPresumido[]; total_cbs: string; total_ibs: string; }

export async function obterCreditoPresumido(competencia: string): Promise<CreditoPresumido> {
  const { data } = await httpClient.get(`${BASE}/credito-presumido`, { params: { competencia } });
  const o = (data ?? {}) as Partial<CreditoPresumido>;
  return { competencia: o.competencia ?? competencia, linhas: unwrapArray(o.linhas) as LinhaCreditoPresumido[], total_cbs: o.total_cbs ?? "0.00", total_ibs: o.total_ibs ?? "0.00" };
}

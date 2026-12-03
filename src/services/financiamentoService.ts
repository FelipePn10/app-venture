import { httpClient, parseNum, parseStr, unwrapArray, unwrapObject, type Obj } from '@/services/fiscalShared';

const BASE = '/api/financial/financiamentos';

export type SistemaAmortizacao = 'PRICE' | 'SAC' | 'PARCELA_FIXA' | 'SEM_JUROS';
export type TipoFinanciamento = 'FINANCIAMENTO' | 'EMPRESTIMO' | 'LEASING' | 'CONSORCIO' | 'PARCELAMENTO';

export const SISTEMAS: { value: SistemaAmortizacao; label: string; ajuda: string }[] = [
  { value: 'PARCELA_FIXA', label: 'Parcela fixa informada', ajuda: 'Você informa o valor da parcela do contrato. Com o valor financiado, o sistema separa principal e juros pela taxa implícita.' },
  { value: 'PRICE', label: 'Tabela Price', ajuda: 'Parcelas iguais calculadas pelo valor financiado e pela taxa ao mês.' },
  { value: 'SAC', label: 'SAC', ajuda: 'Amortização constante: a parcela diminui a cada mês.' },
  { value: 'SEM_JUROS', label: 'Sem juros', ajuda: 'O valor financiado dividido em parcelas iguais.' },
];

export const TIPOS: { value: TipoFinanciamento; label: string }[] = [
  { value: 'FINANCIAMENTO', label: 'Financiamento' },
  { value: 'EMPRESTIMO', label: 'Empréstimo' },
  { value: 'LEASING', label: 'Leasing' },
  { value: 'CONSORCIO', label: 'Consórcio' },
  { value: 'PARCELAMENTO', label: 'Parcelamento (imposto, acordo)' },
];

export interface FinanciamentoForm {
  numero_contrato: string;
  descricao: string;
  tipo: TipoFinanciamento;
  sistema: SistemaAmortizacao;
  fornecedor_id?: number;
  credor?: string;
  conta_bancaria_id?: number;
  forma_pagamento?: string;
  data_contratacao: string;
  primeiro_vencimento: string;
  quantidade_parcelas: number;
  valor_financiado: number;
  taxa_mensal: number;
  valor_parcela: number;
  plano_contas_principal_id?: number;
  plano_contas_juros_id?: number;
  centro_custo_id?: number;
  observacao?: string;
}

export interface ParcelaFinanciamento {
  numero: number;
  data_vencimento: string;
  valor: number;
  principal: number;
  juros: number;
  saldo_devedor: number;
  conta_pagar_id?: number;
  status_titulo?: string;
  valor_pago: number;
  data_pagamento?: string;
}

export interface SimulacaoFinanciamento {
  valor_financiado: number;
  taxa_mensal: number;
  taxa_anual: number;
  valor_parcela: number;
  total_juros: number;
  total_pagar: number;
  parcelas: ParcelaFinanciamento[];
}

export interface Financiamento extends SimulacaoFinanciamento {
  id: number;
  numero_contrato: string;
  descricao: string;
  tipo: string;
  sistema: string;
  fornecedor_id?: number;
  credor?: string;
  conta_bancaria_id?: number;
  forma_pagamento?: string;
  plano_contas_principal_id?: number;
  plano_contas_juros_id?: number;
  centro_custo_id?: number;
  observacao?: string;
  data_contratacao: string;
  primeiro_vencimento: string;
  quantidade_parcelas: number;
  status: string;
  parcelas_pagas: number;
  parcelas_em_aberto: number;
  parcelas_canceladas: number;
  total_pago: number;
  saldo_devedor: number;
  proximo_vencimento?: string;
}

const optStr = (o: Obj, k: string): string | undefined => { const v = parseStr(o, k); return v ? v : undefined; };
const optNum = (o: Obj, k: string): number | undefined => (o[k] === undefined || o[k] === null ? undefined : parseNum(o, k));

function parseParcela(o: Obj): ParcelaFinanciamento {
  return {
    numero: parseNum(o, 'numero'), data_vencimento: parseStr(o, 'data_vencimento'), valor: parseNum(o, 'valor'),
    principal: parseNum(o, 'principal'), juros: parseNum(o, 'juros'), saldo_devedor: parseNum(o, 'saldo_devedor'),
    conta_pagar_id: optNum(o, 'conta_pagar_id'), status_titulo: optStr(o, 'status_titulo'),
    valor_pago: parseNum(o, 'valor_pago'), data_pagamento: optStr(o, 'data_pagamento'),
  };
}

function parseSimulacao(o: Obj): SimulacaoFinanciamento {
  return {
    valor_financiado: parseNum(o, 'valor_financiado'), taxa_mensal: parseNum(o, 'taxa_mensal'), taxa_anual: parseNum(o, 'taxa_anual'),
    valor_parcela: parseNum(o, 'valor_parcela'), total_juros: parseNum(o, 'total_juros'), total_pagar: parseNum(o, 'total_pagar'),
    parcelas: unwrapArray(o['parcelas']).map(unwrapObject).map(parseParcela),
  };
}

function parseFinanciamento(o: Obj): Financiamento {
  return {
    ...parseSimulacao(o),
    id: parseNum(o, 'id'), numero_contrato: parseStr(o, 'numero_contrato'), descricao: parseStr(o, 'descricao'),
    tipo: parseStr(o, 'tipo'), sistema: parseStr(o, 'sistema'), fornecedor_id: optNum(o, 'fornecedor_id'), credor: optStr(o, 'credor'),
    data_contratacao: parseStr(o, 'data_contratacao'), primeiro_vencimento: parseStr(o, 'primeiro_vencimento'),
    quantidade_parcelas: parseNum(o, 'quantidade_parcelas'), status: parseStr(o, 'status'),
    parcelas_pagas: parseNum(o, 'parcelas_pagas'), parcelas_em_aberto: parseNum(o, 'parcelas_em_aberto'),
    parcelas_canceladas: parseNum(o, 'parcelas_canceladas'), total_pago: parseNum(o, 'total_pago'),
    saldo_devedor: parseNum(o, 'saldo_devedor'), proximo_vencimento: optStr(o, 'proximo_vencimento'),
    conta_bancaria_id: optNum(o, 'conta_bancaria_id'), forma_pagamento: optStr(o, 'forma_pagamento'),
    plano_contas_principal_id: optNum(o, 'plano_contas_principal_id'), plano_contas_juros_id: optNum(o, 'plano_contas_juros_id'),
    centro_custo_id: optNum(o, 'centro_custo_id'), observacao: optStr(o, 'observacao'),
  };
}

/** Só o que o servidor usa: campos vazios não vão, e o que o sistema escolhido
 * não usa (taxa digitada antes de trocar para parcela fixa) vai zerado. */
function corpo(f: FinanciamentoForm): Record<string, unknown> {
  const usaTaxa = f.sistema === 'PRICE' || f.sistema === 'SAC';
  return {
    ...f,
    taxa_mensal: usaTaxa ? f.taxa_mensal : 0,
    valor_parcela: f.sistema === 'PARCELA_FIXA' ? f.valor_parcela : 0,
    credor: f.credor?.trim() || undefined,
    forma_pagamento: f.forma_pagamento?.trim() || undefined,
    observacao: f.observacao?.trim() || undefined,
  };
}

export async function simularFinanciamento(f: FinanciamentoForm): Promise<SimulacaoFinanciamento> {
  const { data } = await httpClient.post(`${BASE}/simular`, corpo(f));
  return parseSimulacao(unwrapObject(data));
}

export async function criarFinanciamento(f: FinanciamentoForm): Promise<Financiamento> {
  const { data } = await httpClient.post(BASE, corpo(f));
  return parseFinanciamento(unwrapObject(data));
}

export async function listarFinanciamentos(params: { status?: string; busca?: string } = {}): Promise<Financiamento[]> {
  const { data } = await httpClient.get(BASE, { params: { status: params.status || undefined, busca: params.busca || undefined } });
  return unwrapArray(data).map(unwrapObject).map(parseFinanciamento);
}

export async function getFinanciamento(id: number): Promise<Financiamento> {
  const { data } = await httpClient.get(`${BASE}/${id}`);
  return parseFinanciamento(unwrapObject(data));
}

export async function cancelarFinanciamento(id: number): Promise<Financiamento> {
  const { data } = await httpClient.post(`${BASE}/${id}/cancelar`, {});
  return parseFinanciamento(unwrapObject(data));
}

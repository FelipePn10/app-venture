import { httpClient, unwrapArray, unwrapObject } from '@/services/fiscalShared';

/** Pagamento pelo banco (CNAB 240): remessa da folha e de fornecedores e baixa pelo retorno. */
const BASE = '/api/financial/pagamentos-banco';

export type MeioPagamento = 'CREDITO_CONTA' | 'TED' | 'PIX' | 'BOLETO' | 'TRIBUTO';
export const ROTULO_MEIO: Record<MeioPagamento, string> = {
  CREDITO_CONTA: 'Crédito em conta', TED: 'TED', PIX: 'PIX', BOLETO: 'Boleto', TRIBUTO: 'Guia / tributo',
};
export type TituloAPagar = {
  conta_pagar_id: number; document: string; due_date: string; amount: string; approved: boolean; origin: 'FOLHA' | 'CONTAS_PAGAR';
  payee: string; method?: MeioPagamento; problem?: string; barcode?: string;
};
export type ItemRemessa = {
  id: number; conta_pagar_id: number; document: string; method: MeioPagamento; payee: string; amount: string;
  status: 'ENVIADO' | 'AGENDADO' | 'PAGO' | 'REJEITADO' | 'CANCELADO'; occurrence?: string; paid_at?: string; paid_amount?: string;
};
export type RemessaPagamento = {
  id: number; conta_bancaria_id: number; bank_account: string; nsa: number; payment_date: string; status: 'GERADA' | 'CANCELADA';
  total: string; created_at: string; items: number; paid: number; rejected: number; lines?: ItemRemessa[]; content?: string;
};
export type ResultadoRetornoPagamento = {
  paid: string[]; already_paid: string[]; scheduled: string[]; rejected: string[]; not_found: string[]; failures: string[];
};

const txt = (v: unknown) => (v == null ? '0' : String(v));
const dia = (s?: string) => (s ? s.slice(0, 10) : '');
const remessa = (r: RemessaPagamento): RemessaPagamento => ({
  ...r, total: txt(r.total), payment_date: dia(r.payment_date),
  lines: r.lines?.map((l) => ({ ...l, amount: txt(l.amount), paid_at: l.paid_at ? dia(l.paid_at) : undefined, paid_amount: l.paid_amount != null ? String(l.paid_amount) : undefined })),
});

export async function titulosAPagar(conta: number, ate?: string): Promise<TituloAPagar[]> {
  const { data } = await httpClient.get(`${BASE}/titulos`, { params: { conta_bancaria_id: conta, ate: ate || undefined } });
  return (unwrapArray(data) as unknown as TituloAPagar[]).map((t) => ({ ...t, amount: txt(t.amount), due_date: dia(t.due_date) }));
}
export async function gravarLinhaDigitavel(id: number, linha: string): Promise<void> {
  await httpClient.put(`${BASE}/titulos/${id}/codigo-barras`, { linha_digitavel: linha });
}
export async function gerarRemessaPagamento(dto: { conta_bancaria_id: number; convenio: string; agencia_dv: string; data_pagamento: string; titulos: number[] }): Promise<RemessaPagamento> {
  const { data } = await httpClient.post(`${BASE}/remessas`, dto);
  return remessa(unwrapObject(data) as unknown as RemessaPagamento);
}
export async function listarRemessasPagamento(ano: number): Promise<RemessaPagamento[]> {
  const { data } = await httpClient.get(`${BASE}/remessas`, { params: { year: ano } });
  return (unwrapArray(data) as unknown as RemessaPagamento[]).map(remessa);
}
export async function obterRemessaPagamento(id: number): Promise<RemessaPagamento> {
  const { data } = await httpClient.get(`${BASE}/remessas/${id}`);
  return remessa(unwrapObject(data) as unknown as RemessaPagamento);
}
export async function arquivoDaRemessa(id: number): Promise<string> {
  const { data } = await httpClient.get(`${BASE}/remessas/${id}/arquivo`, { responseType: 'text' });
  return String(data);
}
export async function cancelarRemessaPagamento(id: number): Promise<void> { await httpClient.post(`${BASE}/remessas/${id}/cancelar`); }
export async function processarRetornoPagamento(conteudo: string): Promise<ResultadoRetornoPagamento> {
  const { data } = await httpClient.post(`${BASE}/retorno`, { content: conteudo });
  return unwrapObject(data) as unknown as ResultadoRetornoPagamento;
}

/** O combinado com o banco para a conta (convênio, carteira…) e o nº da próxima remessa de cobrança. */
export type ConfigCnab = { conta_bancaria_id: number; convenio: string; agencia_dv: string; carteira: string; especie: string; ultimo_nsa_cobranca: number; proximo_nsa_cobranca: number };
export async function configCnab(conta: number): Promise<ConfigCnab> {
  const { data } = await httpClient.get(`${BASE}/contas/${conta}/cnab`);
  return unwrapObject(data) as unknown as ConfigCnab;
}
export async function salvarConfigCnab(conta: number, c: Omit<ConfigCnab, 'conta_bancaria_id' | 'proximo_nsa_cobranca'>): Promise<ConfigCnab> {
  const { data } = await httpClient.put(`${BASE}/contas/${conta}/cnab`, c);
  return unwrapObject(data) as unknown as ConfigCnab;
}
/** Reserva o nº da remessa de cobrança da conta (o seguinte ao último, ou `minimo` se maior): dois usuários nunca recebem o mesmo. */
export async function reservarNsaCobranca(conta: number, minimo: number): Promise<number> {
  const { data } = await httpClient.post(`${BASE}/contas/${conta}/cnab/nsa`, { minimo });
  return Number((unwrapObject(data) as { nsa?: number }).nsa);
}

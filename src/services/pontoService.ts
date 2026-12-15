import { httpClient, unwrapArray, unwrapObject } from '@/services/fiscalShared';

/** Ponto (AFD do relógio) e banco de horas. Horários são hora local da empresa. */
const BASE = '/api/employee-rh/ponto';

export type ConfigPonto = { validity_months: 6 | 12; tolerance_minutes: number; start_date?: string | null };
export type Jornada = { id: number; name: string; cycle_minutes: number[]; anchor: string; people: number };
export type Importacao = {
  id: number; file_name: string; format: '671' | '1510'; punches: number; imported: number; duplicated: number; unmatched: number;
  closed_period: number; first_at?: string; last_at?: string; created_at: string; unknown?: string[];
};
export type Batida = { id: number; at: string; source: 'AFD' | 'MANUAL'; reason?: string };
export type DiaPonto = {
  date: string; expected: number; worked: number; balance: number; punches: Batida[] | null; excused?: string; absence: boolean; pending: boolean; warnings?: string[];
};
export type Banco = { prior_balance: number; credits: number; debits: number; to_pay: number; to_discount: number; final_balance: number; absences: number; pending: number };
export type LinhaMes = Banco & { code: number; name: string; schedule: string; default_schedule: boolean };
export type ResumoMes = { month: string; closed: boolean; validity_months: number; lines: LinhaMes[] };
export type Espelho = { code: number; name: string; schedule: string; default_schedule: boolean; days: DiaPonto[]; disregarded: Batida[]; bank: Banco; closed: boolean };
export type Fechamento = { id: number; month: string; status: 'FECHADO' | 'REABERTO'; created_at: string; reopened_at?: string; lines?: (Banco & { code: number; name: string; cpf: string })[] };

export const configPonto = async () => unwrapObject((await httpClient.get(`${BASE}/settings`)).data) as unknown as ConfigPonto;
export const salvarConfigPonto = async (c: ConfigPonto) => { await httpClient.put(`${BASE}/settings`, c); };
export const jornadas = async () => unwrapArray((await httpClient.get(`${BASE}/schedules`)).data) as unknown as Jornada[];
export const salvarJornada = async (id: number | null, j: { name: string; cycle_minutes: number[]; anchor: string }) => {
  if (id) await httpClient.put(`${BASE}/schedules/${id}`, j); else await httpClient.post(`${BASE}/schedules`, j);
};
export const excluirJornada = async (id: number) => { await httpClient.delete(`${BASE}/schedules/${id}`); };
export const atribuirJornada = async (code: number, jornada: number | null) => { await httpClient.put(`${BASE}/employees/${code}/schedule`, { schedule_id: jornada }); };
export const importarAFD = async (nome: string, conteudo: string) =>
  unwrapObject((await httpClient.post(`${BASE}/imports`, { file_name: nome, content: conteudo })).data) as unknown as Importacao;
export const importacoes = async () => unwrapArray((await httpClient.get(`${BASE}/imports`)).data) as unknown as Importacao[];
export const resumoDoMes = async (mes: string) => unwrapObject((await httpClient.get(`${BASE}/month`, { params: { month: mes } })).data) as unknown as ResumoMes;
export const espelho = async (code: number, mes: string) =>
  unwrapObject((await httpClient.get(`${BASE}/month/${code}`, { params: { month: mes } })).data) as unknown as Espelho;
export const incluirBatida = async (code: number, em: string, motivo: string) => { await httpClient.post(`${BASE}/punches`, { employee_code: code, at: em, reason: motivo }); };
export const desconsiderarBatida = async (id: number, motivo: string) => { await httpClient.post(`${BASE}/punches/${id}/disregard`, { reason: motivo }); };
export const fechamentos = async (ano: number) => unwrapArray((await httpClient.get(`${BASE}/closings`, { params: { year: ano } })).data) as unknown as Fechamento[];
export const fecharMes = async (mes: string) => unwrapObject((await httpClient.post(`${BASE}/closings`, { month: mes })).data) as unknown as Fechamento;
export const fechamento = async (id: number) => unwrapObject((await httpClient.get(`${BASE}/closings/${id}`)).data) as unknown as Fechamento;
export const reabrirFechamento = async (id: number) => { await httpClient.post(`${BASE}/closings/${id}/reopen`); };
export async function csvDoFechamento(id: number): Promise<Blob> {
  const { data } = await httpClient.get(`${BASE}/closings/${id}/csv`, { responseType: 'blob' });
  return data as Blob;
}

/** Layout do arquivo de variáveis para o sistema de folha do contador. */
export type LayoutContador = {
  office_company_code: string; separator: ';' | '|' | ','; hours_format: 'DECIMAL' | 'HHMM'; with_header: boolean;
  event_overtime: string; event_hours_discount: string; event_absence: string; configured?: boolean; updated_at?: string;
};
export const layoutContador = async () => unwrapObject((await httpClient.get(`${BASE}/accountant-layout`)).data) as unknown as LayoutContador;
export const salvarLayoutContador = async (l: LayoutContador) => unwrapObject((await httpClient.put(`${BASE}/accountant-layout`, l)).data) as unknown as LayoutContador;
export async function variaveisDoFechamento(id: number): Promise<Blob> {
  const { data } = await httpClient.get(`${BASE}/closings/${id}/accountant`, { responseType: 'blob' });
  return data as Blob;
}

/** minutos → "+1:05" / "-0:30" (sinal só quando pedido). */
export const horas = (m: number, sinal = true) => {
  const s = m < 0 ? '-' : sinal ? '+' : '';
  const a = Math.abs(m);
  return `${s}${Math.floor(a / 60)}:${String(a % 60).padStart(2, '0')}`;
};

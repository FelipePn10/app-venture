import { httpClient, unwrapArray, unwrapObject } from '@/services/fiscalShared';

/** Folha do mês → contas a pagar. Valores trafegam como texto (decimal do backend). */
const BASE = '/api/employee-rh/payroll';

export type TipoFolha = 'LIQUIDO' | 'FGTS' | 'INSS' | 'IRRF' | 'OUTRO';
export const TIPOS_GUIA: [TipoFolha, string][] = [['FGTS', 'FGTS'], ['INSS', 'INSS (DCTFWeb)'], ['IRRF', 'IRRF'], ['OUTRO', 'Outro']];

export type PessoaDaFolha = {
  employee_id: number; employee_code: number; name: string; contract_type: string;
  cost_center_id?: number; cost_center_name?: string; has_bank_data: boolean; last_net?: string; cpf?: string;
};
export type SugestaoFolha = { competence: string; people: PessoaDaFolha[]; due_dates: Record<TipoFolha, string> };
export type LinhaFolha = {
  id?: number; kind: TipoFolha; employee_id?: number; employee_code?: number; employee_name?: string; description?: string;
  amount: string; due_date: string; cost_center_id?: number; conta_pagar_id?: number; payable_status?: string; barcode?: string;
};
export type TipoArquivoFolha = 'LIQUIDOS' | 'GUIA' | 'CNAB' | 'OUTRO';
export type ArquivoDaFolha = { arquivo_id: string; kind: TipoArquivoFolha; name?: string; payslips?: { employee_id: number; pages: number[] }[] };
export type Folha = {
  id: number; competence: string; status: 'LANCADA' | 'CANCELADA'; salary_account_id?: number; charges_account_id?: number;
  notes?: string; total: string; people: number; paid: number; created_at: string; lines?: LinhaFolha[]; files?: ArquivoDaFolha[];
  vacation_paid?: string; thirteenth_paid?: string;
};
export type NovaFolha = {
  competence: string; salary_account_id?: number; charges_account_id?: number; notes?: string; lines: LinhaFolha[]; files?: ArquivoDaFolha[];
  /** Quanto desta folha foi de férias e 13º (resumo do contador): baixa a provisão. */
  vacation_paid?: string; thirteenth_paid?: string;
};

const dia = (s?: string) => (s ? s.slice(0, 10) : '');
const linha = (l: LinhaFolha): LinhaFolha => ({ ...l, amount: String(l.amount), due_date: dia(l.due_date) });
const folha = (f: Folha): Folha => ({ ...f, total: String(f.total), competence: dia(f.competence), lines: f.lines?.map(linha),
  vacation_paid: f.vacation_paid != null ? String(f.vacation_paid) : undefined, thirteenth_paid: f.thirteenth_paid != null ? String(f.thirteenth_paid) : undefined });

export async function sugestaoDaFolha(competencia: string): Promise<SugestaoFolha> {
  const { data } = await httpClient.get(`${BASE}/suggestion`, { params: { competence: competencia } });
  const s = unwrapObject(data) as unknown as SugestaoFolha;
  return { ...s, people: (s.people ?? []).map((p) => ({ ...p, last_net: p.last_net != null ? String(p.last_net) : undefined })) };
}
export async function listarFolhas(ano: number): Promise<Folha[]> {
  const { data } = await httpClient.get(`${BASE}/`, { params: { year: ano } });
  return (unwrapArray(data) as unknown as Folha[]).map(folha);
}
export async function obterFolha(id: number): Promise<Folha> {
  const { data } = await httpClient.get(`${BASE}/${id}`);
  return folha(unwrapObject(data) as unknown as Folha);
}
export async function lancarFolha(f: NovaFolha): Promise<Folha> {
  const { data } = await httpClient.post(`${BASE}/`, {
    ...f, vacation_paid: f.vacation_paid || '0', thirteenth_paid: f.thirteenth_paid || '0',
    lines: f.lines.map((l) => ({ kind: l.kind, employee_id: l.employee_id, description: l.description || undefined, amount: l.amount, due_date: l.due_date || undefined, barcode: l.barcode || undefined })),
  });
  return folha(unwrapObject(data) as unknown as Folha);
}
/** Endereço do arquivo do contador guardado com a folha (para ver/baixar). */
export const urlArquivoDaFolha = (folha: number, arquivo: string) => `${BASE}/${folha}/files/${arquivo}`;

export async function cancelarFolha(id: number): Promise<void> {
  await httpClient.post(`${BASE}/${id}/cancel`);
}

// ── Provisão mensal de férias e 13º (migração 541) ──
const PROV = '/api/employee-rh/provisions';
export type LinhaProvisao = { employee_id: number; employee_code: number; employee_name: string; cost_center_name?: string; salary: string; vacation: string; thirteenth: string };
export type Provisao = {
  id: number; competence: string; status: 'ATIVA' | 'ESTORNADA' | ''; regime: string; charges_pct: string; vacation: string; thirteenth: string;
  people: number; created_at?: string; lines?: LinhaProvisao[]; warnings?: string[];
};
export type SaldoProvisao = { vacation: string; thirteenth: string; vacation_paid: string; thirteenth_paid: string };
const txt = (v: unknown) => (v == null ? '0' : String(v));
const provisao = (p: Provisao): Provisao => ({
  ...p, competence: dia(p.competence), vacation: txt(p.vacation), thirteenth: txt(p.thirteenth), charges_pct: txt(p.charges_pct),
  lines: p.lines?.map((l) => ({ ...l, salary: txt(l.salary), vacation: txt(l.vacation), thirteenth: txt(l.thirteenth) })),
});
export async function listarProvisoes(ano: number): Promise<{ provisions: Provisao[]; balance: SaldoProvisao }> {
  const { data } = await httpClient.get(`${PROV}/`, { params: { year: ano } });
  const o = unwrapObject(data) as unknown as { provisions?: Provisao[]; balance?: SaldoProvisao };
  const b = o.balance ?? ({} as SaldoProvisao);
  return { provisions: (o.provisions ?? []).map(provisao),
    balance: { vacation: txt(b.vacation), thirteenth: txt(b.thirteenth), vacation_paid: txt(b.vacation_paid), thirteenth_paid: txt(b.thirteenth_paid) } };
}
export async function previaProvisao(competencia: string): Promise<Provisao> {
  const { data } = await httpClient.get(`${PROV}/preview`, { params: { competence: competencia } });
  return provisao(unwrapObject(data) as unknown as Provisao);
}
export async function provisionar(competencia: string): Promise<Provisao> {
  const { data } = await httpClient.post(`${PROV}/`, { competence: competencia });
  return provisao(unwrapObject(data) as unknown as Provisao);
}
export async function obterProvisao(id: number): Promise<Provisao> {
  const { data } = await httpClient.get(`${PROV}/${id}`);
  return provisao(unwrapObject(data) as unknown as Provisao);
}
export async function estornarProvisao(id: number): Promise<void> { await httpClient.post(`${PROV}/${id}/cancel`); }

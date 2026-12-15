import { httpClient, parseStr, parseNum, parseBool, unwrapArray, unwrapObject } from '@/services/fiscalShared';

const BASE = '/api/employee';
/** "35.5000" → "35,5" para o campo de texto (só texto: sem arredondar em ponto flutuante). */
const decimalBR = (v?: string) => (v && v.includes('.') ? v.replace(/\.?0+$/, '') : v)?.replace('.', ',');
const RH = '/api/employee-rh';

export type EmployeeSituation = 'ACTIVE' | 'INACTIVE';

/** O que a pessoa faz no sistema; cada tela oferece só quem tem o papel. */
export const PAPEIS = [
  { value: 'OPERADOR', label: 'Operador', onde: 'Identifica a pessoa no chão de fábrica (crachá e PIN). O apontamento aceita qualquer funcionário ativo.' },
  { value: 'PLANEJADOR', label: 'Planejador (PCP)', onde: 'Planejador do item (Cadastro de Item › Planejamento) e filtro da cobertura do MRP.' },
  { value: 'COMPRADOR', label: 'Comprador', onde: 'Comprador do pedido de compra e comprador do item.' },
  { value: 'TECNICO', label: 'Técnico de assistência', onde: 'Técnico da ordem de serviço (VATC0300).' },
  { value: 'INSPETOR', label: 'Inspetor da qualidade', onde: 'Inspetor do lote de inspeção (VINS0300).' },
  { value: 'MANUTENTOR', label: 'Manutentor (mecânico/eletricista)', onde: 'Responsável pela manutenção da máquina (VMAQ0200).' },
  { value: 'MOTORISTA', label: 'Motorista', onde: 'Motorista da casa no romaneio e na carga (VEXP0100).' },
  { value: 'CONFERENTE', label: 'Conferente / separador', onde: 'Romaneio (VEXP0100): quem separou e quem conferiu.' },
] as const;
export type Papel = (typeof PAPEIS)[number]['value'];

export const VINCULOS = [
  ['CLT', 'CLT'], ['APRENDIZ', 'Aprendiz'], ['ESTAGIO', 'Estágio'], ['TEMPORARIO', 'Temporário'],
  ['TERCEIRO', 'Terceirizado'], ['AUTONOMO', 'Autônomo'], ['PJ', 'Pessoa jurídica'], ['SOCIO', 'Sócio'],
] as const;
export const TURNOS = [['DIURNO', 'Diurno'], ['NOTURNO', 'Noturno'], ['MISTO', 'Misto'], ['REVEZAMENTO', 'Revezamento']] as const;
export const MOTIVOS_DESLIGAMENTO = [
  ['PEDIDO_DEMISSAO', 'Pedido de demissão'], ['SEM_JUSTA_CAUSA', 'Dispensa sem justa causa'],
  ['JUSTA_CAUSA', 'Dispensa por justa causa'], ['ACORDO', 'Acordo entre as partes'], ['FIM_CONTRATO', 'Fim do contrato'],
  ['APOSENTADORIA', 'Aposentadoria'], ['FALECIMENTO', 'Falecimento'], ['OUTRO', 'Outro'],
] as const;

export interface EmployeeRole { role: string; valid_from?: string; valid_until?: string; active?: boolean }

export interface EmployeeDTO {
  /** Chave interna — é ela que o apontamento devolve em `employee_id`. */
  id?: number;
  code: number;
  name: string;
  social_name?: string;
  /** Cargo (do catálogo, ou o texto antigo até ser trocado). */
  role?: string;
  situation?: EmployeeSituation;
  participates_budget?: boolean;
  technical_assistant?: boolean;
  admission_date?: string;
  termination_date?: string;
  termination_reason?: string;
  termination_notes?: string;
  contract_type?: string;
  job_position_id?: number;
  job_position_name?: string;
  department_code?: string;
  department_name?: string;
  cost_center_id?: number;
  cost_center_code?: string;
  manager_code?: number;
  manager_name?: string;
  work_shift?: string;
  weekly_hours?: string;
  hourly_cost?: string;
  user_id?: string;
  user_email?: string;
  work_email?: string;
  work_phone?: string;
  notes?: string;
  roles?: EmployeeRole[];
  /** Crachá (único na empresa) e se há PIN cadastrado — o PIN nunca vem. */
  badge_code?: string;
  has_pin?: boolean;
}

function parseEmployee(raw: unknown): EmployeeDTO {
  const o = unwrapObject(raw);
  const roles = Array.isArray(o.roles) ? (o.roles as Record<string, unknown>[]) : [];
  const opt = (k: string) => parseStr(o, k) || undefined;
  return {
    id: parseNum(o, 'id', 'ID') || undefined,
    code: parseNum(o, 'code', 'Code'),
    name: parseStr(o, 'name', 'Name'),
    social_name: opt('social_name'),
    role: parseStr(o, 'role', 'Role'),
    situation: (parseStr(o, 'situation', 'Situation') || 'ACTIVE') as EmployeeSituation,
    participates_budget: parseBool(o, 'participates_budget', 'ParticipatesBudget'),
    technical_assistant: parseBool(o, 'technical_assistant', 'TechnicalAssistant'),
    admission_date: opt('admission_date'),
    termination_date: opt('termination_date'),
    termination_reason: opt('termination_reason'),
    termination_notes: opt('termination_notes'),
    contract_type: parseStr(o, 'contract_type') || 'CLT',
    job_position_id: parseNum(o, 'job_position_id') || undefined,
    job_position_name: opt('job_position_name'),
    department_code: opt('department_code'),
    department_name: opt('department_name'),
    cost_center_id: parseNum(o, 'cost_center_id') || undefined,
    cost_center_code: opt('cost_center_code'),
    manager_code: parseNum(o, 'manager_code') || undefined,
    manager_name: opt('manager_name'),
    work_shift: opt('work_shift'),
    weekly_hours: decimalBR(opt('weekly_hours')),
    hourly_cost: decimalBR(opt('hourly_cost')),
    user_id: opt('user_id'),
    user_email: opt('user_email'),
    work_email: opt('work_email'),
    work_phone: opt('work_phone'),
    notes: opt('notes'),
    badge_code: opt('badge_code'),
    has_pin: o.has_pin === true,
    roles: roles.map((r) => ({
      role: String(r.role ?? ''),
      valid_from: (r.valid_from as string) || undefined,
      valid_until: (r.valid_until as string) || undefined,
      active: r.active === true,
    })),
  };
}

/**
 * Corpo de gravação. Campo vazio vai como "" / 0 para LIMPAR no servidor
 * (ausente = manter); o cadastro manda sempre o formulário inteiro.
 */
function toBody(e: EmployeeDTO): Record<string, unknown> {
  return {
    code: e.code || 0,
    name: e.name,
    social_name: e.social_name ?? '',
    situation: e.situation,
    participates_budget: !!e.participates_budget,
    admission_date: e.admission_date ?? '',
    termination_date: e.termination_date ?? '',
    termination_reason: e.termination_date ? e.termination_reason ?? '' : '',
    termination_notes: e.termination_notes ?? '',
    contract_type: e.contract_type || 'CLT',
    job_position_id: e.job_position_id ?? 0,
    department_code: e.department_code ?? '',
    cost_center_id: e.cost_center_id ?? 0,
    manager_code: e.manager_code ?? 0,
    work_shift: e.work_shift ?? '',
    weekly_hours: e.weekly_hours ? e.weekly_hours.replace(',', '.') : '0',
    user_id: e.user_id ?? '',
    work_email: e.work_email ?? '',
    work_phone: e.work_phone ?? '',
    notes: e.notes ?? '',
    roles: (e.roles ?? []).map((r) => ({ role: r.role, valid_from: r.valid_from || undefined, valid_until: r.valid_until || undefined })),
  };
}

export async function listEmployees(): Promise<EmployeeDTO[]> {
  const { data } = await httpClient.get(`${BASE}/list`);
  return unwrapArray(data).map(parseEmployee);
}

/**
 * Funcionários ativos com o papel valendo hoje. Usado onde a escolha só faz
 * sentido dentro de um papel — responsável pela manutenção é manutentor,
 * técnico da OS é técnico.
 */
export async function listEmployeesByRole(role: string): Promise<EmployeeDTO[]> {
  const { data } = await httpClient.get(`${BASE}/by-role/${encodeURIComponent(role)}`);
  return unwrapArray(data).map(parseEmployee);
}
export async function getEmployee(code: number): Promise<EmployeeDTO> {
  const { data } = await httpClient.get(`${BASE}/${code}`);
  return parseEmployee(data);
}
/** O funcionário do usuário logado; `null` quando o login não está ligado a ninguém. */
export async function getMyEmployee(): Promise<EmployeeDTO | null> {
  try {
    const { data } = await httpClient.get(`${BASE}/me`);
    return parseEmployee(data);
  } catch (e) {
    if ((e as { response?: { status?: number } })?.response?.status === 404) return null;
    throw e;
  }
}
export async function createEmployee(dto: EmployeeDTO): Promise<EmployeeDTO> {
  const { data } = await httpClient.post(`${BASE}/create`, toBody(dto));
  return parseEmployee(data);
}
export async function updateEmployee(dto: EmployeeDTO): Promise<EmployeeDTO> {
  const { data } = await httpClient.put(`${BASE}/update`, toBody(dto));
  return parseEmployee(data);
}
export async function deactivateEmployee(code: number): Promise<void> {
  await httpClient.delete(`${BASE}/${code}/deactivate`);
}

export interface AssignmentChange {
  changed_at: string; changed_by_email?: string; contract_type?: string; job_position_name?: string;
  department_name?: string; cost_center_code?: string; manager_name?: string; hourly_cost?: string; situation?: string;
}
export async function getEmployeeHistory(code: number): Promise<AssignmentChange[]> {
  const { data } = await httpClient.get(`${BASE}/${code}/history`);
  return (Array.isArray(data) ? data : []) as AssignmentChange[];
}

export interface CompanyUser { user_id: string; name: string; email: string; active: boolean; employee_code?: number; employee_name?: string }
export async function listCompanyUsers(): Promise<CompanyUser[]> {
  const { data } = await httpClient.get(`${BASE}/users`);
  return (Array.isArray(data) ? data : []) as CompanyUser[];
}

// ── Chão de fábrica: crachá, PIN, habilitações e regras ──
export type PoliticaHabilitacao = 'NONE' | 'WARN' | 'BLOCK';
export interface ShopFloorSettings { require_pin: boolean; qualification_policy: PoliticaHabilitacao }
export async function getShopFloorSettings(): Promise<ShopFloorSettings> {
  const { data } = await httpClient.get(`${BASE}/shop-floor/settings`);
  return data as ShopFloorSettings;
}
export async function saveShopFloorSettings(s: ShopFloorSettings): Promise<ShopFloorSettings> {
  const { data } = await httpClient.put(`${BASE}/shop-floor/settings`, s);
  return data as ShopFloorSettings;
}
export async function setEmployeeBadge(code: number, badge: string): Promise<void> {
  await httpClient.put(`${BASE}/${code}/badge`, { badge });
}
/** PIN vazio apaga o PIN. */
export async function setEmployeePin(code: number, pin: string): Promise<void> {
  await httpClient.put(`${BASE}/${code}/pin`, { pin });
}

export interface QualificationTarget { id: number; code: string; name: string }
export interface Qualification {
  id?: number; code: string; name: string; description?: string; validity_months?: number; active: boolean;
  operations: QualificationTarget[]; machines: QualificationTarget[];
}
export async function listQualifications(): Promise<Qualification[]> {
  const { data } = await httpClient.get(`${BASE}/qualifications`);
  return (Array.isArray(data) ? data : []) as Qualification[];
}
export async function saveQualification(q: Qualification): Promise<Qualification> {
  const body = { code: q.code, name: q.name, description: q.description ?? '', validity_months: q.validity_months || null, active: q.active,
    operation_ids: q.operations.map((o) => o.id), machine_ids: q.machines.map((m) => m.id) };
  const { data } = q.id ? await httpClient.put(`${BASE}/qualifications/${q.id}`, body) : await httpClient.post(`${BASE}/qualifications`, body);
  return data as Qualification;
}
export async function deleteQualification(id: number): Promise<void> {
  await httpClient.delete(`${BASE}/qualifications/${id}`);
}
export interface EmployeeQualification {
  id?: number; qualification_id: number; qualification_code?: string; qualification_name?: string;
  obtained_on: string; valid_until?: string; notes?: string; valid?: boolean;
}
export async function listEmployeeQualifications(code: number): Promise<EmployeeQualification[]> {
  const { data } = await httpClient.get(`${BASE}/${code}/qualifications`);
  return (Array.isArray(data) ? data : []) as EmployeeQualification[];
}
/** Conceder de novo a mesma habilitação renova as datas. Validade vazia = a do catálogo. */
export async function grantQualification(code: number, g: EmployeeQualification): Promise<void> {
  await httpClient.post(`${BASE}/${code}/qualifications`, { qualification_id: g.qualification_id, obtained_on: g.obtained_on, valid_until: g.valid_until ?? '', notes: g.notes ?? '' });
}
export async function revokeQualification(code: number, id: number): Promise<void> {
  await httpClient.delete(`${BASE}/${code}/qualifications/${id}`);
}

// ── Desligamento assistido ──
export interface Pendencia { kind: string; label: string; required_role?: string; needs_login?: boolean; return_only?: boolean; count: number; samples: string[] }
/** O que está com o funcionário em aberto (só os tipos com alguma coisa). */
export async function listPendencias(code: number): Promise<Pendencia[]> {
  const { data } = await httpClient.get(`${BASE}/${code}/pendencies`);
  return (Array.isArray(data) ? data : []) as Pendencia[];
}
/** Passa as pendências escolhidas (vazio = todas) para outro funcionário. */
export async function transferirPendencias(code: number, toCode: number, kinds: string[]): Promise<Record<string, number>> {
  const { data } = await httpClient.post(`${BASE}/${code}/handover`, { to_code: toCode, kinds });
  return ((data as { moved?: Record<string, number> })?.moved ?? {});
}

// ── Foto ──
/** A foto do funcionário (null quando não há: a API responde 204). */
export async function getFoto(code: number): Promise<Blob | null> {
  const r = await httpClient.get(`${BASE}/${code}/photo`, { responseType: 'blob' });
  return r.status === 204 || !(r.data as Blob)?.size ? null : (r.data as Blob);
}
export async function salvarFoto(code: number, foto: Blob): Promise<void> {
  await httpClient.put(`${BASE}/${code}/photo`, foto, { headers: { 'Content-Type': foto.type || 'image/jpeg' } });
}
export async function apagarFoto(code: number): Promise<void> {
  await httpClient.delete(`${BASE}/${code}/photo`);
}
/** Reduz a imagem para caber em 256×256 (JPEG): o servidor aceita até 256 KB. */
export async function reduzirFoto(arquivo: File, lado = 256): Promise<Blob> {
  const bmp = await createImageBitmap(arquivo);
  const escala = Math.min(1, lado / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bmp.width * escala);
  canvas.height = Math.round(bmp.height * escala);
  canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close();
  return new Promise((ok, falha) => canvas.toBlob((b) => (b ? ok(b) : falha(new Error('Não foi possível ler a imagem.'))), 'image/jpeg', 0.85));
}

// ── EPI (NR-6), ferramentas em posse, treinamentos e matriz ──
/** Datas do servidor chegam como "2026-11-01T00:00:00Z": a data é o começo da string. */
const dia = (v: unknown): string | undefined => (typeof v === 'string' && v ? v.slice(0, 10) : undefined);
const lista = <T>(data: unknown): T[] => (Array.isArray(data) ? data : []) as T[];

/** item_code é o código comercial: a API traduz para o código interno. */
export interface EpiItem { id?: number; item_code: string; item_name?: string; ca_number: string; ca_valid_until?: string; replace_days?: number; notes?: string; active: boolean }
export async function listEpiItems(): Promise<EpiItem[]> {
  const { data } = await httpClient.get(`${BASE}/epi-items`);
  return lista<EpiItem>(data).map((e) => ({ ...e, ca_valid_until: dia(e.ca_valid_until) }));
}
export async function saveEpiItem(e: EpiItem): Promise<void> {
  const body = { item_code: e.item_code, ca_number: e.ca_number, ca_valid_until: e.ca_valid_until || null, replace_days: e.replace_days || null, notes: e.notes ?? '', active: e.active };
  if (e.id) await httpClient.put(`${BASE}/epi-items/${e.id}`, body); else await httpClient.post(`${BASE}/epi-items`, body);
}

export interface EpiEntrega {
  id: number; employee_id: number; employee_name: string; epi_item_id: number; item_code: string; item_name: string; quantity: string;
  ca_number: string; delivered_on: string; replace_by?: string; warehouse_id: number; warehouse_name?: string; lot?: string; returned_on?: string; return_reason?: string; returned_to_stock: boolean; notes: string;
  signed_at?: string; signature_method?: string; signature_code?: string;
}
const entrega = (d: EpiEntrega): EpiEntrega => ({ ...d, quantity: String(d.quantity), delivered_on: dia(d.delivered_on) ?? '', replace_by: dia(d.replace_by), returned_on: dia(d.returned_on) });
export async function listEntregasEpi(code: number): Promise<EpiEntrega[]> {
  const { data } = await httpClient.get(`${BASE}/${code}/epi`);
  return lista<EpiEntrega>(data).map(entrega);
}
export async function listTrocasVencidas(): Promise<EpiEntrega[]> {
  const { data } = await httpClient.get(`${BASE}/epi-overdue`);
  return lista<EpiEntrega>(data).map(entrega);
}
/** Sem almoxarifado: o sistema tira do almoxarifado de estoque do item ou do de maior saldo livre. */
export async function entregarEpi(code: number, e: { epi_item_id: number; quantity: string; lot?: string; delivered_on: string; notes?: string }): Promise<EpiEntrega> {
  const { data } = await httpClient.post(`${BASE}/${code}/epi`, { ...e, lot: e.lot || null, notes: e.notes ?? '' });
  return entrega(data as EpiEntrega);
}
/** O funcionário confirma o recebimento com o PIN do crachá (NR-6: registro eletrônico). */
export async function assinarEpi(id: number, pin: string): Promise<EpiEntrega> {
  const { data } = await httpClient.post(`${BASE}/epi-deliveries/${id}/sign`, { pin });
  return entrega(data as EpiEntrega);
}

/** Holerites da pessoa: páginas dela no PDF de cada folha importada. */
export type Holerite = { run_id: number; competence: string; run_status: string; pages: number[] };
export async function listHolerites(code: number): Promise<Holerite[]> {
  const { data } = await httpClient.get(`${RH}/${code}/payslips`);
  return lista<Holerite>(data);
}
export async function baixarHolerite(code: number, run: number): Promise<Blob> {
  const { data } = await httpClient.get(`${RH}/${code}/payslips/${run}`, { responseType: 'blob' });
  return data as Blob;
}
export const MOTIVOS_DEVOLUCAO_EPI: [string, string][] = [['TROCA', 'Troca'], ['DANIFICADO', 'Danificado'], ['DESLIGAMENTO', 'Desligamento'], ['OUTRO', 'Outro']];
export async function devolverEpi(id: number, d: { returned_on: string; reason: string; to_stock: boolean }): Promise<void> {
  await httpClient.post(`${BASE}/epi-deliveries/${id}/return`, d);
}

export interface PosseFerramenta {
  id: number; tool_serial_id: number; tool_code: number; tool_name: string; serial_number: string; employee_name?: string;
  checked_out_at?: string; due_back_on?: string; returned_at?: string; return_notes?: string; notes?: string;
}
export async function listFerramentasDisponiveis(): Promise<PosseFerramenta[]> {
  const { data } = await httpClient.get(`${BASE}/tools-available`);
  return lista<PosseFerramenta>(data);
}
export async function listPosseFerramentas(code: number): Promise<PosseFerramenta[]> {
  const { data } = await httpClient.get(`${BASE}/${code}/tools`);
  return lista<PosseFerramenta>(data).map((c) => ({ ...c, due_back_on: dia(c.due_back_on) }));
}
export async function retirarFerramenta(code: number, r: { tool_serial_id: number; due_back_on?: string; notes?: string }): Promise<void> {
  await httpClient.post(`${BASE}/${code}/tools`, { ...r, due_back_on: r.due_back_on || null, notes: r.notes ?? '' });
}
export async function devolverFerramenta(id: number, notes = ''): Promise<void> {
  await httpClient.post(`${BASE}/tool-custody/${id}/return`, { notes });
}

export interface Curso { id?: number; code: string; name: string; workload_hours?: string; validity_months?: number; qualification_id?: number; qualification_name?: string; active: boolean }
export async function listCursos(): Promise<Curso[]> {
  const { data } = await httpClient.get(`${BASE}/training-courses`);
  return lista<Curso>(data).map((c) => ({ ...c, workload_hours: c.workload_hours != null ? String(c.workload_hours) : undefined }));
}
export async function saveCurso(c: Curso): Promise<void> {
  const body = { code: c.code, name: c.name, workload_hours: c.workload_hours || null, validity_months: c.validity_months || null, qualification_id: c.qualification_id || null, active: c.active };
  if (c.id) await httpClient.put(`${BASE}/training-courses/${c.id}`, body); else await httpClient.post(`${BASE}/training-courses`, body);
}
export interface Treinamento { id: number; course_id: number; course_code: string; course_name: string; completed_on: string; valid_until?: string; instructor: string; notes: string; certificate_file_id?: string; certificate_name?: string }
export async function listTreinamentos(code: number): Promise<Treinamento[]> {
  const { data } = await httpClient.get(`${BASE}/${code}/trainings`);
  return lista<Treinamento>(data).map((r) => ({ ...r, completed_on: dia(r.completed_on) ?? '', valid_until: dia(r.valid_until) }));
}
/** Validade vazia = a do curso. Curso ligado a habilitação a concede/renova. */
export async function registrarTreinamento(code: number, r: { course_id: number; completed_on: string; valid_until?: string; instructor?: string; notes?: string; certificate_file_id?: string }): Promise<void> {
  await httpClient.post(`${BASE}/${code}/trainings`, { ...r, valid_until: r.valid_until || null, instructor: r.instructor ?? '', notes: r.notes ?? '', certificate_file_id: r.certificate_file_id ?? null });
}
/** Anexa, troca ou tira (sem id) o certificado do treinamento. */
export async function definirCertificado(code: number, treinamento: number, arquivo?: string): Promise<void> {
  await httpClient.put(`${BASE}/${code}/trainings/${treinamento}/certificate`, { certificate_file_id: arquivo ?? null });
}
export const urlCertificado = (code: number, treinamento: number) => `${BASE}/${code}/trainings/${treinamento}/certificate`;

export type SituacaoCompetencia = 'VALIDA' | 'VENCENDO' | 'VENCIDA' | 'FALTA';
export interface MatrizCompetencias {
  qualifications: { id: number; code: string; name: string }[];
  required: number[];
  rows: { employee_id: number; employee_code: number; employee_name: string; cells: { qualification_id: number; valid_until?: string; status: SituacaoCompetencia; required: boolean }[] }[];
}
export async function matrizCompetencias(setor = ''): Promise<MatrizCompetencias> {
  const { data } = await httpClient.get(`${BASE}/competency-matrix`, { params: setor ? { department: setor } : {} });
  const m = data as MatrizCompetencias;
  return { qualifications: m?.qualifications ?? [], required: m?.required ?? [], rows: (m?.rows ?? []).map((r) => ({ ...r, cells: (r.cells ?? []).map((c) => ({ ...c, valid_until: dia(c.valid_until) })) })) };
}
export async function exigenciasDoSetor(setor: string, ids: number[]): Promise<void> {
  await httpClient.put(`${BASE}/departments/${encodeURIComponent(setor)}/qualifications`, { qualification_ids: ids });
}

// ── Cargos ──
export interface JobPosition { id?: number; code: string; name: string; cbo?: string; description?: string; active: boolean }
export async function listJobPositions(): Promise<JobPosition[]> {
  const { data } = await httpClient.get(`${BASE}/job-positions`);
  return (Array.isArray(data) ? data : []) as JobPosition[];
}
export async function saveJobPosition(j: JobPosition): Promise<JobPosition> {
  const { data } = j.id
    ? await httpClient.put(`${BASE}/job-positions/${j.id}`, j)
    : await httpClient.post(`${BASE}/job-positions`, j);
  return data as JobPosition;
}
export async function deleteJobPosition(id: number): Promise<void> {
  await httpClient.delete(`${BASE}/job-positions/${id}`);
}

// ── Dados pessoais e dependentes (módulo Recursos humanos) ──
export interface PersonalData {
  cpf: string; rg: string; rg_issuer: string; rg_uf: string; rg_issue_date: string; birth_date: string;
  gender: string; marital_status: string; nationality: string; birth_city: string; birth_uf: string;
  mother_name: string; father_name: string; pis: string; ctps_number: string; ctps_series: string; ctps_uf: string;
  voter_title: string; military_certificate: string; cnh_number: string; cnh_category: string; cnh_expiry: string;
  education_level: string; race: string; has_disability: boolean; disability_notes: string;
  zip_code: string; street: string; street_number: string; complement: string; district: string; city: string; uf: string;
  personal_email: string; personal_phone: string; emergency_name: string; emergency_phone: string;
  salary: string; salary_type: string; bank_code: string; bank_agency: string; bank_account: string;
  bank_account_type: string; pix_key: string; payroll_registration: string; updated_at?: string;
  /** Estrangeiro: sigla do país (cadastro de países), passaporte, RNM e chegada ao Brasil. */
  nationality_country: string; birth_country: string; passport: string; rnm: string; arrival_date: string;
  /** Calculado pelo servidor (salário ÷ horas do mês pela jornada); só leitura. */
  hourly_cost: string;
}
export const EMPTY_PERSONAL: PersonalData = {
  cpf: '', rg: '', rg_issuer: '', rg_uf: '', rg_issue_date: '', birth_date: '', gender: '', marital_status: '',
  nationality: '', birth_city: '', birth_uf: '', mother_name: '', father_name: '', pis: '', ctps_number: '',
  ctps_series: '', ctps_uf: '', voter_title: '', military_certificate: '', cnh_number: '', cnh_category: '',
  cnh_expiry: '', education_level: '', race: '', has_disability: false, disability_notes: '', zip_code: '',
  street: '', street_number: '', complement: '', district: '', city: '', uf: '', personal_email: '',
  personal_phone: '', emergency_name: '', emergency_phone: '', salary: '', salary_type: '', bank_code: '',
  bank_agency: '', bank_account: '', bank_account_type: '', pix_key: '', payroll_registration: '',
  nationality_country: '', birth_country: '', passport: '', rnm: '', arrival_date: '', hourly_cost: '',
};
export async function getPersonalData(code: number): Promise<PersonalData> {
  const { data } = await httpClient.get(`${RH}/${code}/personal`);
  const o = (data ?? {}) as Record<string, unknown>;
  const out = { ...EMPTY_PERSONAL } as Record<string, unknown>;
  for (const k of Object.keys(EMPTY_PERSONAL)) if (o[k] !== undefined && o[k] !== null) out[k] = k === 'has_disability' ? o[k] === true : String(o[k]);
  if (o.updated_at) out.updated_at = String(o.updated_at);
  // Salário na tela em pt-BR (4321,50); o servidor manda 4321.5.
  if (out.salary) out.salary = Number(out.salary).toFixed(2).replace('.', ',');
  return out as unknown as PersonalData;
}
/** "4.321,50", "4321,5" ou "4321.50" → "4321.50" (com vírgula, o ponto é milhar). */
export const decimalDoBR = (v: string): string => {
  const t = v.trim().replace(/\s|R\$/g, '');
  return t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t;
};
export async function savePersonalData(code: number, p: PersonalData): Promise<PersonalData> {
  const body: Record<string, unknown> = { ...p, salary: p.salary ? decimalDoBR(p.salary) : null };
  delete body.updated_at;
  delete body.hourly_cost;
  await httpClient.put(`${RH}/${code}/personal`, body);
  return getPersonalData(code);
}

export interface Dependent {
  id?: number; name: string; relationship: string; birth_date: string; cpf: string;
  income_tax: boolean; family_allowance: boolean; health_plan: boolean;
}
export async function listDependents(code: number): Promise<Dependent[]> {
  const { data } = await httpClient.get(`${RH}/${code}/dependents`);
  return (Array.isArray(data) ? data : []) as Dependent[];
}
export async function saveDependent(code: number, d: Dependent): Promise<Dependent> {
  const { data } = d.id
    ? await httpClient.put(`${RH}/${code}/dependents/${d.id}`, d)
    : await httpClient.post(`${RH}/${code}/dependents`, d);
  return data as Dependent;
}
export async function deleteDependent(code: number, id: number): Promise<void> {
  await httpClient.delete(`${RH}/${code}/dependents/${id}`);
}

// ── Contatos e funções do funcionário (era a rotina genérica VAPS0400) ──
export interface EmployeeContact { contact_type: 'PHONE' | 'EMAIL'; value: string; is_primary: boolean }
export interface EmployeeFunction { function_name: string; cost_center_id?: number; is_supervisor: boolean; is_manager: boolean }
export interface EmployeeProfile { contacts: EmployeeContact[]; functions: EmployeeFunction[] }
/** Sem funcionário na empresa o backend responde 404: vale o perfil vazio. */
export async function getEmployeeProfile(employeeId: number): Promise<EmployeeProfile> {
  try {
    const { data } = await httpClient.get(`/api/aps/employees/${employeeId}/sequencing-profile`);
    const o = (data ?? {}) as Record<string, unknown>;
    const arr = (v: unknown) => (Array.isArray(v) ? (v as Record<string, unknown>[]) : []);
    return {
      contacts: arr(o.contacts).map((c) => ({ contact_type: c.contact_type === 'EMAIL' ? 'EMAIL' : 'PHONE', value: String(c.value ?? ''), is_primary: c.is_primary === true })),
      functions: arr(o.functions).map((f) => ({ function_name: String(f.function_name ?? ''), cost_center_id: Number(f.cost_center_id) || undefined, is_supervisor: f.is_supervisor === true, is_manager: f.is_manager === true })),
    };
  } catch (e) {
    if ((e as { response?: { status?: number } })?.response?.status === 404) return { contacts: [], functions: [] };
    throw e;
  }
}
export async function saveEmployeeProfile(employeeId: number, p: EmployeeProfile): Promise<void> {
  await httpClient.put(`/api/aps/employees/${employeeId}/sequencing-profile`, {
    contacts: p.contacts.map((c) => ({ ...c, value: c.value.trim() })),
    functions: p.functions.map((f) => ({ ...f, function_name: f.function_name.trim(), cost_center_id: f.cost_center_id ?? null })),
  });
}

/** Desligado (ou com saída marcada) que ainda tem pendências: o RH acompanha até passar tudo. */
export interface DesligadoComPendencia { code: number; name: string; termination_date: string; scheduled: boolean; total: number; pendencies: Pendencia[] }
export async function listDesligadosComPendencias(): Promise<DesligadoComPendencia[]> {
  const { data } = await httpClient.get(`${BASE}/leavers/pending`);
  return lista<DesligadoComPendencia>(data).map((d) => ({ ...d, pendencies: d.pendencies ?? [] }));
}

// ── Ausências, ASO, equipe do posto e encargos (migração 539) ──

export const TIPOS_AUSENCIA: [string, string][] = [
  ['FERIAS', 'Férias'], ['ATESTADO', 'Atestado médico'], ['LICENCA_MATERNIDADE', 'Licença-maternidade'], ['LICENCA_PATERNIDADE', 'Licença-paternidade'],
  ['AFASTAMENTO_INSS', 'Afastamento (INSS)'], ['ACIDENTE_TRABALHO', 'Acidente de trabalho'], ['FALTA', 'Falta'], ['FOLGA', 'Folga / compensação'], ['OUTRO', 'Outro'],
];
export const TIPOS_ASO: [string, string][] = [
  ['ADMISSIONAL', 'Admissional'], ['PERIODICO', 'Periódico'], ['RETORNO', 'Retorno ao trabalho'], ['MUDANCA_FUNCAO', 'Mudança de função'],
  ['DEMISSIONAL', 'Demissional'], ['MONITORACAO', 'Monitoração pontual'],
];
export const RESULTADOS_ASO: [string, string][] = [['APTO', 'Apto'], ['APTO_RESTRICAO', 'Apto com restrição'], ['INAPTO', 'Inapto']];

export interface Ausencia {
  id: number; kind: string; starts_on: string; ends_on: string; notes: string; arquivo_id?: string; file_name?: string; days: number; employee_code?: number; employee_name?: string;
  /** Férias: início do período aquisitivo de que saem. */
  acquisition_start?: string;
  /** Aviso da gravação (ex.: dias pagos em dobro). */
  warning?: string;
  /** Quem aprova em nome da pessoa durante a ausência. */
  approval_substitute_name?: string;
}

/** Período aquisitivo de férias (CLT art. 130/134/137): direito, partes, saldo e prazo para gozo. */
export interface PeriodoAquisitivo {
  start: string; end: string; limit: string; absences: number; right: number; fractions: number[]; used: number; balance: number;
  status: 'EM_AQUISICAO' | 'A_GOZAR' | 'VENCENDO' | 'VENCIDO' | 'QUITADO';
}
export const SITUACAO_PERIODO: Record<PeriodoAquisitivo['status'], string> = {
  EM_AQUISICAO: 'Em aquisição', A_GOZAR: 'A gozar', VENCENDO: 'Prazo terminando', VENCIDO: 'Prazo vencido (dobra)', QUITADO: 'Quitado',
};
export async function periodosAquisitivos(code: number): Promise<PeriodoAquisitivo[]> {
  const { data } = await httpClient.get(`${RH}/${code}/vacation-periods`);
  return lista<PeriodoAquisitivo>(data).map((p) => ({ ...p, start: dia(p.start) ?? '', end: dia(p.end) ?? '', limit: dia(p.limit) ?? '', fractions: p.fractions ?? [] }));
}
export interface ExameASO {
  id: number; kind: string; exam_date: string; valid_until?: string; result: string; restrictions: string; physician: string; crm: string; notes: string;
  arquivo_id?: string; file_name?: string; status?: 'EM_DIA' | 'VENCE_EM_30' | 'VENCIDO' | 'SEM_ASO' | ''; employee_code?: number; employee_name?: string
}
const ausencia = (a: Ausencia): Ausencia => ({ ...a, starts_on: dia(a.starts_on) ?? '', ends_on: dia(a.ends_on) ?? '', acquisition_start: dia(a.acquisition_start) });
const exame = (x: ExameASO): ExameASO => ({ ...x, exam_date: dia(x.exam_date) ?? '', valid_until: dia(x.valid_until) });

export async function listAusencias(code: number): Promise<Ausencia[]> {
  const { data } = await httpClient.get(`${RH}/${code}/absences`);
  return lista<Ausencia>(data).map(ausencia);
}
export async function ausentesNoPeriodo(from: string, to: string): Promise<Ausencia[]> {
  const { data } = await httpClient.get(`${RH}/health/absences`, { params: { from, to } });
  return lista<Ausencia>(data).map(ausencia);
}
export async function lancarAusencia(code: number, a: {
  kind: string; starts_on: string; ends_on: string; notes: string; arquivo_id?: string; acquisition_start?: string; approval_substitute_code?: number;
}): Promise<Ausencia> {
  const { data } = await httpClient.post(`${RH}/${code}/absences`, { ...a, arquivo_id: a.arquivo_id ?? null, approval_substitute_code: a.approval_substitute_code ?? null });
  return ausencia(data as Ausencia);
}
/** O que a ausência mexe na fábrica: máquinas paradas por falta de operador e operações já programadas nelas. */
export interface EfeitoDaAusencia {
  work_centers: { name: string; days: { date: string; machines: string[] }[] }[];
  operations: { order_number: string; operation: string; machine: string; scheduled_start: string }[];
}
export async function efeitoDaAusencia(code: number, from: string, to: string): Promise<EfeitoDaAusencia> {
  const { data } = await httpClient.get(`${RH}/${code}/absences/impact`, { params: { from, to } });
  const o = (data ?? {}) as Partial<EfeitoDaAusencia>;
  return { work_centers: (o.work_centers ?? []).map((c) => ({ ...c, days: c.days ?? [] })), operations: o.operations ?? [] };
}
export async function apagarAusencia(code: number, id: number): Promise<void> { await httpClient.delete(`${RH}/${code}/absences/${id}`); }
export const urlArquivoAusencia = (code: number, id: number) => `${RH}/${code}/absences/${id}/file`;

export async function listExames(code: number): Promise<ExameASO[]> {
  const { data } = await httpClient.get(`${RH}/${code}/exams`);
  return lista<ExameASO>(data).map(exame);
}
export async function examesAVencer(): Promise<ExameASO[]> {
  const { data } = await httpClient.get(`${RH}/health/exams-due`);
  return lista<ExameASO>(data).map(exame);
}
export async function registrarExame(code: number, x: { kind: string; exam_date: string; valid_until?: string; result: string; restrictions: string; physician: string; crm: string; notes: string; arquivo_id?: string }): Promise<void> {
  await httpClient.post(`${RH}/${code}/exams`, { ...x, valid_until: x.valid_until || null, arquivo_id: x.arquivo_id ?? null });
}
export async function apagarExame(code: number, id: number): Promise<void> { await httpClient.delete(`${RH}/${code}/exams/${id}`); }
export const urlArquivoExame = (code: number, id: number) => `${RH}/${code}/exams/${id}/file`;

export interface EquipePosto {
  machine_type_id: number; operators_per_machine: string; machines: number; configured: boolean;
  operators: { employee_id: number; code: number; name: string; absent_kind?: string }[];
}
export async function getEquipePosto(typeCode: number, on?: string): Promise<EquipePosto> {
  const { data } = await httpClient.get(`/api/machine/types/${typeCode}/crew`, { params: on ? { on } : {} });
  const o = (data ?? {}) as EquipePosto;
  return { ...o, operators_per_machine: decimalBR(String(o.operators_per_machine ?? '1')) ?? '1', operators: lista(o.operators) };
}
/** operatorsPerMachine null apaga a equipe: o posto deixa de depender de gente. */
export async function salvarEquipePosto(typeCode: number, operatorsPerMachine: string | null, employeeIds: number[]): Promise<void> {
  await httpClient.put(`/api/machine/types/${typeCode}/crew`, { operators_per_machine: operatorsPerMachine, employee_ids: employeeIds });
}

export interface Encargos { pct: string; origin: string; months: number; cost: string; salaries: string; regime: string; manual_pct?: string }
export async function getEncargos(): Promise<Encargos> {
  const { data } = await httpClient.get(`${RH}/health/labor-charges`);
  const o = (data ?? {}) as Record<string, unknown>;
  return { pct: String(o.pct ?? '0'), origin: String(o.origin ?? ''), months: Number(o.months ?? 0), cost: String(o.cost ?? '0'), salaries: String(o.salaries ?? '0'),
    regime: String(o.regime ?? 'REAL'), manual_pct: o.manual_pct == null ? undefined : String(o.manual_pct) };
}
/** O regime vem do Cadastro de Empresa (VEMP0100); aqui só o ajuste do RH. */
export async function salvarEncargos(manualPct: string): Promise<Encargos> {
  await httpClient.put(`${RH}/health/labor-charges`, { manual_pct: manualPct.trim() ? manualPct.replace(',', '.') : null });
  return getEncargos();
}
export const REGIMES_ENCARGOS: [string, string][] = [['SIMPLES', 'Simples Nacional'], ['PRESUMIDO', 'Lucro Presumido'], ['REAL', 'Lucro Real']];
export const origemEncargos = (e: Encargos): string =>
  e.origin === 'AJUSTE_RH' ? 'ajustado pelo RH'
    : e.origin === 'FOLHA' ? `apurado de ${e.months} folha(s) lançada(s)${e.months < 12 ? ' + provisão de férias e 13º' : ''}`
      : `padrão do ${REGIMES_ENCARGOS.find(([k]) => `PADRAO_${k}` === e.origin)?.[1] ?? 'regime'} (sem folha lançada ainda)`;

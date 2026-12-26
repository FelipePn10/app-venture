import { limparDocumento } from "@/utils/validation";
import { httpClient, parseStr, parseNum, parseBool, currentUserId, unwrapArray, unwrapObject, type Obj } from '@/services/fiscalShared';
import { downloadBlob } from '@/services/fileDownload';

const BASE = '/api/suppliers';
const SUPPORT = `${BASE}/support`;

/**
 * Cadastro de Fornecedor (Fornecedores / Transportadoras) — `/api/suppliers`.
 * Reaproveita condição de pagamento / transportadora / região do módulo de Cliente.
 * Cobre entidade + pastas (endereços/telefones/emails/vencimentos/contatos/empresas),
 * apoios (tipos de fornecedor/contato), parâmetros por empresa, consulta SEFAZ e o
 * provider de defaults consumido pelo Pedido de Compra.
 */
export type PersonType = 'JURIDICA' | 'FISICA';
export const PERSON_TYPES: PersonType[] = ['JURIDICA', 'FISICA'];

export type DocumentType = 'CNPJ' | 'CPF' | 'ESTRANGEIRO' | 'ISENTO';
export const DOCUMENT_TYPES: DocumentType[] = ['CNPJ', 'CPF', 'ESTRANGEIRO', 'ISENTO'];

export type FreightType = 'CIF' | 'DAF' | 'FOB' | 'SEM_FRETE' | 'CONVENIO' | 'RETIRA' | 'CORTESIA' | 'TERCEIROS';
export const FREIGHT_TYPES: FreightType[] = ['CIF', 'DAF', 'FOB', 'SEM_FRETE', 'CONVENIO', 'RETIRA', 'CORTESIA', 'TERCEIROS'];

export type IcmsContributor = 'CONTRIBUINTE' | 'NAO_CONTRIBUINTE' | 'ISENTO';
export const ICMS_CONTRIBUTORS: IcmsContributor[] = ['CONTRIBUINTE', 'NAO_CONTRIBUINTE', 'ISENTO'];

export type ViticolaObligation = 'NUNCA' | 'AS_VEZES' | 'SEMPRE';
export const VITICOLA: ViticolaObligation[] = ['NUNCA', 'AS_VEZES', 'SEMPRE'];

export type TrackingPlatform = 'SSW' | 'FRETEWEB' | 'ENGLOBA_SISTEMAS' | 'NENHUM';
export const TRACKING_PLATFORMS: TrackingPlatform[] = ['SSW', 'FRETEWEB', 'ENGLOBA_SISTEMAS', 'NENHUM'];

export type SupplierKind = 'NORMAL' | 'TRANSPORTADORA' | 'TRANSP_REDESP' | 'REDESPACHO';
export const SUPPLIER_KINDS: SupplierKind[] = ['NORMAL', 'TRANSPORTADORA', 'TRANSP_REDESP', 'REDESPACHO'];

export interface SupplierDTO {
  id?: number;
  code?: number;
  name: string;
  trade_name?: string;
  person_type: PersonType;
  document_type: DocumentType;
  document_number: string;
  state_registration?: string;
  municipal_registration?: string;
  supplier_type_code?: number;
  freight_type: FreightType;
  icms_contributor: IcmsContributor;
  is_representative?: boolean;
  is_customer?: boolean;
  is_mei?: boolean;
  is_active?: boolean;
  viticola_obligation?: ViticolaObligation;
  tracking_platform?: TrackingPlatform;
  corporate_code?: number;
  gln_code?: string;
  agriculture_ministry_registration?: string;
  homologated?: boolean;
  billing_receipt_status?: string;
  last_sefaz_query?: string;
  register_date?: string;
  payment_condition_id?: number;
  carrier_id?: number;
  region_id?: number;
  created_by?: string;
  /** SIMPLES | MEI | NORMAL; vazio mantém o gravado. MEI acompanha o regime. */
  tax_regime?: string;
  /** Forma que o título do fornecedor herda quando a nota não informa. */
  default_payment_method?: string;
  blocked?: boolean;
  block_reason?: string;
  /** TUDO | PEDIDO | RECEBIMENTO | PAGAMENTO */
  block_scope?: string;
  /** Situação na Receita na última consulta (ATIVA, BAIXADA, INAPTA…). */
  registration_status?: string;
  registration_checked_at?: string;
}

export interface SupplierTypeDTO {
  id?: number;
  code?: number;
  description: string;
  kind: SupplierKind;
}

export interface ContactTypeDTO {
  id?: number;
  code?: number;
  description: string;
}

export interface EnterpriseLinkDTO {
  id?: number;
  supplier_code?: number;
  enterprise_code: number;
  /** Código contábil do plano de contas (ex.: 2.1.01). */
  financial_account?: string;
  ipi?: boolean;
  default_invoice_type_id?: number;
  purchase_price_table_id?: number;
}

export interface SupplierParametersDTO {
  enterprise_code: number;
  default_financial_account?: string;
  unique_item_code_per_supplier?: boolean;
  requires_financial_account?: boolean;
  purchase_supplier_type_id?: number;
  copy_obs_to_purchase_order?: boolean;
  copy_obs_to_entry_invoice?: boolean;
  homologation_default?: boolean;
  use_stock_uom?: boolean;
  generic_supplier_code?: number;
  default_due_base_date?: string;
  /** Dias de antecedência do aviso de documento a vencer (padrão 30). */
  document_alert_days?: number;
}

function parseSupplier(raw: unknown): SupplierDTO {
  const o = unwrapObject(raw);
  return {
    id: parseNum(o, 'id', 'ID'),
    code: parseNum(o, 'code', 'Code'),
    name: parseStr(o, 'name', 'Name'),
    trade_name: parseStr(o, 'trade_name', 'TradeName') || undefined,
    person_type: (parseStr(o, 'person_type', 'PersonType') || 'JURIDICA') as PersonType,
    document_type: (parseStr(o, 'document_type', 'DocumentType') || 'CNPJ') as DocumentType,
    document_number: parseStr(o, 'document_number', 'DocumentNumber'),
    state_registration: parseStr(o, 'state_registration', 'StateRegistration') || undefined,
    municipal_registration: parseStr(o, 'municipal_registration', 'MunicipalRegistration') || undefined,
    // O servidor devolve o ID do tipo (supplier_type_id), não o código.
    supplier_type_code: parseNum(o, 'supplier_type_code') || undefined,
    freight_type: (parseStr(o, 'freight_type', 'FreightType') || 'CIF') as FreightType,
    icms_contributor: (parseStr(o, 'icms_contributor', 'IcmsContributor') || 'CONTRIBUINTE') as IcmsContributor,
    is_representative: parseBool(o, 'is_representative', 'IsRepresentative'),
    is_customer: parseBool(o, 'is_customer', 'IsCustomer'),
    is_mei: parseBool(o, 'is_mei', 'IsMei'),
    is_active: o['is_active'] !== false && o['IsActive'] !== false,
    viticola_obligation: (parseStr(o, 'viticola_obligation', 'ViticolaObligation') || 'NUNCA') as ViticolaObligation,
    tracking_platform: (parseStr(o, 'tracking_platform', 'TrackingPlatform') || 'NENHUM') as TrackingPlatform,
    corporate_code: parseNum(o, 'corporate_code', 'CorporateCode') || undefined,
    gln_code: parseStr(o, 'gln_code', 'GlnCode') || undefined,
    agriculture_ministry_registration: parseStr(o, 'agriculture_ministry_registration', 'AgricultureMinistryRegistration') || undefined,
    homologated: parseBool(o, 'homologated', 'Homologated'),
    billing_receipt_status: parseStr(o, 'billing_receipt_status', 'BillingReceiptStatus') || undefined,
    register_date: parseStr(o, 'register_date', 'RegisterDate') || undefined,
    payment_condition_id: parseNum(o, 'payment_condition_id', 'PaymentConditionID') || undefined,
    tax_regime: parseStr(o, 'tax_regime') || undefined,
    default_payment_method: parseStr(o, 'default_payment_method') || undefined,
    blocked: o['blocked'] === true,
    block_reason: parseStr(o, 'block_reason') || undefined,
    block_scope: parseStr(o, 'block_scope') || undefined,
    registration_status: parseStr(o, 'registration_status') || undefined,
    registration_checked_at: parseStr(o, 'registration_checked_at') || undefined,
  };
}
function parseType(raw: unknown): SupplierTypeDTO {
  const o = unwrapObject(raw);
  return {
    id: parseNum(o, 'id', 'ID'),
    code: parseNum(o, 'code', 'Code'),
    description: parseStr(o, 'description', 'Description'),
    kind: (parseStr(o, 'kind', 'Kind') || 'NORMAL') as SupplierKind,
  };
}
function parseContactType(raw: unknown): ContactTypeDTO {
  const o = unwrapObject(raw);
  return { id: parseNum(o, 'id', 'ID'), code: parseNum(o, 'code', 'Code'), description: parseStr(o, 'description', 'Description') };
}
function parseEnterprise(raw: unknown): EnterpriseLinkDTO {
  const o = unwrapObject(raw);
  return {
    id: parseNum(o, 'id', 'ID'),
    supplier_code: parseNum(o, 'supplier_code', 'SupplierCode') || undefined,
    enterprise_code: parseNum(o, 'enterprise_code', 'EnterpriseCode'),
    financial_account: parseStr(o, 'financial_account', 'FinancialAccount') || undefined,
    ipi: parseBool(o, 'applies_ipi', 'AppliesIPI'),
    default_invoice_type_id: parseNum(o, 'default_invoice_type_id', 'DefaultInvoiceTypeID') || undefined,
    purchase_price_table_id: parseNum(o, 'purchase_price_table_id', 'PurchasePriceTableID') || undefined,
  };
}
function parseParameters(raw: unknown): SupplierParametersDTO {
  const o = unwrapObject(raw);
  return {
    enterprise_code: parseNum(o, 'enterprise_code', 'EnterpriseCode'),
    default_financial_account: parseStr(o, 'default_financial_account', 'DefaultFinancialAccount') || undefined,
    unique_item_code_per_supplier: parseBool(o, 'unique_item_code_per_supplier', 'UniqueItemCodePerSupplier'),
    requires_financial_account: parseBool(o, 'requires_financial_account', 'RequiresFinancialAccount'),
    purchase_supplier_type_id: parseNum(o, 'purchase_supplier_type_id', 'PurchaseSupplierTypeID') || undefined,
    copy_obs_to_purchase_order: parseBool(o, 'copy_obs_to_purchase_order', 'CopyObsToPurchaseOrder'),
    copy_obs_to_entry_invoice: parseBool(o, 'copy_obs_to_entry_invoice', 'CopyObsToEntryInvoice'),
    homologation_default: parseBool(o, 'homologation_default', 'HomologationDefault'),
    use_stock_uom: parseBool(o, 'use_stock_uom', 'UseStockUom'),
    generic_supplier_code: parseNum(o, 'generic_supplier_code', 'GenericSupplierCode') || undefined,
    default_due_base_date: parseStr(o, 'default_due_base_date', 'DefaultDueBaseDate') || undefined,
    document_alert_days: typeof o['document_alert_days'] === 'number' ? (o['document_alert_days'] as number) : undefined,
  };
}

// ── Fornecedor ──
export async function listSuppliers(onlyActive = true): Promise<SupplierDTO[]> {
  const { data } = await httpClient.get(BASE, { params: onlyActive ? undefined : { only_active: false } });
  return unwrapArray(data).map(parseSupplier);
}
export async function getSupplier(code: number): Promise<Obj> {
  const { data } = await httpClient.get(`${BASE}/${code}`);
  return unwrapObject(data);
}
/** O que uma nota precisa saber do fornecedor; a UF vem do endereço principal do cadastro. */
export async function getDadosFiscaisDoFornecedor(code: number): Promise<{ documento: string; nome: string; ie: string; uf: string; inativo: boolean; condicaoId?: number }> {
  const f = await getSupplier(code);
  const enderecos = Array.isArray(f.addresses) ? f.addresses as Array<{ uf?: string; is_default?: boolean }> : [];
  const principal = enderecos.find((e) => e.is_default && e.uf) ?? enderecos.find((e) => e.uf);
  return {
    documento: limparDocumento(String(f.document_number ?? "")), nome: String(f.name ?? ""), ie: String(f.state_registration ?? ""),
    uf: (principal?.uf ?? "").trim().toUpperCase(), inativo: f.is_active === false,
    condicaoId: parseNum(f, 'payment_condition_id', 'PaymentConditionID') || undefined,
  };
}

export async function createSupplier(dto: SupplierDTO): Promise<SupplierDTO> {
  const { data } = await httpClient.post(BASE, { created_by: currentUserId(), ...dto });
  return parseSupplier(data);
}
export async function updateSupplier(dto: SupplierDTO): Promise<SupplierDTO & { avisos?: string[] }> {
  const { data } = await httpClient.put(BASE, dto);
  const o = unwrapObject(data);
  // Avisos: o que segue aberto ao inativar (título a pagar, reclamação), sem impedir.
  return { ...parseSupplier(data), avisos: Array.isArray(o['avisos']) ? (o['avisos'] as string[]) : [] };
}
/** `scope`: o que o bloqueio impede (TUDO, PEDIDO, RECEBIMENTO, PAGAMENTO). */
export async function blockSupplier(code: number, reason?: string, scope = 'TUDO'): Promise<void> {
  await httpClient.patch(`${BASE}/${code}/block`, { reason: reason ?? '', scope });
}
export async function unblockSupplier(code: number): Promise<void> {
  await httpClient.patch(`${BASE}/${code}/unblock`, {});
}
export async function listEstablishments(corporateCode: number): Promise<SupplierDTO[]> {
  const { data } = await httpClient.get(`${BASE}/${corporateCode}/establishments`);
  return unwrapArray(data).map(parseSupplier);
}

// ── Apoios ──
export async function listSupplierTypes(): Promise<SupplierTypeDTO[]> {
  const { data } = await httpClient.get(`${SUPPORT}/supplier-types`);
  return unwrapArray(data).map(parseType);
}
export async function createSupplierType(dto: SupplierTypeDTO): Promise<SupplierTypeDTO> {
  const { data } = await httpClient.post(`${SUPPORT}/supplier-types`, { created_by: currentUserId(), ...dto });
  return parseType(data);
}
export async function updateSupplierType(dto: SupplierTypeDTO): Promise<SupplierTypeDTO> {
  const { data } = await httpClient.put(`${SUPPORT}/supplier-types`, dto);
  return parseType(data);
}
export async function listContactTypes(): Promise<ContactTypeDTO[]> {
  const { data } = await httpClient.get(`${SUPPORT}/contact-types`);
  return unwrapArray(data).map(parseContactType);
}
export async function createContactType(dto: ContactTypeDTO): Promise<ContactTypeDTO> {
  const { data } = await httpClient.post(`${SUPPORT}/contact-types`, dto);
  return parseContactType(data);
}

// ── Parâmetros por empresa ──
// Os parâmetros são sempre da empresa da sessão: o backend não aceita outra
// (a rota /parameters/{empresa} nunca existiu e respondia 404).
export async function getParameters(): Promise<SupplierParametersDTO> {
  const { data } = await httpClient.get(`${SUPPORT}/parameters`);
  return parseParameters(data);
}
export async function updateParameters(dto: SupplierParametersDTO): Promise<SupplierParametersDTO> {
  const { data } = await httpClient.put(`${SUPPORT}/parameters`, dto);
  return parseParameters(data);
}

// ── Pastas ──
export async function addAddress(body: Obj): Promise<void> {
  await httpClient.post(`${BASE}/addresses`, body);
}
export async function addPhone(body: Obj): Promise<void> {
  await httpClient.post(`${BASE}/phones`, body);
}
export async function addEmail(body: Obj): Promise<void> {
  await httpClient.post(`${BASE}/emails`, body);
}
export async function addDueDate(body: Obj): Promise<void> {
  await httpClient.post(`${BASE}/due-dates`, body);
}
export async function addContact(body: Obj): Promise<Obj> {
  const { data } = await httpClient.post(`${BASE}/contacts`, body);
  return unwrapObject(data);
}

/**
 * Telefone e e-mail **do contato** (não do fornecedor). As rotas existiam mas
 * só eram alcançáveis pela tela genérica de rotinas: pela tela do fornecedor,
 * um contato nascia sem forma de ser contatado.
 */
export async function addContactPhone(contactId: number, value: string, ranking = 1): Promise<void> {
  await httpClient.post(`${BASE}/contacts/phones`, { contact_id: contactId, value, ranking });
}

export async function addContactEmail(contactId: number, value: string, ranking = 1): Promise<void> {
  await httpClient.post(`${BASE}/contacts/emails`, { contact_id: contactId, value, ranking });
}

// ── Vínculo com empresa ──
export async function listEnterprises(code: number): Promise<EnterpriseLinkDTO[]> {
  const { data } = await httpClient.get(`${BASE}/${code}/enterprises`);
  return unwrapArray(data).map(parseEnterprise);
}
export async function addEnterprise(dto: EnterpriseLinkDTO): Promise<EnterpriseLinkDTO> {
  const { data } = await httpClient.post(`${BASE}/enterprises`, dto);
  return parseEnterprise(data);
}

// ── SEFAZ + defaults ──
export async function sefazQuery(code: number): Promise<Obj> {
  const { data } = await httpClient.post(`${BASE}/${code}/sefaz-query`, {});
  return unwrapObject(data);
}
export async function getPurchasingDefaults(code: number, enterpriseCode: number): Promise<Obj> {
  const { data } = await httpClient.get(`${BASE}/${code}/purchasing-defaults`, { params: { enterprise: enterpriseCode } });
  return unwrapObject(data);
}

// ── Exportação ──
export async function exportSuppliers(fmt: 'xlsx' | 'pdf' | 'csv'): Promise<void> {
  const { data } = await httpClient.get(BASE, { params: { format: fmt }, responseType: 'blob' });
  downloadBlob(data as Blob, `fornecedores.${fmt}`);
}

// ── Contas bancárias e PIX ──
export interface SupplierBankAccountDTO {
  id?: number;
  supplier_code?: number;
  bank_code?: string;
  agency?: string;
  agency_digit?: string;
  account?: string;
  account_digit?: string;
  account_type?: string;
  holder_name?: string;
  holder_document?: string;
  pix_key_type?: string;
  pix_key?: string;
  is_default: boolean;
  /** Incluída ou alterada e ainda não confirmada por outra pessoa: a remessa não paga nela. */
  awaiting_confirmation?: boolean;
  changed_at?: string;
  confirmed_at?: string;
}
function parseBankAccount(raw: unknown): SupplierBankAccountDTO {
  const o = unwrapObject(raw);
  const s = (k: string) => parseStr(o, k) || undefined;
  return {
    id: parseNum(o, 'id'), bank_code: s('bank_code'), agency: s('agency'), agency_digit: s('agency_digit'),
    account: s('account'), account_digit: s('account_digit'), account_type: s('account_type'),
    holder_name: s('holder_name'), holder_document: s('holder_document'),
    pix_key_type: s('pix_key_type'), pix_key: s('pix_key'), is_default: o['is_default'] === true,
    awaiting_confirmation: o['awaiting_confirmation'] === true, changed_at: s('changed_at'), confirmed_at: s('confirmed_at'),
  };
}
export async function listBankAccounts(code: number): Promise<SupplierBankAccountDTO[]> {
  const { data } = await httpClient.get(`${BASE}/${code}/bank-accounts`);
  return unwrapArray(data).map(parseBankAccount);
}
export async function saveBankAccount(dto: SupplierBankAccountDTO): Promise<SupplierBankAccountDTO> {
  const { data } = dto.id ? await httpClient.put(`${BASE}/bank-accounts`, dto) : await httpClient.post(`${BASE}/bank-accounts`, dto);
  return parseBankAccount(data);
}
/** A segunda pessoa (Financeiro, aprovar) confirma a conta incluída ou alterada. */
export async function confirmBankAccount(id: number): Promise<SupplierBankAccountDTO> {
  const { data } = await httpClient.post(`${BASE}/bank-accounts/${id}/confirm`);
  return parseBankAccount(data);
}
export async function deactivateBankAccount(id: number): Promise<void> {
  await httpClient.delete(`${BASE}/bank-accounts/${id}`);
}

// ── Documentos (certidões, certificações, licenças) ──
export interface SupplierDocumentDTO {
  id?: number;
  supplier_code?: number;
  doc_type: string;
  description?: string;
  number?: string;
  issued_at?: string;
  valid_until?: string;
  arquivo_id?: string;
  /** Nome do arquivo anexado (só leitura). */
  arquivo_nome?: string;
  /** SEM_VALIDADE | VIGENTE | A_VENCER | VENCIDO, calculada pelo servidor. */
  situacao?: string;
}
function parseDocument(raw: unknown): SupplierDocumentDTO {
  const o = unwrapObject(raw);
  const s = (k: string) => parseStr(o, k) || undefined;
  return {
    id: parseNum(o, 'id'), doc_type: parseStr(o, 'doc_type'), description: s('description'), number: s('number'),
    issued_at: s('issued_at'), valid_until: s('valid_until'), arquivo_id: s('arquivo_id'), arquivo_nome: s('arquivo_nome'), situacao: s('situacao'),
  };
}
export async function listDocuments(code: number): Promise<SupplierDocumentDTO[]> {
  const { data } = await httpClient.get(`${BASE}/${code}/documents`);
  return unwrapArray(data).map(parseDocument);
}
export async function saveDocument(dto: SupplierDocumentDTO): Promise<SupplierDocumentDTO> {
  const { data } = dto.id ? await httpClient.put(`${BASE}/documents`, dto) : await httpClient.post(`${BASE}/documents`, dto);
  return parseDocument(data);
}
export async function deactivateDocument(id: number): Promise<void> {
  await httpClient.delete(`${BASE}/documents/${id}`);
}
/** Endereço do anexo do documento (o download é pelo módulo dono do arquivo). */
export const urlArquivoDocumento = (id: number) => `${BASE}/documents/${id}/arquivo`;

// ── Histórico do cadastro ──
export interface SupplierHistoryDTO {
  id: number;
  evento: string;
  campo?: string;
  antes?: unknown;
  depois?: unknown;
  motivo?: string;
  por_nome?: string;
  ocorrido_em: string;
}
export async function listHistory(code: number, limit = 200): Promise<SupplierHistoryDTO[]> {
  const { data } = await httpClient.get(`${BASE}/${code}/history`, { params: { limit } });
  return unwrapArray(data).map((raw) => {
    const o = unwrapObject(raw);
    return {
      id: parseNum(o, 'id'), evento: parseStr(o, 'evento'), campo: parseStr(o, 'campo') || undefined,
      antes: o['antes'], depois: o['depois'], motivo: parseStr(o, 'motivo') || undefined,
      por_nome: parseStr(o, 'por_nome') || undefined, ocorrido_em: parseStr(o, 'ocorrido_em'),
    };
  });
}

// ── Pendências do cadastro ──
export interface PendenciaDTO {
  codigo: string;
  /** IMPEDE trava um fluxo (pagamento, nota); AVISA só atrapalha. */
  nivel: 'IMPEDE' | 'AVISA';
  mensagem: string;
  como_resolver: string;
}
export interface SaneamentoDTO {
  code: number;
  name: string;
  document_number: string;
  blocked: boolean;
  pendencias: PendenciaDTO[];
}
function parsePendencia(raw: unknown): PendenciaDTO {
  const o = unwrapObject(raw);
  return { codigo: parseStr(o, 'codigo'), nivel: (parseStr(o, 'nivel') || 'AVISA') as PendenciaDTO['nivel'], mensagem: parseStr(o, 'mensagem'), como_resolver: parseStr(o, 'como_resolver') };
}
export async function listPendencias(code: number): Promise<PendenciaDTO[]> {
  const { data } = await httpClient.get(`${BASE}/${code}/pendencias`);
  return unwrapArray(data).map(parsePendencia);
}
/** Fornecedores ativos com pendência; `todos` traz também os que não têm nenhuma. */
export async function listSaneamento(todos = false): Promise<SaneamentoDTO[]> {
  const { data } = await httpClient.get(`${BASE}/saneamento`, { params: todos ? { todos: true } : undefined });
  return unwrapArray(data).map((raw) => {
    const o = unwrapObject(raw);
    return {
      code: parseNum(o, 'code'), name: parseStr(o, 'name'), document_number: parseStr(o, 'document_number'),
      blocked: o['blocked'] === true, pendencias: Array.isArray(o['pendencias']) ? (o['pendencias'] as unknown[]).map(parsePendencia) : [],
    };
  });
}

// ── Receita ──
/** Consulta o CNPJ na Receita e grava situação, regime e (se faltar) o endereço. */
export async function atualizarDaReceita(code: number): Promise<{ fornecedor: SupplierDTO; avisos: string[] }> {
  const { data } = await httpClient.post(`${BASE}/${code}/receita`, {});
  const o = unwrapObject(data);
  return { fornecedor: parseSupplier(o), avisos: Array.isArray(o['avisos']) ? (o['avisos'] as string[]) : [] };
}

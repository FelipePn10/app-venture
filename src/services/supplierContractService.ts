import { httpClient, parseStr, parseNum, currentUserId, unwrapArray, unwrapObject } from '@/services/fiscalShared';

/**
 * Contratos de Fornecedores (`/api/procurement/supplier-contracts`, backend real).
 * Capa (número, status, vigência, moeda, índice de reajuste) + linhas com quantidade
 * contratada/consumida/em pedidos, preço e pedido mínimo.
 * `saldo = contratada − consumida (baixa manual) − em pedidos` (pedidos aprovados).
 *
 * Regras do backend: consumir saldo (`/consume`) só em contrato **ACTIVE** e não pode
 * exceder o saldo. Status: DRAFT | ACTIVE | SUSPENDED | CLOSED | CANCELLED.
 * Não existe "tipo de contrato" nem "cancelamento de item" — a baixa de saldo é o
 * `/consume` e o encerramento é uma mudança de status.
 */
const BASE = '/api/procurement/supplier-contracts';

export type ContractStatus = 'DRAFT' | 'ACTIVE' | 'SUSPENDED' | 'CLOSED' | 'CANCELLED';
export const CONTRACT_STATUSES: ContractStatus[] = ['DRAFT', 'ACTIVE', 'SUSPENDED', 'CLOSED', 'CANCELLED'];
/** O contrato nasce em rascunho ou já ativo. */
export const STATUS_INICIAIS: ContractStatus[] = ['DRAFT', 'ACTIVE'];
/** Para onde cada situação pode ir (o servidor recusa o resto). Encerrado e cancelado são finais. */
export const PROXIMAS_SITUACOES: Record<ContractStatus, ContractStatus[]> = {
  DRAFT: ['ACTIVE', 'CANCELLED'],
  ACTIVE: ['SUSPENDED', 'CLOSED', 'CANCELLED'],
  SUSPENDED: ['ACTIVE', 'CLOSED', 'CANCELLED'],
  CLOSED: [],
  CANCELLED: [],
};

export interface ContractItem {
  id?: number;
  item_code: string;
  mask?: string;
  unit?: string;
  contracted_qty: number;
  consumed_qty?: number;
  /** Comprado em pedidos de compra aprovados que apontam para o contrato. */
  committed_qty?: number;
  remaining_qty?: number;
  unit_price: number;
  min_order_qty?: number;
  notes?: string;
}
export interface SupplierContract {
  id?: number;
  enterprise_code: number;
  supplier_code: number;
  contract_number: string;
  description?: string;
  status: ContractStatus;
  currency: string;
  valid_from: string;
  valid_to?: string;
  price_index?: string;
  notes?: string;
  items?: ContractItem[];
}

function parseItem(raw: unknown): ContractItem {
  const o = unwrapObject(raw);
  const contracted = parseNum(o, 'contracted_qty', 'ContractedQty');
  const consumed = parseNum(o, 'consumed_qty', 'ConsumedQty');
  const committed = parseNum(o, 'committed_qty', 'CommittedQty');
  const remaining = o['remaining_qty'] !== undefined || o['RemainingQty'] !== undefined
    ? parseNum(o, 'remaining_qty', 'RemainingQty') : Math.max(contracted - consumed - committed, 0);
  return {
    id: parseNum(o, 'id', 'ID') || undefined,
    item_code: parseStr(o, 'item_code', 'ItemCode'),
    mask: parseStr(o, 'mask', 'Mask') || undefined,
    unit: parseStr(o, 'unit', 'Unit') || undefined,
    contracted_qty: contracted,
    consumed_qty: consumed,
    committed_qty: committed,
    remaining_qty: remaining,
    unit_price: parseNum(o, 'unit_price', 'UnitPrice'),
    min_order_qty: parseNum(o, 'min_order_qty', 'MinOrderQty'),
    notes: parseStr(o, 'notes', 'Notes') || undefined,
  };
}
function parseContract(raw: unknown): SupplierContract {
  const o = unwrapObject(raw);
  const items = o['items'] ?? o['Items'];
  return {
    id: parseNum(o, 'id', 'ID') || undefined,
    enterprise_code: parseNum(o, 'enterprise_code', 'EnterpriseCode'),
    supplier_code: parseNum(o, 'supplier_code', 'SupplierCode'),
    contract_number: parseStr(o, 'contract_number', 'ContractNumber'),
    description: parseStr(o, 'description', 'Description') || undefined,
    status: (parseStr(o, 'status', 'Status') || 'DRAFT') as ContractStatus,
    currency: parseStr(o, 'currency', 'Currency') || 'BRL',
    valid_from: parseStr(o, 'valid_from', 'ValidFrom') || undefined,
    valid_to: parseStr(o, 'valid_to', 'ValidTo') || undefined,
    price_index: parseStr(o, 'price_index', 'PriceIndex') || undefined,
    notes: parseStr(o, 'notes', 'Notes') || undefined,
    items: Array.isArray(items) ? items.map(parseItem) : [],
  } as SupplierContract;
}

export async function listContracts(): Promise<SupplierContract[]> {
  const { data } = await httpClient.get(BASE);
  return unwrapArray(data).map(parseContract);
}
export async function getContract(id: number): Promise<SupplierContract> {
  const { data } = await httpClient.get(`${BASE}/${id}`);
  return parseContract(data);
}
export async function createContract(dto: SupplierContract): Promise<SupplierContract> {
  const body = {
    enterprise_code: dto.enterprise_code,
    supplier_code: dto.supplier_code,
    contract_number: dto.contract_number,
    description: dto.description ?? null,
    status: dto.status,
    currency: dto.currency,
    valid_from: dto.valid_from,
    valid_to: dto.valid_to ?? null,
    price_index: dto.price_index ?? null,
    notes: dto.notes ?? null,
    items: (dto.items ?? []).map((i) => ({
      item_code: Number(i.item_code),
      mask: i.mask ?? '',
      unit: i.unit ?? null,
      contracted_qty: i.contracted_qty,
      unit_price: i.unit_price,
      min_order_qty: i.min_order_qty ?? 0,
      notes: i.notes ?? null,
    })),
    created_by: currentUserId(),
  };
  const { data } = await httpClient.post(BASE, body);
  return parseContract(data);
}
/** Muda o status do contrato (encerrar/cancelar/suspender/ativar). */
export async function updateContractStatus(id: number, status: ContractStatus): Promise<SupplierContract> {
  const { data } = await httpClient.patch(`${BASE}/${id}/status`, { status });
  return parseContract(data);
}
/** Consome saldo de uma linha (só em contrato ACTIVE; não pode exceder o saldo). */
export async function consumeContract(id: number, itemCode: string, quantity: number, mask = ''): Promise<SupplierContract> {
  const { data } = await httpClient.post(`${BASE}/${id}/consume`, { item_code: Number(itemCode), mask, quantity });
  return parseContract(data);
}

// ---- Programação do contrato (o que o sistema faz sozinho) ----

export type ContractKind = 'MATERIAL' | 'SERVICO';
export type ReleaseRule = 'DIA_DO_MES' | 'DIA_UTIL';

export interface ContractTermsItem {
  contract_item_id: number;
  item_code: number;
  mask: string;
  unit_price: string;
  release_qty: string;
}
export interface ContractRelease {
  competence: string;
  release_date: string;
  kind: 'PEDIDO' | 'TITULO';
  status: 'GERANDO' | 'GERADA' | 'FALHOU';
  purchase_order_code?: number;
  /** Situação de hoje do pedido gerado (REQUESTED = aguardando aprovação). */
  purchase_order_status?: string;
  payable_id?: number;
  amount?: string;
  error?: string;
  attempts: number;
}
export interface ContractEvent {
  event: 'REAJUSTE' | 'RENOVACAO' | 'AGUARDANDO_INDICE' | 'NAO_RENOVAR' | 'RENOVAR_DE_NOVO' | 'VENCIDO' | 'ENCERRADO' | 'CANCELADO';
  reference_date?: string;
  index_code?: string;
  window_from?: string;
  window_to?: string;
  percent?: string;
  old_valid_to?: string;
  new_valid_to?: string;
  message: string;
  at: string;
}
export interface ContractTerms {
  contract_id: number;
  saved: boolean;
  contract_kind: ContractKind;
  term_months?: number;
  auto_renew: boolean;
  not_renew: boolean;
  adjustment_index: string;
  adjustment_fixed_pct?: string;
  adjustment_every_months: number;
  adjustment_allows_reduction: boolean;
  next_adjustment_date?: string;
  release_every_months: number;
  release_rule: ReleaseRule | '';
  release_day: number;
  next_release_competence?: string;
  next_release_date?: string;
  payment_days: number;
  warehouse_id?: number;
  items: ContractTermsItem[];
  releases: ContractRelease[];
  events: ContractEvent[];
}
export interface ContractTermsInput {
  contract_kind: ContractKind;
  term_months?: number;
  auto_renew: boolean;
  adjustment_index: string;
  adjustment_fixed_pct?: string;
  adjustment_every_months: number;
  adjustment_allows_reduction: boolean;
  next_adjustment_date?: string;
  release_every_months: number;
  release_rule: ReleaseRule | '';
  release_day: number;
  first_release_competence?: string;
  payment_days: number;
  warehouse_id?: number;
  items: { contract_item_id: number; release_qty: string }[];
}
export interface ContractProcessing {
  purchase_orders: number;
  payables: number;
  renewals: number;
  adjustments: number;
  waiting_index: number;
  failures: string[];
}

const comoTexto = (v: unknown): string => (v === undefined || v === null ? '' : String(v));

function parseTerms(raw: unknown): ContractTerms {
  const o = (unwrapObject(raw) ?? {}) as Record<string, unknown>;
  const lista = (k: string) => (Array.isArray(o[k]) ? (o[k] as Record<string, unknown>[]) : []);
  return {
    ...(o as unknown as ContractTerms),
    adjustment_fixed_pct: o['adjustment_fixed_pct'] !== undefined ? comoTexto(o['adjustment_fixed_pct']) : undefined,
    items: lista('items').map((i) => ({ ...(i as unknown as ContractTermsItem), unit_price: comoTexto(i['unit_price']), release_qty: comoTexto(i['release_qty']) })),
    releases: lista('releases').map((r) => ({ ...(r as unknown as ContractRelease), amount: r['amount'] !== undefined ? comoTexto(r['amount']) : undefined })),
    events: lista('events').map((e) => ({ ...(e as unknown as ContractEvent), percent: e['percent'] !== undefined ? comoTexto(e['percent']) : undefined })),
  };
}

export async function getContractTerms(id: number): Promise<ContractTerms> {
  const { data } = await httpClient.get(`${BASE}/${id}/terms`);
  return parseTerms(data);
}
export async function saveContractTerms(id: number, dto: ContractTermsInput): Promise<ContractTerms> {
  const { data } = await httpClient.put(`${BASE}/${id}/terms`, dto);
  return parseTerms(data);
}
/** Avisa que o contrato não será renovado (ou desfaz o aviso). */
export async function setContractNotRenew(id: number, notRenew: boolean): Promise<ContractTerms> {
  const { data } = await httpClient.post(`${BASE}/${id}/not-renew`, { not_renew: notRenew });
  return parseTerms(data);
}
/** Faz agora o que já venceu até hoje (renovação, reajuste, pedido/título do mês). */
export async function processContract(id: number): Promise<ContractProcessing> {
  const { data } = await httpClient.post(`${BASE}/${id}/process`, {});
  const o = (unwrapObject(data) ?? {}) as Record<string, unknown>;
  return { ...(o as unknown as ContractProcessing), failures: Array.isArray(o['failures']) ? (o['failures'] as string[]) : [] };
}

// ---- Índices de reajuste ----

const IDX = '/api/procurement/economic-indices';

export interface EconomicIndexValue {
  competence: string; // AAAA-MM
  percent: string;
  source: 'BCB' | 'MANUAL';
  official?: string;
}
export interface EconomicIndex {
  code: string;
  name: string;
  bcb_series?: number;
  description: string;
  values: EconomicIndexValue[];
}

export async function listEconomicIndices(): Promise<EconomicIndex[]> {
  const { data } = await httpClient.get(IDX);
  return unwrapArray(data).map((raw) => {
    const o = (unwrapObject(raw) ?? {}) as Record<string, unknown>;
    const vals = Array.isArray(o['values']) ? (o['values'] as Record<string, unknown>[]) : [];
    return {
      code: comoTexto(o['code']), name: comoTexto(o['name']), description: comoTexto(o['description']),
      bcb_series: typeof o['bcb_series'] === 'number' ? (o['bcb_series'] as number) : undefined,
      values: vals.map((v) => ({ competence: comoTexto(v['competence']), percent: comoTexto(v['percent']), source: comoTexto(v['source']) as 'BCB' | 'MANUAL',
        official: v['official'] !== undefined && v['official'] !== null ? comoTexto(v['official']) : undefined })),
    };
  });
}
/** Lança (ou corrige) o valor de um mês só para esta empresa; vale no lugar do oficial. */
export async function saveManualIndexValue(code: string, competence: string, percent: string): Promise<void> {
  await httpClient.put(`${IDX}/${encodeURIComponent(code)}/values`, { competence, percent });
}
export async function removeManualIndexValue(code: string, competence: string): Promise<void> {
  await httpClient.delete(`${IDX}/${encodeURIComponent(code)}/values/${encodeURIComponent(competence)}`);
}
/** Busca agora no Banco Central os últimos 24 meses de cada índice. */
export async function refreshEconomicIndices(): Promise<number> {
  const { data } = await httpClient.post(`${IDX}/refresh`, {});
  const o = (unwrapObject(data) ?? {}) as Record<string, unknown>;
  return Number(o['updated'] ?? 0);
}

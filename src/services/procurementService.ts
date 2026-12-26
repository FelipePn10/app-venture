import { httpClient, parseStr, parseNum, parseBool, currentUserId, unwrapArray, unwrapObject, type Obj } from '@/services/fiscalShared';
import { downloadBlob } from '@/services/fileDownload';

/**
 * Camada operacional de Suprimentos (`/api/procurement`). Este módulo cobre o
 * **fechamento de recebimento (FAVR)**: Aviso de Recebimento (agenda de doca +
 * conferência antes da NF) e Divergências (falta, sobra, avaria, item errado, preço,
 * documento, atraso), que alimentam o IQF do fornecedor.
 *
 * Contratos de fornecedor ficam em `supplierContractService`. Demais sub-módulos
 * (inspeção, scorecards, homologação, EDI, importação, alçada, parâmetros) serão
 * adicionados conforme as telas forem religadas.
 */
const NOTICES = '/api/procurement/receiving-notices';
const DIVERGENCES = '/api/procurement/receiving-divergences';

export type NoticeStatus = 'SCHEDULED' | 'ARRIVED' | 'IN_CONFERENCE' | 'RELEASED' | 'BLOCKED' | 'CANCELLED';
export const NOTICE_STATUSES: NoticeStatus[] = ['SCHEDULED', 'ARRIVED', 'IN_CONFERENCE', 'RELEASED', 'BLOCKED', 'CANCELLED'];
/** Para onde o aviso pode ir à mão (o servidor confere o mesmo). Conferido só pela conferência da chegada; conferido e cancelado são finais. */
export const PROXIMAS_DO_AVISO: Record<NoticeStatus, NoticeStatus[]> = {
  SCHEDULED: ['ARRIVED', 'BLOCKED', 'CANCELLED'],
  ARRIVED: ['SCHEDULED', 'IN_CONFERENCE', 'BLOCKED', 'CANCELLED'],
  IN_CONFERENCE: ['ARRIVED', 'BLOCKED'],
  BLOCKED: ['SCHEDULED', 'ARRIVED', 'IN_CONFERENCE', 'CANCELLED'],
  RELEASED: [],
  CANCELLED: [],
};
/** Situação do aviso nas telas do recebimento: "ARRIVED" é a chegada do caminhão, não a entrada no estoque. */
export const ROTULO_AVISO: Record<NoticeStatus, string> = {
  SCHEDULED: 'Agendado', ARRIVED: 'Chegou', IN_CONFERENCE: 'Em conferência', RELEASED: 'Conferido', BLOCKED: 'Bloqueado', CANCELLED: 'Cancelado',
};
/** QUALITY nasce da reprovação na inspeção (VINS0300); não se registra à mão. */
export type DivergenceType = 'SHORTAGE' | 'EXCESS' | 'DAMAGE' | 'WRONG_ITEM' | 'PRICE' | 'DOCUMENT' | 'LATE' | 'QUALITY' | 'OTHER';
export const ROTULO_DIVERGENCIA: Record<DivergenceType, string> = {
  SHORTAGE: 'Falta', EXCESS: 'Sobra', DAMAGE: 'Avaria', WRONG_ITEM: 'Item errado', PRICE: 'Preço', DOCUMENT: 'Documento',
  LATE: 'Atraso', QUALITY: 'Reprovado na inspeção', OTHER: 'Outra',
};
export const DIVERGENCE_TYPES: DivergenceType[] = ['SHORTAGE', 'EXCESS', 'DAMAGE', 'WRONG_ITEM', 'PRICE', 'DOCUMENT', 'LATE', 'OTHER'];
export type DivergenceResolution = 'PENDING' | 'ACCEPTED' | 'PARTIAL_RETURN' | 'FULL_RETURN' | 'WAIVED' | 'SUPPLIER_DEBIT';
export const DIVERGENCE_RESOLUTIONS: DivergenceResolution[] = ['PENDING', 'ACCEPTED', 'PARTIAL_RETURN', 'FULL_RETURN', 'WAIVED', 'SUPPLIER_DEBIT'];

export interface NoticeItem {
  id?: number;
  purchase_order_item_code?: number;
  item_code: string;
  mask?: string;
  expected_qty: number;
  received_qty?: number;
  unit?: string;
  notes?: string;
}
export interface ReceivingNotice {
  id?: number;
  /** Avisos da criação (ex.: chegada fora da janela de recebimento do fornecedor). */
  avisos?: string[];
  enterprise_code?: number; // a API usa a empresa do login
  notice_number?: number;
  supplier_code?: number;
  purchase_order_code?: number;
  carrier_code?: number;
  shipping_carrier_id?: number;
  status?: NoticeStatus;
  dock?: string;
  scheduled_at?: string;
  arrived_at?: string;
  invoice_number?: string;
  /** MANUAL (digitado) ou NFE (aberto pela NF-e do fornecedor). */
  origem?: 'MANUAL' | 'NFE';
  blocked?: boolean;
  notes?: string;
  items?: NoticeItem[];
}
export interface ReceivingDivergence {
  id?: number;
  notice_id?: number;
  purchase_order_code?: number;
  purchase_order_item_code?: number;
  supplier_code?: number;
  item_code?: string;
  mask?: string;
  divergence_type: DivergenceType;
  expected_qty: number;
  actual_qty: number;
  expected_price?: number;
  actual_price?: number;
  resolution?: DivergenceResolution;
  affects_supplier_score?: boolean;
  notes?: string;
  created_at?: string;
  resolved_at?: string;
  /** Reclamação ao fornecedor que levou a divergência (VATC0320). */
  complaint_number?: number;
  complaint_status?: string;
}

/**
 * A divergência ainda pede ação do comprador: está pendente e não foi levada a
 * uma reclamação ao fornecedor (decide na VAVR0200) — ou a reclamação foi
 * recusada (trata a recusa na VATC0320).
 */
export const aDecidir = (d: Pick<ReceivingDivergence, 'resolution' | 'complaint_number' | 'complaint_status'>): boolean =>
  d.resolution === 'PENDING' && (!d.complaint_number || d.complaint_status === 'RECUSADA');

function parseNoticeItem(raw: unknown): NoticeItem {
  const o = unwrapObject(raw);
  return {
    id: parseNum(o, 'id', 'ID') || undefined,
    purchase_order_item_code: parseNum(o, 'purchase_order_item_code', 'PurchaseOrderItemCode') || undefined,
    item_code: parseStr(o, 'item_code', 'ItemCode'),
    mask: parseStr(o, 'mask', 'Mask') || undefined,
    expected_qty: parseNum(o, 'expected_qty', 'ExpectedQty'),
    received_qty: parseNum(o, 'received_qty', 'ReceivedQty'),
    unit: parseStr(o, 'unit', 'Unit') || undefined,
    notes: parseStr(o, 'notes', 'Notes') || undefined,
  };
}
function parseNotice(raw: unknown): ReceivingNotice {
  const o = unwrapObject(raw);
  const items = o['items'] ?? o['Items'];
  return {
    id: parseNum(o, 'id', 'ID') || undefined,
    enterprise_code: parseNum(o, 'enterprise_code', 'EnterpriseCode'),
    notice_number: parseNum(o, 'notice_number', 'NoticeNumber') || undefined,
    supplier_code: parseNum(o, 'supplier_code', 'SupplierCode') || undefined,
    purchase_order_code: parseNum(o, 'purchase_order_code', 'PurchaseOrderCode') || undefined,
    carrier_code: parseNum(o, 'carrier_code', 'CarrierCode') || undefined,
    shipping_carrier_id: parseNum(o, 'shipping_carrier_id') || undefined,
    status: (parseStr(o, 'status', 'Status') || 'SCHEDULED') as NoticeStatus,
    dock: parseStr(o, 'dock', 'Dock') || undefined,
    scheduled_at: parseStr(o, 'scheduled_at', 'ScheduledAt') || undefined,
    arrived_at: parseStr(o, 'arrived_at', 'ArrivedAt') || undefined,
    invoice_number: parseStr(o, 'invoice_number', 'InvoiceNumber') || undefined,
    origem: (parseStr(o, 'origem') || 'MANUAL') as 'MANUAL' | 'NFE',
    blocked: parseBool(o, 'blocked', 'Blocked'),
    notes: parseStr(o, 'notes', 'Notes') || undefined,
    items: Array.isArray(items) ? items.map(parseNoticeItem) : [],
    avisos: Array.isArray(o.avisos) ? (o.avisos as unknown[]).map(String) : undefined,
  };
}
function parseDivergence(raw: unknown): ReceivingDivergence {
  const o = unwrapObject(raw);
  return {
    id: parseNum(o, 'id', 'ID') || undefined,
    notice_id: parseNum(o, 'notice_id', 'NoticeID') || undefined,
    purchase_order_code: parseNum(o, 'purchase_order_code', 'PurchaseOrderCode') || undefined,
    purchase_order_item_code: parseNum(o, 'purchase_order_item_code', 'PurchaseOrderItemCode') || undefined,
    supplier_code: parseNum(o, 'supplier_code', 'SupplierCode') || undefined,
    item_code: parseStr(o, 'item_code', 'ItemCode') || undefined,
    mask: parseStr(o, 'mask', 'Mask') || undefined,
    divergence_type: (parseStr(o, 'divergence_type', 'DivergenceType') || 'OTHER') as DivergenceType,
    expected_qty: parseNum(o, 'expected_qty', 'ExpectedQty'),
    actual_qty: parseNum(o, 'actual_qty', 'ActualQty'),
    expected_price: parseNum(o, 'expected_price', 'ExpectedPrice') || undefined,
    actual_price: parseNum(o, 'actual_price', 'ActualPrice') || undefined,
    resolution: (parseStr(o, 'resolution', 'Resolution') || 'PENDING') as DivergenceResolution,
    affects_supplier_score: parseBool(o, 'affects_supplier_score', 'AffectsSupplierScore'),
    notes: parseStr(o, 'notes', 'Notes') || undefined,
    created_at: parseStr(o, 'created_at', 'CreatedAt') || undefined,
    resolved_at: parseStr(o, 'resolved_at', 'ResolvedAt') || undefined,
    complaint_number: parseNum(o, 'complaint_number') || undefined,
    complaint_status: parseStr(o, 'complaint_status') || undefined,
  };
}

// ── Avisos de Recebimento ──
export async function listReceivingNotices(params?: Obj): Promise<ReceivingNotice[]> {
  const { data } = await httpClient.get(NOTICES, { params });
  return unwrapArray(data).map(parseNotice);
}
export async function getReceivingNotice(id: number): Promise<ReceivingNotice> {
  const { data } = await httpClient.get(`${NOTICES}/${id}`);
  return parseNotice(data);
}
export async function createReceivingNotice(dto: ReceivingNotice): Promise<ReceivingNotice> {
  const body = {
    supplier_code: dto.supplier_code ?? null,
    purchase_order_code: dto.purchase_order_code ?? null,
    carrier_code: dto.carrier_code ?? null,
    shipping_carrier_id: dto.shipping_carrier_id ?? null,
    dock: dto.dock ?? null,
    scheduled_at: dto.scheduled_at ?? null,
    invoice_number: dto.invoice_number ?? null,
    notes: dto.notes ?? null,
    items: (dto.items ?? []).map((i) => ({
      purchase_order_item_code: i.purchase_order_item_code ?? null,
      item_code: i.item_code,
      mask: i.mask ?? '',
      expected_qty: i.expected_qty,
      unit: i.unit ?? null,
      notes: i.notes ?? null,
    })),
    created_by: currentUserId(),
  };
  const { data } = await httpClient.post(NOTICES, body);
  return parseNotice(data);
}
/** Avança a conferência do aviso: SCHEDULED→ARRIVED→IN_CONFERENCE→RELEASED/BLOCKED/CANCELLED. */
export async function updateNoticeStatus(id: number, status: NoticeStatus, blocked = false): Promise<ReceivingNotice> {
  const { data } = await httpClient.patch(`${NOTICES}/${id}/status`, { status, blocked });
  return parseNotice(data);
}

// ── Divergências de Recebimento ──
export async function listReceivingDivergences(params?: Obj): Promise<ReceivingDivergence[]> {
  const { data } = await httpClient.get(DIVERGENCES, { params });
  return unwrapArray(data).map(parseDivergence);
}
export async function createReceivingDivergence(dto: ReceivingDivergence): Promise<ReceivingDivergence> {
  const { data } = await httpClient.post(DIVERGENCES, { ...dto, mask: dto.mask ?? '', created_by: currentUserId() });
  return parseDivergence(data);
}
/** Registra a resolução de uma divergência (ACCEPTED/PARTIAL_RETURN/FULL_RETURN/WAIVED/SUPPLIER_DEBIT). */
export async function resolveDivergence(id: number, resolution: DivergenceResolution): Promise<ReceivingDivergence> {
  const { data } = await httpClient.patch(`${DIVERGENCES}/${id}/resolution`, { resolution });
  return parseDivergence(data);
}

// ══════════════════════════════════════════════════════════════════════════════
// Demais sub-módulos de `/api/procurement`. As respostas têm muitos campos (DTOs de
// resposta com json tags snake_case); devolvemos `Obj`/`Obj[]` normalizados para as
// telas lerem o que precisam, adicionando `created_by` nos creates. DTOs verificados
// em receiving_inspection_dto.go / procurement_maturity_dto.go / procurement_closeout_dto.go.
// ══════════════════════════════════════════════════════════════════════════════
const P = '/api/procurement';
const rows = (d: unknown): Obj[] => unwrapArray(d).map((x) => unwrapObject(x));
const one = (d: unknown): Obj => unwrapObject(d);

// ── Inspeção de recebimento estruturada (roteiros + ordens) ──
export type InspectionBasis = 'ITEM' | 'CLASSIFICATION';
export type InspectionStepKind = 'VALUE' | 'ATTRIBUTE' | 'STRUCTURE';
export type InspectionAppointmentMode = 'ALL_MEASUREMENTS' | 'SINGLE_INTERVAL' | 'MULTIPLE_INTERVAL' | 'STATUS_ONLY';
export type InspectionOrderSource = 'PURCHASE_RECEIPT' | 'RECEIVING_NOTICE' | 'FISCAL_ENTRY' | 'MANUAL';
/**
 * Destinos possíveis para o material inspecionado — são os valores do enum
 * `receiving_inspection_treatment` do banco. A lista anterior (`ACCEPT`,
 * `RETURN`, `CONDITIONAL`) não existia no backend: a análise era recusada com
 * "tratamento inválido", inclusive no valor que a tela trazia por padrão.
 */
export const INSPECTION_TREATMENTS = [
  'ACCEPT_WITH_RESTRICTION',
  'CONCESSION',
  'SORTING',
  'REWORK',
  'RETURN_TO_SUPPLIER',
  'SCRAP',
] as const;

/** Cria um roteiro de inspeção de recebimento (por item ou classificação, com etapas). */
export async function createInspectionRoute(dto: Obj): Promise<Obj> {
  const { data } = await httpClient.post(`${P}/receiving-inspection-routes`, { ...dto, created_by: currentUserId() });
  return one(data);
}
/** Roteiros de inspeção de recebimento da empresa (só o cabeçalho). */
export async function listInspectionRoutes(): Promise<Obj[]> {
  const { data } = await httpClient.get(`${P}/receiving-inspection-routes`);
  return rows(data);
}
export async function getInspectionRoute(id: number): Promise<Obj> {
  const { data } = await httpClient.get(`${P}/receiving-inspection-routes/${id}`);
  return one(data);
}

// ── Registros operacionais genéricos (procurement_records) ──
export const RECORD_TYPES = ['RECEIVING_INSPECTION', 'RECEIVING_NOTICE', 'SUPPLIER_EVALUATION', 'APPROVAL_LIMIT', 'SUPPLIER_CONTRACT', 'RECEIVING_CHECKLIST', 'RECEIVING_LABEL', 'SUPPLIER_EDI', 'IMPORT_PROCESS'] as const;
export async function getRecord(id: number): Promise<Obj> {
  const { data } = await httpClient.get(`${P}/records/${id}`);
  return one(data);
}
export async function createRecord(dto: Obj): Promise<Obj> {
  const { data } = await httpClient.post(`${P}/records`, { ...dto, created_by: currentUserId() });
  return one(data);
}

// ── IQF / Scorecards + Homologação de fornecedor ──
// IQF por recebimento: prazo, quantidade, qualidade, preço, documentação e
// atendimento (checklist), com os critérios da empresa. Notas de 0 a 100;
// null = não avaliado.
export type IQFCriterio = "PRAZO" | "QUANTIDADE" | "QUALIDADE" | "PRECO" | "DOCUMENTACAO";
export type IQFClasse = "" | "A" | "B" | "C" | "D";
export interface IQFCriterios {
  peso_prazo: number; peso_quantidade: number; peso_qualidade: number; peso_preco: number; peso_documentacao: number;
  peso_comercial: number; peso_atendimento: number; tolerancia_atraso_dias: number; pontos_por_dia_atraso: number;
  pontos_por_pct_preco: number; penalidade_rnc: number; faixa_a: number; faixa_b: number; faixa_c: number;
  janela_meses: number; minimo_recebimentos: number; ponderar_por_valor: boolean; decaimento_mensal: number;
  efeito_aviso_b: boolean; efeito_autorizacao_c: boolean; efeito_bloqueio_d: boolean;
}
export interface IQFNota { valor: number | null; motivo?: string; corrigida?: boolean }
export interface IQFChecklist { embalagem: boolean; identificacao: boolean; agendamento: boolean; observacao?: string }
/** Evento avaliado: nota de entrada (NOTA), recebimento físico pelo pedido
 *  (RECEBIMENTO) ou divergência da doca marcada "afeta IQF" (DIVERGENCIA).
 *  `recebimento` é a chave usada na correção e no checklist. */
export interface IQFRecebimento {
  recebimento: string; tipo: "NOTA" | "RECEBIMENTO" | "DIVERGENCIA"; documento: string; purchase_order_code?: number;
  fiscal_entry_id?: number; numero_nf: number; serie: string; data_entrada: string; data_prometida?: string; dias_atraso: number;
  valor: number; prazo: IQFNota; quantidade: IQFNota; qualidade: IQFNota; preco: IQFNota; documentacao: IQFNota;
  atendimento: IQFNota; checklist?: IQFChecklist; nota: number | null;
}
export interface IQFResumo {
  recebimentos: number; divergencias?: number; prazo: number | null; quantidade: number | null; qualidade: number | null;
  preco?: number | null; documentacao: number | null; comercial?: number | null; atendimento?: number | null; rnc: number;
  iqf: number | null; classe: IQFClasse; situacao: string; em_avaliacao?: boolean;
}
export interface IQFFornecedor {
  supplier_code: number; supplier_name?: string; de: string; ate: string; resumo: IQFResumo; recebimentos: IQFRecebimento[];
  meses: (IQFResumo & { mes: string })[]; criterios: IQFCriterios;
}
export interface IQFRankingLinha extends IQFResumo {
  posicao: number; supplier_code: number; supplier_name: string; tendencia: number | null;
}
export interface IQFRanking {
  de: string; ate: string; por_classe: Record<string, number>; linhas: IQFRankingLinha[]; criterios: IQFCriterios;
}
export async function iqfCriterios(): Promise<IQFCriterios> {
  const { data } = await httpClient.get(`${P}/supplier-evaluation/criteria`);
  return one(data) as unknown as IQFCriterios;
}
export async function salvarIqfCriterios(c: IQFCriterios): Promise<IQFCriterios> {
  const { data } = await httpClient.put(`${P}/supplier-evaluation/criteria`, c);
  return one(data) as unknown as IQFCriterios;
}
/** Ficha do IQF; sem datas vale a janela da empresa (últimos N meses). */
export async function iqfDoFornecedor(supplierCode: number, de?: string, ate?: string): Promise<IQFFornecedor> {
  const { data } = await httpClient.get(`${P}/supplier-evaluation/suppliers/${supplierCode}`, { params: { de: de || undefined, ate: ate || undefined } });
  return one(data) as unknown as IQFFornecedor;
}
/** Painel: os fornecedores com recebimento no período, do maior IQF ao menor. */
export async function iqfRanking(de?: string, ate?: string, classe?: string): Promise<IQFRanking> {
  const { data } = await httpClient.get(`${P}/supplier-evaluation/ranking`, {
    params: { de: de || undefined, ate: ate || undefined, classe: classe || undefined },
  });
  const r = one(data) as unknown as IQFRanking;
  return { ...r, linhas: Array.isArray(r.linhas) ? r.linhas : [], por_classe: r.por_classe ?? {} };
}
/** Relatório de desempenho em PDF para enviar ao fornecedor. */
export async function baixarRelatorioIqf(supplierCode: number, de?: string, ate?: string): Promise<void> {
  const { data } = await httpClient.get(`${P}/supplier-evaluation/suppliers/${supplierCode}/pdf`, {
    params: { de: de || undefined, ate: ate || undefined }, responseType: 'blob',
  });
  downloadBlob(data as Blob, `iqf_fornecedor_${supplierCode}.pdf`);
}
export async function responderChecklistIqf(recebimento: string, c: IQFChecklist): Promise<void> {
  await httpClient.put(`${P}/supplier-evaluation/checklists`, { recebimento, ...c });
}
/** IQF de vários fornecedores na janela da empresa (até 500). */
export async function iqfResumos(codes: number[]): Promise<Map<number, IQFResumo>> {
  const unicos = [...new Set(codes.filter((c) => c > 0))].slice(0, 500);
  const out = new Map<number, IQFResumo>();
  if (unicos.length === 0) return out;
  const { data } = await httpClient.get(`${P}/supplier-iqf`, { params: { codes: unicos.join(",") } });
  for (const r of rows(data)) out.set(Number(r.supplier_code), r as unknown as IQFResumo);
  return out;
}
/** Quem fez e quando. Quantidades e valores do detalhe chegam como texto decimal. */
export interface IQFRegistro { usuario: string; em: string }
export type Decimal = string | number;
export interface IQFItemRecebido {
  item_code: number; descricao: string; mascara?: string; quantidade: Decimal; unidade?: string; preco_nota?: Decimal;
  recebido_antes: Decimal; pedido_linha?: number; linha_presumida?: boolean; qtd_pedida?: Decimal; unidade_pedido?: string; preco_pedido?: Decimal;
  data_prometida?: string; tolerancia_pct: Decimal; lote?: string; certificado?: string; exige_certificado: boolean; almoxarifado?: number;
}
export interface IQFInspecao {
  numero: string; situacao: string; item_code: number; lote?: string; quantidade: Decimal; inspetor?: string; decisao?: string;
  aceita: Decimal; retrabalho: Decimal; rejeitada: Decimal; sucata: Decimal; aceito_amostragem?: boolean; afeta_iqf?: boolean;
  motivo?: string; decidida_por?: IQFRegistro;
}
export interface IQFDivergenciaDaDoca {
  aviso?: string; tipo: string; item_code?: number; descricao?: string; esperada?: Decimal; real?: Decimal;
  preco_esperado?: Decimal; preco_real?: Decimal; resolucao?: string; resolvida_em?: string; observacao?: string;
}
export interface IQFEventoDaTrilha extends IQFRegistro {
  acao: "CORRECAO" | "CORRECAO_DESFEITA" | "CHECKLIST"; criterio?: IQFCriterio; nota?: Decimal; motivo?: string;
  embalagem?: boolean; identificacao?: boolean; agendamento?: boolean;
}
/** O recebimento aberto na VAVF0300: o que chegou, a nota de cada critério com o
 *  motivo, a inspeção, a divergência da doca e quem corrigiu ou respondeu o checklist. */
export interface IQFDetalheRecebimento {
  avaliacao: IQFRecebimento; supplier_code: number; supplier_name: string; pedido_numero?: string; modelo?: string;
  chave_acesso?: string; data_emissao?: string; tem_xml: boolean; lancamento: IQFRegistro; aprovacao?: IQFRegistro;
  itens: IQFItemRecebido[]; inspecoes: IQFInspecao[]; divergencia?: IQFDivergenciaDaDoca; trilha: IQFEventoDaTrilha[];
}
export async function detalheRecebimentoIqf(chave: string): Promise<IQFDetalheRecebimento> {
  const { data } = await httpClient.get(`${P}/supplier-evaluation/receipts`, { params: { chave } });
  return one(data) as unknown as IQFDetalheRecebimento;
}
export async function corrigirIqf(recebimento: string, criterio: IQFCriterio, nota: number, motivo: string): Promise<void> {
  await httpClient.put(`${P}/supplier-evaluation/corrections`, { recebimento, criterio, nota, motivo });
}
export async function removerCorrecaoIqf(recebimento: string, criterio: IQFCriterio): Promise<void> {
  await httpClient.delete(`${P}/supplier-evaluation/corrections/${encodeURIComponent(recebimento)}/${criterio}`);
}
export async function listSupplierScorecards(supplierCode: number): Promise<Obj[]> {
  const { data } = await httpClient.get(`${P}/suppliers/${supplierCode}/scorecards`);
  return rows(data);
}
export async function createScorecard(dto: Obj): Promise<Obj> {
  const { data } = await httpClient.post(`${P}/supplier-scorecards`, { ...dto, created_by: currentUserId() });
  return one(data);
}
/** Calcula o IQF a partir de dados reais (inspeções/entregas). `persist=true` grava. */
export async function computeScorecard(dto: Obj): Promise<Obj> {
  const { data } = await httpClient.post(`${P}/supplier-scorecards/compute`, { ...dto, created_by: currentUserId() });
  return one(data);
}
export async function listSupplierHomologations(supplierCode: number): Promise<Obj[]> {
  const { data } = await httpClient.get(`${P}/suppliers/${supplierCode}/homologations`);
  return rows(data);
}
/** Homologa fornecedor; sem `status` o backend deriva HOMOLOGATED/CONDITIONAL/REJECTED do IQF. */
export async function createHomologation(dto: Obj): Promise<Obj> {
  const { data } = await httpClient.post(`${P}/supplier-homologations`, { ...dto, created_by: currentUserId() });
  return one(data);
}

// ── Alçada de valores (FALC) ──
export type ApprovalScope = 'GLOBAL' | 'SUPPLIER' | 'COST_CENTER' | 'CATEGORY';
export async function listApprovalLimits(params?: Obj): Promise<Obj[]> {
  const { data } = await httpClient.get(`${P}/approval-limits`, { params });
  return rows(data);
}
export async function createApprovalLimit(dto: Obj): Promise<Obj> {
  const { data } = await httpClient.post(`${P}/approval-limits`, { ...dto, created_by: currentUserId() });
  return one(data);
}

// ── EDI de fornecedores (FEDS) ──
export type EdiDirection = 'INBOUND' | 'OUTBOUND';
export type EdiMessageType = 'ORDER_CONFIRMATION' | 'SHIP_NOTICE' | 'INVOICE' | 'ORDER';
export async function listEdiMessages(params?: Obj): Promise<Obj[]> {
  const { data } = await httpClient.get(`${P}/edi-messages`, { params });
  return rows(data);
}
export async function getEdiMessage(id: number): Promise<Obj> {
  const { data } = await httpClient.get(`${P}/edi-messages/${id}`);
  return one(data);
}
export async function createEdiMessage(dto: Obj): Promise<Obj> {
  const { data } = await httpClient.post(`${P}/edi-messages`, { ...dto, created_by: currentUserId() });
  return one(data);
}

// ── Importação nacionalizada (FIMP) ──
export type ImportStatus = 'OPEN' | 'NATIONALIZED' | 'CANCELLED';
export type ApportionBasis = 'VALUE' | 'WEIGHT' | 'QUANTITY';
export async function listImportProcesses(params?: Obj): Promise<Obj[]> {
  const { data } = await httpClient.get(`${P}/import-processes`, { params });
  return rows(data);
}
export async function getImportProcess(id: number): Promise<Obj> {
  const { data } = await httpClient.get(`${P}/import-processes/${id}`);
  return one(data);
}
export async function createImportProcess(dto: Obj): Promise<Obj> {
  const { data } = await httpClient.post(`${P}/import-processes`, { ...dto, created_by: currentUserId() });
  return one(data);
}
/** Recalcula o custo nacionalizado (landed) após ajustes de itens/despesas. */
export async function recomputeImportProcess(id: number): Promise<Obj> {
  const { data } = await httpClient.post(`${P}/import-processes/${id}/recompute`, {});
  return one(data);
}
export async function updateImportProcessStatus(id: number, status: ImportStatus): Promise<Obj> {
  const { data } = await httpClient.patch(`${P}/import-processes/${id}/status`, { status });
  return one(data);
}

// ── Parâmetros, movimentações e geração de itens ──
export async function listPurchaseMovements(params?: Obj): Promise<Obj[]> {
  const { data } = await httpClient.get(`${P}/purchase-movements`, { params });
  return rows(data);
}
/** Cria os vínculos item↔fornecedor preferencial de todos os itens já comprados do fornecedor. */
export async function generateSupplierItems(supplierCode: number): Promise<Obj> {
  const { data } = await httpClient.post(`${P}/suppliers/${supplierCode}/generate-items`, {});
  return one(data);
}

// ── Regra da empresa: a nota de entrada exige a conferência da doca antes ──
const PARAM_DOCA = { domain: 'NF_ENTRY', param_key: 'EXIGE_CONFERENCIA_ANTES_DA_NOTA' } as const;
/** Lê a regra "a nota só é aprovada depois que a doca conferiu" desta empresa. */
export async function getExigeConferenciaAntesDaNota(): Promise<boolean> {
  const { data } = await httpClient.get('/api/procurement/parameters', { params: { domain: PARAM_DOCA.domain } });
  const p = unwrapArray(data).map((x) => unwrapObject(x)).find((x) => parseStr(x, 'param_key') === PARAM_DOCA.param_key);
  return p ? parseStr(p, 'param_value').toLowerCase() === 'true' : false;
}
// ── Regra da empresa: quem lança o título à mão no contas a pagar não o aprova ──
const PARAM_LANCADOR = { domain: 'PAYABLE', param_key: 'APROVADOR_DIFERENTE_DO_LANCADOR' } as const;
/** Lê a regra "quem lançou o título não o aprova" desta empresa (desligada por padrão). */
export async function getAprovadorDiferenteDoLancador(): Promise<boolean> {
  const { data } = await httpClient.get('/api/procurement/parameters', { params: { domain: PARAM_LANCADOR.domain } });
  const p = unwrapArray(data).map((x) => unwrapObject(x)).find((x) => parseStr(x, 'param_key') === PARAM_LANCADOR.param_key);
  return p ? parseStr(p, 'param_value').toLowerCase() === 'true' : false;
}
/** Liga ou desliga a regra (só administrador). */
export async function setAprovadorDiferenteDoLancador(exige: boolean): Promise<void> {
  await httpClient.put('/api/procurement/parameters', {
    ...PARAM_LANCADOR, param_value: exige ? 'true' : 'false', value_type: 'BOOL',
    description: 'Quem lança o título à mão no contas a pagar (VFIN0200) não o aprova.',
  });
}
/** Liga ou desliga a regra (só administrador). */
export async function setExigeConferenciaAntesDaNota(exige: boolean): Promise<void> {
  await httpClient.put('/api/procurement/parameters', {
    ...PARAM_DOCA, param_value: exige ? 'true' : 'false', value_type: 'BOOL',
    description: 'A nota de entrada de pedido de compra só é aprovada depois da conferência da chegada (VAVR0200).',
  });
}

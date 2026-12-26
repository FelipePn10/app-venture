import { downloadResponse } from '@/services/fileDownload';
import { httpClient, parseStr, parseNum, parseBool, unwrapArray, unwrapObject, currentUserId, type Obj } from '@/services/fiscalShared';

const BASE = '/api/production-order';

/**
 * Ordem de Produção (OF) — `/api/production-order` (Produção §1-5).
 *
 * Status: `OPEN` → `IN_PROGRESS` → `COMPLETED` → `CLOSED` (`CANCELLED`).
 * Automações de estoque: consumo → `OUT` do insumo; conclusão → `IN` do acabado
 * (com `lot` habilita genealogia); fechar a OF apura o custo real.
 *
 * Notas: leitura vem snake_case, mutação PascalCase (parsers toleram ambos). Consumo
 * usa **`consumed_qty`** (não `quantity`). Datas (`start`/`complete`/consumo/apontamento)
 * aceitam `YYYY-MM-DD`/ISO; omitidas assumem agora. `create` exige `item_code` e
 * `planned_qty > 0`. `operations/advance` usa `{operation_id,status,actual_hours}`.
 */
export interface ProductionOrderDTO {
  /** Revisão do item quando a OF nasceu. */
  item_revision?: string;
  id?: number;
  order_number?: number;
  planned_order_id?: number | null;
  item_code: string;
  mask?: string;
  planned_qty: number;
  produced_qty?: number;
  scrapped_qty?: number;
  status?: string;
  start_date?: string | null;
  end_date?: string | null;
  machine_id?: number | null;
  cost_center_id?: number | null;
  /** Almoxarifado (id) que recebe a produção. */
  warehouse_id?: number | null;
  employee_id?: number | null;
  priority?: string | null;
  notes?: string | null;
  is_active?: boolean;
  /** OF encerrada sem o custo real apurado: o motivo. */
  cost_pending?: string;
  /** Avisos do início (parâmetro de planejamento 52 em AVISAR): OF filha aberta, falta de material. */
  warnings?: string[];
  /** Na criação da OF manual: cliente (código) e projeto (código). A OF do pedido, da demanda ou filha de outra OF herda os dois. */
  customer_code?: number | null;
  project_code?: string | null;
  /** Identificação: item, cliente, projeto, pedido/demanda e lugar na cadeia. */
  origin?: ProductionOrderOrigin;
}

/** De quem, para quê e para qual OF — para reconhecer a ordem sem decorar o número. */
export interface ProductionOrderOrigin {
  item_business_code: string;
  item_name: string;
  customer_code?: number;
  customer_name?: string;
  project_id?: number;
  project_code?: string;
  project_name?: string;
  sales_orders: number[];
  demands: number[];
  /** OF que usa a peça desta (pai); ou a ordem planejada pai, quando ainda não virou OF. */
  parent_order_id?: number;
  parent_planned_order?: number;
  parent_item?: string;
  /** Produto final da cadeia (só quando não é a própria OF). */
  root_order_id?: number;
  root_item?: string;
  /** 0 = produto final; 1 = componente direto; … */
  level: number;
  /** Quantas OFs de componentes fabricados ela tem. */
  children: number;
}

export interface AppointmentDTO {
  id?: number;
  production_order_id: number;
  produced_qty: number;
  scrapped_qty?: number;
  scrap_reason?: string;
  machine_id?: number;
  employee_id?: number;
  /**
   * Dia a que o apontamento se refere (YYYY-MM-DD). O turno da noite costuma ser
   * lançado na manhã seguinte: sem essa data a produção cai no dia errado e o
   * custo do período sai torto. Vazio = hoje.
   */
  appointment_date?: string;
  /** Baixa automática da BOM proporcional à qtd produzida (backflush §18). */
  backflush_warehouse_id?: number;
  notes?: string;
  /** Etapa da OF apontada: confere as habilitações exigidas pela operação/máquina. */
  operation_id?: number;
  /** Crachá do operador (no lugar de employee_id) e o PIN, quando a empresa exige. */
  badge?: string;
  pin?: string;
  /** Horas do operador; vazio = o intervalo início–fim. */
  hours?: number;
  /** Ajudantes: cada um com as próprias horas (custo real por pessoa). */
  crew?: { employee_id?: number; badge?: string; pin?: string; hours?: number }[];
  /** Resposta: quem trabalhou e os avisos de habilitação. */
  workers?: { employee_id: number; name: string; hours: string; qualification_missing?: string }[];
  warnings?: string[];
}

export interface ConsumptionDTO {
  id?: number;
  production_order_id: number;
  /**
   * Apontamento que puxou este consumo. Amarrar os dois é o que permite saber
   * quanto de material foi para cada lote produzido, em vez de só para a ordem
   * inteira — é o que a rastreabilidade cobra quando uma peça volta do cliente.
   */
  appointment_id?: number;
  item_code: string;
  /** Campo correto no backend é `consumed_qty`. */
  consumed_qty: number;
  warehouse_id?: number;
  lot?: string;
  /** Dia do consumo (YYYY-MM-DD). Vazio = hoje. */
  consumption_date?: string;
  notes?: string;
}

export interface OperationDTO {
  execution_history?: { id: number; status: string; actor: string; occurred_at: string }[];
  /**
   * Pendências que não impedem a ordem de existir — hoje, etapa marcada como
   * ponto de inspeção sem plano ativo. A ordem é criada assim mesmo; recusá-la
   * pararia a fábrica por uma lacuna de cadastro do módulo de qualidade.
   */
  warnings?: string[];
  can_start?: boolean;
  started_at?: string;
  completed_at?: string;
  actual_hours?: number;
  /** Tempo padrão da etapa (roteiro): máquina/operação e preparação, em horas. */
  planned_hours?: number;
  setup_hours?: number;
  /** Em andamento desde (o trecho atual, depois da última retomada): o cronômetro do posto. */
  running_since?: string;
  notes?: string;
  id?: number;
  production_order_id?: number;
  sequence?: number;
  operation_code?: number;
  description?: string;
  status?: string;
  work_center_id?: number;
  /** A etapa está com o terceiro (OS aberta no VTPS0100): anda pela OS, não pelos botões do posto. */
  service_order_code?: number;
}

export interface CostDTO {
  production_order_id?: number;
  produced_qty?: number;
  material_cost_real?: number;
  /** Máquina = preparação + máquina (horas das etapas × taxa de máquina do centro). */
  machine_cost_real?: number;
  machine_cost_std?: number;
  machine_variance?: number;
  /** Serviço de terceiros recebido (preço do pedido, da VTPS0100 ou do roteiro). */
  subcontract_cost_real?: number;
  subcontract_cost_std?: number;
  subcontract_variance?: number;
  labor_cost_real?: number;
  overhead_cost_real?: number;
  total_cost_real?: number;
  unit_cost_real?: number;
  material_cost_std?: number;
  labor_cost_std?: number;
  overhead_cost_std?: number;
  total_cost_std?: number;
  /** Desvio por componente: onde a ordem escapou do padrão. */
  material_variance?: number;
  labor_variance?: number;
  overhead_variance?: number;
  total_variance?: number;
  /** Desvio em % do padrão — é por ele que o custo olha primeiro. */
  variance_pct?: number;
  currency?: string;
  settled_at?: string;
}

export interface ScrapReturnDTO {
  scrap_item_code: string;
  warehouse_id: number;
  quantity: number;
  unit_value: number;
  lot?: string;
  notes?: string;
}

function parseOrder(raw: unknown): ProductionOrderDTO {
  const o = unwrapObject(raw);
  return {
    id: parseNum(o, 'id', 'ID'),
    order_number: parseNum(o, 'order_number', 'OrderNumber'),
    planned_order_id: parseNum(o, 'planned_order_id', 'PlannedOrderID') || null,
    item_code: parseStr(o, 'item_code', 'ItemCode'),
    mask: parseStr(o, 'mask', 'Mask'),
    planned_qty: parseNum(o, 'planned_qty', 'PlannedQty'),
    produced_qty: parseNum(o, 'produced_qty', 'ProducedQty'),
    scrapped_qty: parseNum(o, 'scrapped_qty', 'ScrappedQty'),
    status: parseStr(o, 'status', 'Status'),
    start_date: parseStr(o, 'start_date', 'StartDate') || null,
    end_date: parseStr(o, 'end_date', 'EndDate') || null,
    machine_id: parseNum(o, 'machine_id', 'MachineID') || null,
    cost_center_id: parseNum(o, 'cost_center_id', 'CostCenterID') || null,
    employee_id: parseNum(o, 'employee_id', 'EmployeeID') || null,
    priority: parseStr(o, 'priority', 'Priority') || null,
    notes: parseStr(o, 'notes', 'Notes') || null,
    is_active: parseBool(o, 'is_active', 'IsActive'),
    cost_pending: parseStr(o, 'cost_pending', 'CostPending') || undefined,
    item_revision: parseStr(o, 'item_revision') || undefined,
    warnings: Array.isArray(o['warnings']) ? (o['warnings'] as unknown[]).map(String) : undefined,
    origin: parseOrigin(o['origin']),
  };
}

function parseOrigin(raw: unknown): ProductionOrderOrigin | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const o = unwrapObject(raw);
  const nums = (v: unknown) => (Array.isArray(v) ? v.map(Number).filter((n) => Number.isFinite(n) && n > 0) : []);
  const opt = (k: string) => parseNum(o, k) || undefined;
  return {
    item_business_code: parseStr(o, 'item_business_code'),
    item_name: parseStr(o, 'item_name'),
    customer_code: opt('customer_code'),
    customer_name: parseStr(o, 'customer_name') || undefined,
    project_id: opt('project_id'),
    project_code: parseStr(o, 'project_code') || undefined,
    project_name: parseStr(o, 'project_name') || undefined,
    sales_orders: nums(o['sales_orders']),
    demands: nums(o['demands']),
    parent_order_id: opt('parent_order_id'),
    parent_planned_order: opt('parent_planned_order'),
    parent_item: parseStr(o, 'parent_item') || undefined,
    root_order_id: opt('root_order_id'),
    root_item: parseStr(o, 'root_item') || undefined,
    level: parseNum(o, 'level'),
    children: parseNum(o, 'children'),
  };
}

function parseAppointment(raw: unknown): AppointmentDTO {
  const o = unwrapObject(raw);
  return {
    id: parseNum(o, 'id', 'ID'),
    production_order_id: parseNum(o, 'production_order_id', 'ProductionOrderID'),
    produced_qty: parseNum(o, 'produced_qty', 'ProducedQty'),
    scrapped_qty: parseNum(o, 'scrapped_qty', 'ScrappedQty'),
    scrap_reason: parseStr(o, 'scrap_reason', 'ScrapReason') || undefined,
    appointment_date: parseStr(o, 'appointment_date', 'AppointmentDate') || undefined,
    machine_id: parseNum(o, 'machine_id', 'MachineID') || undefined,
    employee_id: parseNum(o, 'employee_id', 'EmployeeID') || undefined,
    workers: Array.isArray(o.crew) ? (o.crew as AppointmentDTO['workers']) : undefined,
    warnings: Array.isArray(o.warnings) ? (o.warnings as string[]) : undefined,
  };
}

function parseConsumption(raw: unknown): ConsumptionDTO {
  const o = unwrapObject(raw);
  return {
    id: parseNum(o, 'id', 'ID'),
    production_order_id: parseNum(o, 'production_order_id', 'ProductionOrderID'),
    item_code: parseStr(o, 'item_code', 'ItemCode'),
    consumed_qty: parseNum(o, 'consumed_qty', 'ConsumedQty'),
    warehouse_id: parseNum(o, 'warehouse_id', 'WarehouseID') || undefined,
    lot: parseStr(o, 'lot', 'Lot') || undefined,
    consumption_date: parseStr(o, 'consumption_date', 'ConsumptionDate') || undefined,
    appointment_id: parseNum(o, 'appointment_id', 'AppointmentID') || undefined,
  };
}

function parseOperation(raw: unknown): OperationDTO {
  const o = unwrapObject(raw);
  return {
    warnings: unwrapArray(o.warnings).map((aviso) => String(aviso)).filter(Boolean),
    execution_history: unwrapArray(o.execution_history).map((rawEvent) => {
      const event = unwrapObject(rawEvent);
      return { id: parseNum(event, 'id'), status: parseStr(event, 'status'), actor: parseStr(event, 'actor'), occurred_at: parseStr(event, 'occurred_at') };
    }),
    id: parseNum(o, 'id', 'ID'),
    production_order_id: parseNum(o, 'production_order_id', 'ProductionOrderID'),
    sequence: parseNum(o, 'sequence', 'Sequence'),
    operation_code: parseNum(o, 'operation_code', 'OperationCode'),
    description: parseStr(o, 'operation_name', 'OperationName', 'description', 'Description'),
    can_start: parseBool(o, 'can_start', 'CanStart'),
    started_at: parseStr(o, 'started_at', 'StartedAt'),
    completed_at: parseStr(o, 'completed_at', 'CompletedAt'),
    actual_hours: parseNum(o, 'actual_hours', 'ActualHours'),
    planned_hours: parseNum(o, 'planned_hours', 'PlannedHours'),
    setup_hours: parseNum(o, 'setup_hours', 'SetupHours'),
    running_since: parseStr(o, 'running_since') || undefined,
    notes: parseStr(o, 'notes', 'Notes'),
    status: parseStr(o, 'status', 'Status'),
    work_center_id: parseNum(o, 'work_center_id', 'WorkCenterID') || undefined,
    service_order_code: parseNum(o, 'service_order_code') || undefined,
  };
}

function parseCost(raw: unknown): CostDTO {
  const o = unwrapObject(raw);
  return {
    production_order_id: parseNum(o, 'production_order_id', 'ProductionOrderID'),
    produced_qty: parseNum(o, 'produced_qty', 'ProducedQty'),
    material_cost_real: parseNum(o, 'material_cost_real', 'MaterialCostReal'),
    machine_cost_real: parseNum(o, 'machine_cost_real'),
    machine_cost_std: parseNum(o, 'machine_cost_std'),
    machine_variance: parseNum(o, 'machine_variance'),
    subcontract_cost_real: parseNum(o, 'subcontract_cost_real'),
    subcontract_cost_std: parseNum(o, 'subcontract_cost_std'),
    subcontract_variance: parseNum(o, 'subcontract_variance'),
    labor_cost_real: parseNum(o, 'labor_cost_real', 'LaborCostReal'),
    overhead_cost_real: parseNum(o, 'overhead_cost_real', 'OverheadCostReal'),
    total_cost_real: parseNum(o, 'total_cost_real', 'TotalCostReal'),
    unit_cost_real: parseNum(o, 'unit_cost_real', 'UnitCostReal'),
    material_cost_std: parseNum(o, 'material_cost_std', 'MaterialCostStd'),
    labor_cost_std: parseNum(o, 'labor_cost_std', 'LaborCostStd'),
    overhead_cost_std: parseNum(o, 'overhead_cost_std', 'OverheadCostStd'),
    total_cost_std: parseNum(o, 'total_cost_std', 'TotalCostStd'),
    material_variance: parseNum(o, 'material_variance', 'MaterialVariance'),
    labor_variance: parseNum(o, 'labor_variance', 'LaborVariance'),
    overhead_variance: parseNum(o, 'overhead_variance', 'OverheadVariance'),
    total_variance: parseNum(o, 'total_variance', 'TotalVariance'),
    variance_pct: parseNum(o, 'variance_pct', 'VariancePct'),
    currency: parseStr(o, 'currency', 'Currency') || undefined,
    settled_at: parseStr(o, 'settled_at', 'SettledAt') || undefined,
  };
}

// ─── OF: capa e ciclo de vida ─────────────────────────────────────────────────

export async function listProductionOrders(): Promise<ProductionOrderDTO[]> {
  const { data } = await httpClient.get(`${BASE}/list`);
  return unwrapArray(data).map(parseOrder);
}
export async function getProductionOrder(id: number): Promise<ProductionOrderDTO> {
  const { data } = await httpClient.get(`${BASE}/${id}`);
  return parseOrder(data);
}
/** Reapura pela regra atual todas as OFs da empresa que já têm custo apurado (ADMIN). */
export async function reapurarCustos(): Promise<{ reapuradas: number; falhas?: string[] }> {
  const { data } = await httpClient.post(`${BASE}/costs/resettle`, {});
  const o = unwrapObject(data);
  return { reapuradas: parseNum(o, 'reapuradas'), falhas: unwrapArray(o.falhas).map(String) };
}
/** Ordem de fabricação impressa: etapas, material por etapa, ferramentas e serviços em terceiro. */
export async function baixarFichaDaOrdem(id: number): Promise<void> {
  const resp = await httpClient.get(`${BASE}/${id}/pdf`, { responseType: 'blob' });
  downloadResponse(resp.data as Blob, resp.headers as Record<string, unknown>, `OF-${id}.pdf`);
}
export async function createProductionOrder(dto: ProductionOrderDTO): Promise<ProductionOrderDTO> {
  const { data } = await httpClient.post(`${BASE}/create`, dto);
  return parseOrder(data);
}
/** Cliente e projeto da OF (vale também com a OF em produção). Vazio = sem. */
export async function setProductionOrderOrigin(id: number, origem: { customer_code?: number | null; project_code?: string | null }): Promise<ProductionOrderDTO> {
  const { data } = await httpClient.put(`${BASE}/${id}/origin`, {
    customer_code: origem.customer_code ?? 0,
    project_code: origem.project_code ?? '',
  });
  return parseOrder(data);
}
export async function startProductionOrder(id: number): Promise<ProductionOrderDTO> {
  const { data } = await httpClient.post(`${BASE}/${id}/start`, {});
  return parseOrder(data);
}
/**
 * Entrega de produção: o acabado entra no estoque. Só a entrega com `final`
 * conclui a ordem — a tela antiga nunca mandava, e nenhuma OF chegava a
 * "Concluída" (nem podia ser encerrada). A chave de idempotência é por clique:
 * sem ela o backend deduz uma chave de OF + dia + quantidade, e duas entregas
 * iguais no mesmo dia viravam uma só.
 */
export async function completeProductionOrder(id: number, opts: { warehouseId?: number; lot?: string; quantity?: number; final?: boolean; series?: string[] } = {}): Promise<ProductionOrderDTO> {
  const body: Obj = { final: Boolean(opts.final), idempotency_key: crypto.randomUUID() };
  if (opts.series && opts.series.length > 0) body.numeros_serie = opts.series;
  if (opts.warehouseId !== undefined) body.warehouse_id = opts.warehouseId;
  if (opts.lot) body.lot = opts.lot;
  if (opts.quantity !== undefined) body.quantity = String(opts.quantity);
  const { data } = await httpClient.post(`${BASE}/${id}/complete`, body);
  return parseOrder(data);
}
export async function closeProductionOrder(id: number): Promise<ProductionOrderDTO> {
  const { data } = await httpClient.post(`${BASE}/${id}/close`, {});
  return parseOrder(data);
}
export async function cancelProductionOrder(id: number): Promise<ProductionOrderDTO> {
  const { data } = await httpClient.post(`${BASE}/${id}/cancel`, {});
  return parseOrder(data);
}

// ─── Apontamentos e consumos ─────────────────────────────────────────────────

/**
 * O backend exige `Idempotency-Key` no apontamento desde a v1.1.12 — é o que
 * impede o duplo clique do chão de fábrica de virar dois apontamentos. Sem o
 * cabeçalho a API recusava com 422 e não havia como apontar pela VPRO0900.
 */
export async function appointProduction(dto: AppointmentDTO): Promise<AppointmentDTO> {
  const { workers: _w, warnings: _a, ...body } = dto;
  void _w; void _a;
  const { data } = await httpClient.post(`${BASE}/appointment`, body, { headers: { 'Idempotency-Key': crypto.randomUUID() } });
  return parseAppointment(data);
}
export async function addConsumption(dto: ConsumptionDTO): Promise<ConsumptionDTO> {
  const { data } = await httpClient.post(`${BASE}/consumption`, dto);
  return parseConsumption(data);
}
export async function listAppointments(id: number): Promise<AppointmentDTO[]> {
  const { data } = await httpClient.get(`${BASE}/${id}/appointments`);
  return unwrapArray(data).map(parseAppointment);
}
export async function listConsumptions(id: number): Promise<ConsumptionDTO[]> {
  const { data } = await httpClient.get(`${BASE}/${id}/consumptions`);
  return unwrapArray(data).map(parseConsumption);
}

// ─── Operações da OF (§2) ────────────────────────────────────────────────────

export async function explodeOperations(id: number): Promise<OperationDTO[]> {
  const { data } = await httpClient.post(`${BASE}/operations/explode`, { order_id: id });
  return unwrapArray(data).map(parseOperation);
}
export async function listOperations(id: number): Promise<OperationDTO[]> {
  const { data } = await httpClient.get(`${BASE}/${id}/operations`);
  return unwrapArray(data).map(parseOperation);
}
/**
 * Avança uma operação da OF. Corpo:
 * `{operation_id, status, actual_hours, produced_qty, reason}`.
 * Pausa e interrupção exigem motivo. Retomar preserva o início original.
 * Conclusão libera as sucessoras; a entrega de produção atualiza o estoque.
 *
 * `actual_hours` e `produced_qty` são o que **gasta a vida útil da ferramenta**
 * ao concluir a etapa: ferramenta medida em horas consome as horas apontadas;
 * medida em golpes/peças consome as peças produzidas. Enviar zero nos dois — o
 * que a tela fazia — faz o backend pular o consumo inteiro (`amount <= 0`), e a
 * ferramenta nunca chega ao limite de troca.
 */
export async function advanceOperation(operationId: number, status = 'IN_PROGRESS', actualHours = 0, reason = '', producedQty = 0,
  quem: { employee_id?: number; pin?: string } = {}): Promise<Obj> {
  // Sem operador, as horas ficam com o funcionário do próprio login (se houver).
  const { data } = await httpClient.post(`${BASE}/operations/advance`, {
    operation_id: operationId, status, actual_hours: actualHours, produced_qty: producedQty, reason,
    ...(quem.employee_id ? { employee_id: quem.employee_id, pin: quem.pin || undefined } : {}),
  });
  return unwrapObject(data);
}

// ─── Custo (§3) e Sucata (§4) ────────────────────────────────────────────────

export async function settleCost(id: number): Promise<CostDTO> {
  const { data } = await httpClient.post(`${BASE}/${id}/settle-cost`, {});
  return parseCost(data);
}
export async function getCost(id: number): Promise<CostDTO> {
  const { data } = await httpClient.get(`${BASE}/${id}/cost`);
  return parseCost(data);
}
export async function scrapReturn(id: number, dto: ScrapReturnDTO): Promise<Obj> {
  const { data } = await httpClient.post(`${BASE}/${id}/scrap-return`, dto);
  return unwrapObject(data);
}

// ─── Controle de materiais da OF (MRP) ───────────────────────────────────────
// Quantidades decimais são enviadas como string (ex.: "10.500000"), como no backend.

export type MaterialKind = 'DEMAND' | 'BACKFLUSH' | 'MANUAL';
export type MovementKind = 'REQUISITION' | 'RETURN';

export interface MaterialDTO {
  id?: number;
  production_order_id?: number;
  kind?: MaterialKind;
  item_code: string;
  /**
   * Item que este material substitui na estrutura. Quando a fábrica troca um
   * componente por outro (faltou o parafuso M6, entrou o M8), registrar a troca
   * é o que explica depois por que a ordem consumiu algo que não está na BOM.
   */
  substituted_item_code?: string;
  quantity: number | string;
  warehouse_id?: number;
  automatic_issue?: boolean;
  allocated_qty?: number;
  balance?: number;
  /** Etapa do roteiro (sequência) em que o material entra; vazio = sem etapa definida. */
  route_operation_sequence?: number;
}

export interface LotAllocation {
  warehouse_id: number;
  lot: string;
  address?: string;
  quantity: number | string;
}

export interface ScrapDestinationDTO {
  id?: number;
  production_order_id: number;
  destination_kind?: 'DEMAND' | 'FREE';
  production_order_material_id?: number;
  scrap_item_code: string;
  warehouse_id: number;
  lot?: string;
  address?: string;
  return_quantity?: number | string;
  scrap_quantity?: number | string;
  source_uom?: string;
  scrap_uom?: string;
  destination_date?: string;
}

function parseMaterial(raw: unknown): MaterialDTO {
  const o = unwrapObject(raw);
  return {
    id: parseNum(o, 'id', 'ID'),
    production_order_id: parseNum(o, 'production_order_id', 'ProductionOrderID'),
    kind: (parseStr(o, 'kind', 'Kind') || undefined) as MaterialKind | undefined,
    item_code: parseStr(o, 'item_code', 'ItemCode'),
    quantity: parseNum(o, 'quantity', 'Quantity'),
    warehouse_id: parseNum(o, 'warehouse_id', 'WarehouseID') || undefined,
    automatic_issue: parseBool(o, 'automatic_issue', 'AutomaticIssue'),
    substituted_item_code: parseStr(o, 'substituted_item_code', 'SubstitutedItemCode') || undefined,
    allocated_qty: parseNum(o, 'AttendedQuantity', 'attended_quantity'),
    balance: parseNum(o, 'balance', 'Balance'),
    route_operation_sequence: parseNum(o, 'route_operation_sequence', 'RouteOperationSequence') || undefined,
  };
}

export async function listMaterials(id: number): Promise<MaterialDTO[]> {
  const { data } = await httpClient.get(`${BASE}/${id}/materials`);
  return unwrapArray(data).map(parseMaterial);
}
/** COMPLETA, PARCIAL (há saldo, mas não para tudo), SEM_SALDO ou SEM_LISTA. */
export type MaterialAvailabilityStatus = 'COMPLETA' | 'PARCIAL' | 'SEM_SALDO' | 'SEM_LISTA';
export interface MaterialAvailabilityLine {
  material_id: number;
  item_code: string;
  /** Código do item que o usuário conhece (o de negócio). */
  business_code?: string;
  description: string;
  uom?: string;
  warehouse_id?: number;
  required: number;
  issued: number;
  remaining: number;
  free_stock: number;
  /** O que as OFs abertas que estão na frente vão consumir do mesmo saldo. */
  committed_earlier: number;
  /** A peça que a OF filha entregou reservada para esta OF (fora do livre, mas é dela). */
  reserved_for_order: number;
  /** Saldo dos pedidos de compra aprovados (a caminho), na unidade de estoque. Não entra no disponível. */
  incoming_purchase: number;
  /** Primeira entrega prevista desses pedidos (AAAA-MM-DD). */
  next_arrival?: string;
  /** Número do pedido de compra da próxima chegada: de quem cobrar. */
  next_arrival_order?: number;
  /** Já chegou, mas está parado na inspeção. */
  in_inspection: number;
  available: number;
  shortage: number;
  status: MaterialAvailabilityStatus;
}
export interface MaterialAvailability {
  production_order_id: number;
  status: MaterialAvailabilityStatus;
  items: number;
  missing_items: number;
  lines: MaterialAvailabilityLine[];
}
function parseAvailability(raw: unknown): MaterialAvailability {
  const o = unwrapObject(raw);
  const linhas = Array.isArray(o['lines']) ? (o['lines'] as unknown[]) : [];
  return {
    production_order_id: parseNum(o, 'production_order_id'),
    status: (parseStr(o, 'status') || 'SEM_LISTA') as MaterialAvailabilityStatus,
    items: parseNum(o, 'items'), missing_items: parseNum(o, 'missing_items'),
    lines: linhas.map((r) => {
      const l = unwrapObject(r);
      return {
        material_id: parseNum(l, 'material_id'), item_code: parseStr(l, 'item_code'), business_code: parseStr(l, 'business_code') || undefined, description: parseStr(l, 'description'),
        uom: parseStr(l, 'uom') || undefined, warehouse_id: parseNum(l, 'warehouse_id') || undefined,
        required: parseNum(l, 'required'), issued: parseNum(l, 'issued'), remaining: parseNum(l, 'remaining'),
        free_stock: parseNum(l, 'free_stock'), committed_earlier: parseNum(l, 'committed_earlier'), reserved_for_order: parseNum(l, 'reserved_for_order'),
        incoming_purchase: parseNum(l, 'incoming_purchase'), next_arrival: parseStr(l, 'next_arrival') || undefined, next_arrival_order: parseNum(l, 'next_arrival_order') || undefined, in_inspection: parseNum(l, 'in_inspection'),
        available: parseNum(l, 'available'), shortage: parseNum(l, 'shortage'),
        status: (parseStr(l, 'status') || 'COMPLETA') as MaterialAvailabilityStatus,
      };
    }),
  };
}
/**
 * Faltas de material da OF antes de liberar: para cada material, o que falta
 * baixar, o saldo livre depois das OFs que estão na frente e quanto falta.
 */
export async function getMaterialAvailability(id: number): Promise<MaterialAvailability> {
  const { data } = await httpClient.get(`${BASE}/${id}/material-availability`);
  return parseAvailability(data);
}
/** Ordem (OF ou planejada ainda sem OF) de um elo da cadeia de fabricação. */
export interface ChainOrder {
  planned_order_code?: number;
  /** Sem OF: a ordem planejada ainda não foi liberada. */
  production_order_id?: number;
  item_code: string;
  business_code?: string;
  description: string;
  status: string;
  quantity: number;
  produced: number;
  /** Na filha: quanto da peça dela está reservado para a OF consultada. */
  reserved: number;
}
export interface ChainSalesOrder {
  sales_order_code: number;
  sales_order_number: number;
  sequence?: number;
  customer: string;
}
/** Demanda independente (sem pedido de venda) que a OF atende, direto ou pela OF pai. */
export interface ChainDemand {
  demand_code: number;
  /** ESTOQUE, REPOSICAO, AMOSTRA… */
  reason: string;
  reason_label: string;
  item_code: string;
  business_code?: string;
  description: string;
  quantity: number;
  demand_date: string;
  status: string;
}
/** Cadeia da OF: pedidos e demandas que ela atende, OFs pai que ela abastece e OFs filhas dos componentes fabricados. */
export interface ProductionChain {
  sales_orders: ChainSalesOrder[];
  independent_demands: ChainDemand[];
  parents: ChainOrder[];
  children: ChainOrder[];
}
function parseChainOrder(raw: unknown): ChainOrder {
  const o = unwrapObject(raw);
  return {
    planned_order_code: parseNum(o, 'planned_order_code') || undefined,
    production_order_id: parseNum(o, 'production_order_id') || undefined,
    item_code: parseStr(o, 'item_code'), business_code: parseStr(o, 'business_code') || undefined,
    description: parseStr(o, 'description'), status: parseStr(o, 'status'),
    quantity: parseNum(o, 'quantity'), produced: parseNum(o, 'produced'), reserved: parseNum(o, 'reserved'),
  };
}
export async function getProductionChain(id: number): Promise<ProductionChain> {
  const { data } = await httpClient.get(`${BASE}/${id}/chain`);
  const o = unwrapObject(data);
  const lista = (k: string) => (Array.isArray(o[k]) ? (o[k] as unknown[]) : []);
  return {
    sales_orders: lista('sales_orders').map((r) => {
      const p = unwrapObject(r);
      return { sales_order_code: parseNum(p, 'sales_order_code'), sales_order_number: parseNum(p, 'sales_order_number'),
        sequence: parseNum(p, 'sequence') || undefined, customer: parseStr(p, 'customer') };
    }),
    independent_demands: lista('independent_demands').map((r) => {
      const p = unwrapObject(r);
      return { demand_code: parseNum(p, 'demand_code'), reason: parseStr(p, 'reason'), reason_label: parseStr(p, 'reason_label'),
        item_code: parseStr(p, 'item_code'), business_code: parseStr(p, 'business_code') || undefined, description: parseStr(p, 'description'),
        quantity: parseNum(p, 'quantity'), demand_date: parseStr(p, 'demand_date'), status: parseStr(p, 'status') };
    }),
    parents: lista('parents').map(parseChainOrder),
    children: lista('children').map(parseChainOrder),
  };
}
/** OF filha que ainda não terminou: o componente dela ainda não está pronto. */
export function filhaPendente(f: ChainOrder): boolean {
  return !f.production_order_id || !['COMPLETED', 'CLOSED', 'CANCELLED'].includes(f.status);
}
/** Resumo de faltas de várias OFs (selo da lista). */
export async function getMaterialAvailabilitySummary(ids: number[]): Promise<Record<number, MaterialAvailability>> {
  if (ids.length === 0) return {};
  const { data } = await httpClient.get(`${BASE}/material-availability`, { params: { ids: ids.join(',') } });
  const out: Record<number, MaterialAvailability> = {};
  for (const r of unwrapArray(data)) { const a = parseAvailability(r); out[a.production_order_id] = a; }
  return out;
}
export async function addMaterial(dto: MaterialDTO): Promise<MaterialDTO> {
  const { data } = await httpClient.post(`${BASE}/materials`, { kind: 'DEMAND', ...dto, created_by: currentUserId() });
  return parseMaterial(data);
}
export async function replaceMaterial(materialId: number, replacements: Array<{ item_code: string; quantity: number | string; warehouse_id?: number }>): Promise<Obj> {
  const { data } = await httpClient.post(`${BASE}/materials/replace`, { material_id: materialId, replacements, created_by: currentUserId() });
  return unwrapObject(data);
}
export async function deleteMaterial(materialId: number): Promise<void> {
  await httpClient.delete(`${BASE}/materials/${materialId}`);
}
/** Aloca lotes a um material. `allocations` vazio → seleção automática por data/código. */
export async function allocateLots(materialId: number, movementKind: MovementKind, allocations: LotAllocation[] = [], confirmPartial = false): Promise<Obj> {
  const { data } = await httpClient.post(`${BASE}/materials/lots`, {
    material_id: materialId, movement_kind: movementKind, confirm_partial: confirmPartial, allocations, created_by: currentUserId(),
  });
  return unwrapObject(data);
}
export async function allocateLotsBatch(materialIds: number[], movementKind: MovementKind, lots: LotAllocation[]): Promise<Obj> {
  const { data } = await httpClient.post(`${BASE}/materials/lots/batch`, {
    material_ids: materialIds, movement_kind: movementKind, lots, created_by: currentUserId(),
  });
  return unwrapObject(data);
}

// ─── Destinos de sucata / retorno de componentes ──────────────────────────────

export async function addScrapDestination(dto: ScrapDestinationDTO): Promise<Obj> {
  const { data } = await httpClient.post(`${BASE}/scrap-destinations`, { ...dto, created_by: currentUserId() });
  return unwrapObject(data);
}
export async function updateScrapDestination(destinationId: number, dto: ScrapDestinationDTO): Promise<Obj> {
  const { data } = await httpClient.put(`${BASE}/scrap-destinations/${destinationId}`, { ...dto, created_by: currentUserId() });
  return unwrapObject(data);
}
export async function deleteScrapDestination(destinationId: number): Promise<void> {
  await httpClient.delete(`${BASE}/scrap-destinations/${destinationId}`);
}

// ─── Configurações e manutenção operacional da OF ─────────────────────────────

export async function configureWMS(warehouseId: number, isWms: boolean, intermediateOutWarehouseId?: number): Promise<Obj> {
  const { data } = await httpClient.put(`${BASE}/wms-settings`, {
    warehouse_id: warehouseId, is_wms: isWms, intermediate_out_warehouse_id: intermediateOutWarehouseId,
  });
  return unwrapObject(data);
}
export async function configureTemporaryLot(productionOrderId: number, lot: string, manufacturedOn?: string, expiresOn?: string): Promise<Obj> {
  const { data } = await httpClient.put(`${BASE}/temporary-lot`, {
    production_order_id: productionOrderId, lot, manufactured_on: manufacturedOn, expires_on: expiresOn,
  });
  return unwrapObject(data);
}
/** Manutenção da OF (enquanto sem movimentação): qtd/datas/prioridade/notas. */
export async function maintainProductionOrder(id: number, patch: Partial<Pick<ProductionOrderDTO, 'planned_qty' | 'start_date' | 'end_date' | 'priority' | 'notes'>>): Promise<ProductionOrderDTO> {
  const { data } = await httpClient.put(`${BASE}/${id}`, patch);
  return parseOrder(data);
}
export async function listMaintenance(id?: number): Promise<ProductionOrderDTO[]> {
  const { data } = await httpClient.get(`${BASE}/maintenance`, { params: id ? { id } : undefined });
  return unwrapArray(data).map(parseOrder);
}
export async function getOperationalConsultation(id: number): Promise<Obj> {
  const { data } = await httpClient.get(`${BASE}/${id}/operational`);
  return unwrapObject(data);
}
export async function listDeliveryCandidates(params: Obj = {}): Promise<Obj[]> {
  const { data } = await httpClient.get(`${BASE}/delivery-candidates`, { params });
  return unwrapArray(data).map(unwrapObject);
}

export type ProductionScanAction = 'RESOLVER' | 'INICIAR' | 'APONTAR' | 'CONCLUIR';
export interface ProductionScanToken {
  token: string;
  barcode_value: string;
  production_order_id: number;
  operation_id?: number;
  valid_until?: string;
}
export interface ProductionScanDTO {
  token: string;
  action: ProductionScanAction;
  idempotency_key: string;
  device_id: string;
  employee_id?: number;
  /** Crachá lido no posto (no lugar de employee_id) e o PIN, quando exigido. */
  badge?: string;
  pin?: string;
  good_quantity?: string;
  scrap_quantity?: string;
  hours?: string;
  scrap_reason?: string;
  complete_operation?: boolean;
  /** Máquina do apontamento (opcional). */
  machine_id?: number;
}
/** Material que a leitura baixou do estoque (baixa automática). */
export interface ProductionScanIssue { item_code: string; quantity: string; warehouse_id: number }
export interface ProductionScanResult {
  next_action?: string;
  message?: string;
  production_order_id: number;
  operation_id?: number;
  order_number?: string;
  status?: string;
  operation_status?: string;
  replayed?: boolean;
  auto_issues?: ProductionScanIssue[];
  /** Avisos de habilitação (a empresa só avisa, não bloqueia). */
  warnings?: string[];
}
export async function createProductionScanToken(dto: { production_order_id: number; operation_id?: number; valid_until?: string }): Promise<ProductionScanToken> {
  const { data } = await httpClient.post('/api/production-order/scanner/tokens', dto);
  return unwrapObject(data) as unknown as ProductionScanToken;
}
export async function scanProductionOrder(dto: ProductionScanDTO): Promise<ProductionScanResult> {
  const { data } = await httpClient.post('/api/production-order/scanner/scan', dto);
  return unwrapObject(data) as unknown as ProductionScanResult;
}

// ── Estoque da manufatura (aba Manufatura da VENT0800; era a VPRO1100) ──
/** A = sistema escolhe o lote, I = operador informa, E = estorno ao lote de origem. */
export async function configureManufacturingStock(dto: { lot_return_mode: 'A' | 'I' | 'E'; auto_issue_lots: boolean; movement_from?: string; movement_to?: string }): Promise<void> {
  await httpClient.put(`${BASE}/manufacturing-stock-settings`, dto);
}
export async function configureWarehouseAddress(dto: { warehouse_id: number; address: string; is_active: boolean }): Promise<void> {
  await httpClient.put(`${BASE}/warehouse-addresses`, dto);
}
export async function listWarehouseAddresses(warehouseId: number): Promise<{ address: string; is_active: boolean }[]> {
  const { data } = await httpClient.get('/api/warehouse-addresses', { params: { warehouse_id: String(warehouseId) } });
  return unwrapArray(data).map((r) => { const o = unwrapObject(r); return { address: parseStr(o, 'address', 'Address'), is_active: o.is_active !== false }; }).filter((a) => a.address);
}

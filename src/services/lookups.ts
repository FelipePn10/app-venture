import { enumLabel } from '@/utils/enumLabels';
import { useAuthStore } from '@/store/authStore';
import { aoInvalidarListas, invalidarListas } from '@/services/lookupInvalidation';
import { listProjects, SITUACAO_PROJETO } from '@/services/projectService';
import { httpClient, unwrapArray, unwrapObject, parseNum, parseStr } from '@/services/fiscalShared';
import { listCustomers } from '@/services/customerService';
import { listItems } from '@/services/itemService';
import { listSalesOrders } from '@/services/salesOrderService';
import { listSuppliers, listSupplierTypes } from '@/services/supplierService';
import { listRepresentatives, listRepresentativeSalesPlans } from '@/services/representativeService';
import { listShippingCarriers } from '@/services/shippingCarrierService';
import { nomeDoCliente } from '@/services/preferenciasService';
import { listarGrupos, listarModificadores } from '@/services/pdmService';
import { listMachines } from '@/services/machineService';
import { listConsumers, listCalls as listConsumerCalls } from '@/services/consumerServiceService';
import { listRecurringSales } from '@/services/recurringSalesService';
import { listCalls as listTechnicalCalls } from '@/services/technicalAssistanceService';
import { listEmployees, listEmployeesByRole } from '@/services/employeeService';
import { listOperations } from '@/services/manufacturingRoutingService';
import { listCrpPlans } from '@/services/crpService';
import { listPriceTables } from '@/services/purchasingMasterService';
import { listOrders } from '@/services/purchaseOrderService';

/**
 * Fontes de dados para o componente <LookupField>: em vez de o usuário digitar
 * o ID de cliente/estabelecimento/item/depósito de cabeça, ele escolhe de uma
 * lista pesquisável dos registros cadastrados.
 *
 * Cada loader devolve `LookupOption[]` já normalizado e é cacheado por sessão
 * (a primeira abertura busca; as seguintes reusam). Falha de rede → lista vazia
 * (o campo continua utilizável e o usuário vê "nenhum registro").
 */
export interface LookupOption {
  code: string | number;
  /** O que mostrar no lugar do código, quando o código é só a chave interna. */
  displayCode?: string | number;
  /** Rótulo principal (nome/descrição). */
  label: string;
  /** Texto extra que a busca considera, sem aparecer na lista. */
  search?: string;
  /**
   * Outros códigos do registro (código anterior, do fornecedor, GTIN…). A lista
   * mostra qual deles achou o registro, e o código digitado que for um deles não
   * vira "código informado manualmente": ele leva ao registro certo.
   */
  aliases?: { kind: string; value: string }[];
  /** Linha secundária opcional (documento, UM, cidade…). */
  sub?: string;
  /**
   * Registro desativado no cadastro. Continua vindo na lista para o campo
   * conseguir **resolver o rótulo** de um vínculo antigo, mas o
   * {@link LookupField} não o oferece para escolha — exceto quando a tela pede
   * `includeInactive` (a tela de manutenção do próprio cadastro, onde reativar
   * é o objetivo).
   */
  inactive?: boolean;
}

export type LookupLoader = () => Promise<LookupOption[]>;

/**
 * Cacheia o resultado de um loader; reset via {@link resetLookups}.
 *
 * **Só sucesso é cacheado.** A versão anterior fazia `fn().catch(() => [])`:
 * qualquer falha (token expirado, rede instável, 500) virava uma lista vazia
 * — que ficava memorizada pelo resto da sessão. O campo então dizia "Nenhum
 * registro cadastrado", que é uma afirmação falsa, e o usuário concluía que
 * precisava digitar o código na mão. Agora a falha é propagada (o campo mostra
 * o erro e oferece nova tentativa) e o memo é descartado, para a próxima
 * abertura tentar de novo.
 */

/**
 * Listas mínimas do posto (máquina, operador, depósito: código e nome). O
 * perfil OPERATOR não lê os cadastros completos — funcionário tem dado pessoal —
 * e sem estas listas a aba Apontamento da VPRO0900 não deixava apontar.
 * Os carregadores abaixo caem aqui quando o cadastro responde 403.
 */
interface ItemDoPosto { id: number; code: string; name: string; is_active: boolean }
let cadastrosDoPosto: Promise<{ machines: ItemDoPosto[]; employees: ItemDoPosto[]; warehouses: ItemDoPosto[] }> | null = null;
aoInvalidarListas(() => { cadastrosDoPosto = null; });
function doPosto() {
  if (!cadastrosDoPosto) {
    cadastrosDoPosto = httpClient.get('/api/production-order/shop-floor-lookups').then(({ data }) => {
      const o = unwrapObject(data);
      const lista = (k: string) => unwrapArray(o[k]).map(unwrapObject).map((x) => ({
        id: parseNum(x, 'id'), code: parseStr(x, 'code'), name: parseStr(x, 'name'), is_active: x['is_active'] !== false,
      }));
      return { machines: lista('machines'), employees: lista('employees'), warehouses: lista('warehouses') };
    }).catch((e) => { cadastrosDoPosto = null; throw e; });
  }
  return cadastrosDoPosto;
}
function semPermissao(e: unknown): boolean {
  const status = (e as { response?: { status?: number } })?.response?.status;
  return status === 403;
}
async function ouDoPosto<T>(principal: () => Promise<T>, posto: () => Promise<T>): Promise<T> {
  // O posto vai direto às listas dele: pedir o cadastro só para levar 403.
  if ((useAuthStore.getState().user?.role ?? '').toUpperCase() === 'OPERATOR') return posto();
  try { return await principal(); } catch (e) { if (semPermissao(e)) return posto(); throw e; }
}

function cached(fn: LookupLoader): LookupLoader {
  let promise: Promise<LookupOption[]> | null = null;
  const wrapped = () => {
    promise ??= fn().catch((erro: unknown) => {
      promise = null;
      throw erro;
    });
    return promise;
  };
  caches.push(() => { promise = null; });
  return wrapped;
}
const caches: Array<() => void> = [];
aoInvalidarListas(() => { for (const reset of caches) reset(); });

/** Invalida todos os caches de lookup, nesta janela e nas outras rotinas abertas. */
export function resetLookups(): void {
  invalidarListas();
}

// Cadastro gravado em outra tela precisa aparecer no campo de busca sem sair do
// sistema: a lista memorizada dizia "nenhum cadastrado" até o próximo login.
httpClient.interceptors.response.use((resposta) => {
  if (['post', 'put', 'patch', 'delete'].includes((resposta.config.method ?? '').toLowerCase())) resetLookups();
  return resposta;
});

/** GET genérico defensivo para endpoints sem serviço dedicado. */
async function loadEndpoint(
  path: string,
  labelKeys: string[],
  subKeys: string[] = [],
): Promise<LookupOption[]> {
  const { data } = await httpClient.get<unknown>(path);
  const out: LookupOption[] = [];
  for (const raw of unwrapArray(data)) {
    const o = unwrapObject(raw);
    if (!o) continue;
    const code = parseNum(o, 'code', 'codigo', 'Code', 'id', 'ID');
    if (code === undefined) continue;
    const label = parseStr(o, ...labelKeys) || `#${code}`;
    const sub = subKeys.length ? parseStr(o, ...subKeys) || undefined : undefined;
    out.push({ code, label, sub });
  }
  return out.sort((a, b) => String(a.code).localeCompare(String(b.code), 'pt-BR', { numeric: true }));
}

/**
 * Mesmo que `loadEndpoint`, mas a chave da opção é o `id` interno do registro.
 *
 * Para os campos `*_id` cuja coluna aponta para o id (dispositivo legal, tipo de
 * nota, CFOP, segmento…). O `loadEndpoint` prefere o `code`, e em catálogo que
 * tem os dois a tela mandava o código onde o banco espera o id: o CFOP 5102 ia
 * como id 5102 e o lançamento era gravado sem CFOP. Enquanto código e id
 * coincidiam (empresa única, catálogo sem exclusões) ninguém percebia.
 */
async function loadEndpointById(
  path: string,
  labelKeys: string[],
  subKeys: string[] = [],
  comCodigo = true,
): Promise<LookupOption[]> {
  const { data } = await httpClient.get<unknown>(path);
  const out: LookupOption[] = [];
  for (const raw of unwrapArray(data)) {
    const o = unwrapObject(raw);
    if (!o) continue;
    const id = parseNum(o, 'id', 'ID');
    if (!id) continue;
    const code = parseStr(o, 'code', 'Code', 'codigo');
    const nome = parseStr(o, ...labelKeys);
    const label = comCodigo && code ? `${code} — ${nome || 'sem descrição'}` : nome || `#${code || id}`;
    const sub = subKeys.length ? parseStr(o, ...subKeys) || undefined : undefined;
    out.push({ code: id, label, sub, inactive: o['is_active'] === false || o['IsActive'] === false });
  }
  return out.sort((a, b) => a.label.localeCompare(b.label, 'pt-BR', { numeric: true }));
}

/** Catálogos fiscais e de cadastro pela chave interna — ver `loadEndpointById`. */
export const loadCfopsById = cached(() => loadEndpointById('/api/fiscal/support/cfops/', ['description', 'Description']));
export const loadLegalDevicesById = cached(() => loadEndpointById('/api/fiscal/support/dispositivos-legais/', ['description', 'Description'], ['type', 'Type']));
export const loadInvoiceTypesById = cached(async () =>
  (await loadEndpointById('/api/customers/support/invoice-types', ['Description', 'description'], ['Type', 'type']))
    .map((o) => ({ ...o, sub: o.sub ? enumLabel(o.sub) : o.sub })));
export const loadMarketSegmentsById = cached(() => loadEndpointById('/api/customers/support/market-segments', ['description', 'Description', 'name', 'Name']));
/** Tipos de imposto pelo id (o filtro das regras da VFIS0320 grava o id). */
/** Portadores pelo id (a política comercial referencia carriers.id). */
export const loadCarriersById = cached(() => loadEndpointById('/api/customers/support/carriers', ['description', 'Description'], ['billing_type', 'BillingType']));
export const loadTaxTypesById = cached(() => loadEndpointById('/api/customers/support/tax-types', ['description', 'Description']));
/** Condição de pagamento pelo id (o fornecedor guarda o id da condição). */
export const loadPaymentConditionsById = cached(() => loadEndpointById('/api/customers/support/payment-conditions', ['description', 'Description'], ['analysis_type', 'AnalysisType']));
export const loadIcmsApuracaoLinesById = cached(() => loadEndpointById('/api/fiscal/support/linhas-apuracao-icms/', ['description', 'Description'], ['line_type']));
export const loadIcmsAdjustmentCodesById = cached(() => loadEndpointById('/api/fiscal/support/codigos-ajuste-apuracao-icms/', ['description', 'Description'], ['uf']));
export const loadCostCentersById = cached(() => loadEndpointById('/api/cost-center/list', ['description', 'Description', 'name', 'Name']));
/** Clientes pela chave interna; o nome segue a preferência do usuário (razão social ou fantasia). */
export const loadCustomersById = cached(async () => {
  const { data } = await httpClient.get<unknown>('/api/customers/');
  const out: LookupOption[] = [];
  for (const raw of unwrapArray(data)) {
    const o = unwrapObject(raw);
    const id = o ? parseNum(o, 'id', 'ID') : 0;
    if (!o || !id) continue;
    const code = parseStr(o, 'code', 'Code');
    const { nome, outro } = nomeDoCliente({ name: parseStr(o, 'name', 'Name'), trade_name: parseStr(o, 'trade_name', 'TradeName') }, `#${code || id}`);
    const doc = parseStr(o, 'document_number');
    out.push({ code: id, label: code ? `${code} — ${nome}` : nome, sub: [outro, doc].filter(Boolean).join(' · ') || undefined, search: `${outro} ${doc}`, inactive: o['is_active'] === false });
  }
  return out.sort((a, b) => a.label.localeCompare(b.label, 'pt-BR', { numeric: true }));
});
export const loadItemsById = cached(async () =>
  (await listItems()).filter((i) => i.id).map((i) => ({
    code: i.id!,
    label: `${i.code} — ${i.description || 'sem descrição'}`,
    sub: i.uom || undefined,
    inactive: i.health === 'INATIVO',
  })),
);
export const loadSuppliersById = cached(async () =>
  (await listSuppliers()).filter((s) => s.id).map((s) => ({
    code: s.id!,
    label: `${s.code} — ${s.name || s.trade_name || 'sem nome'}`,
    sub: s.document_number || undefined,
    inactive: s.is_active === false,
  })),
);

/**
 * Projetos (VPLA0120) pelo CÓDIGO, que é o que o pedido, a demanda e a OF
 * guardam. Encerrado ou cancelado não recebe vínculo novo: sai da escolha e
 * continua identificando o que já está ligado.
 */
export const loadProjects = cached(async () =>
  (await listProjects()).map((p) => ({
    code: p.code,
    label: p.name,
    sub: [p.customer_name, p.status !== 'ATIVO' ? SITUACAO_PROJETO[p.status].rotulo : ''].filter(Boolean).join(' · ') || undefined,
    search: p.customer_name ?? '',
    inactive: p.status !== 'ATIVO',
  })),
);

/**
 * Clientes. O bloqueado é o que não pode receber pedido novo — inadimplência,
 * cadastro irregular, decisão comercial. Oferecê-lo na busca convida a montar
 * um pedido inteiro que o sistema recusa no fim; ele sai da escolha e continua
 * identificando os pedidos que já existem.
 */
export const loadCustomers = cached(async () =>
  (await listCustomers()).map((c) => {
    // O nome mostrado segue a preferência do usuário; a busca acha pelos dois.
    const { nome, outro } = nomeDoCliente(c, `Cliente ${c.code}`);
    return {
      code: c.code ?? 0,
      label: nome,
      sub: [outro, c.document_number].filter(Boolean).join(' · ') || undefined,
      search: `${outro} ${c.document_number ?? ''}`,
      inactive: c.blocked === true,
    };
  }).filter((o) => o.code),
);

export const loadConsumers = cached(async () =>
  (await listConsumers()).map((consumer) => ({
    code: consumer.code ?? 0,
    label: consumer.name || `Consumidor ${consumer.code}`,
    sub: consumer.cpf || consumer.cnpj || consumer.city || undefined,
  })).filter((option) => option.code),
);

export const loadEmployees = cached(async () => ouDoPosto(async () =>
  (await listEmployees()).filter((employee) => employee.situation !== 'INACTIVE').map((employee) => ({
    code: employee.code,
    label: employee.name || `Funcionário ${employee.code}`,
    sub: employee.role || undefined,
  })),
async () => (await doPosto()).employees.filter((e) => e.is_active).map((e) => ({ code: Number(e.code) || e.code, label: e.name || `Funcionário ${e.code}` }))));

/**
 * Funcionários pela chave interna, para EXIBIR registros já gravados. A escolha
 * continua pelo código (`loadEmployees`), que o backend converte; o apontamento
 * devolve o id, e procurá-lo entre os códigos mostrava "Funcionário 1".
 */
export const loadEmployeesById = cached(async () => ouDoPosto(async () =>
  (await listEmployees()).filter((employee) => employee.id).map((employee) => ({
    code: employee.id!,
    label: employee.name || `Funcionário ${employee.code}`,
    sub: employee.role || undefined,
  })),
async () => (await doPosto()).employees.map((e) => ({ code: e.id, label: e.name || `Funcionário ${e.code}` }))));

export const loadRecurringSales = cached(async () =>
  (await listRecurringSales()).map((sale) => ({
    code: sale.code ?? 0,
    label: `Venda recorrente ${sale.code}`,
    sub: `Cliente ${sale.customer_code} · Item ${sale.item_code}`,
  })).filter((option) => option.code),
);

export const loadRecurringAdjustments = cached(async () =>
  (await listRecurringSales({ movement_type: 'ADJUSTMENT', active: true })).map((sale) => ({
    code: sale.code ?? 0,
    label: `Reajuste da venda recorrente ${sale.source_recurring_sale_code ?? sale.code}`,
    sub: `Cliente ${sale.customer_code} · Item ${sale.item_code}`,
  })).filter((option) => option.code),
);

export const loadMarketSegments = cached(() =>
  loadEndpoint('/api/customers/support/market-segments', ['description', 'Description', 'name', 'Name']),
);

export const loadSalesPlans = cached(async () =>
  (await listRepresentativeSalesPlans()).map((code) => ({ code, label: `Plano de vendas ${code}` })),
);

export const loadRepresentativeInterestClassifications = cached(() =>
  loadEndpoint('/api/representatives/interest-classifications', ['description', 'Description', 'code', 'Code'], ['mask_description', 'MaskDescription', 'mask', 'Mask']),
);

export const loadTechnicalAssistanceCalls = cached(async () =>
  (await listTechnicalCalls()).map((call) => ({
    code: call.code ?? 0,
    label: `Chamado ${call.call_number ?? call.code}`,
    sub: [call.subject, call.consumer_name].filter(Boolean).join(' · ') || undefined,
  })).filter((option) => option.code),
);

export const loadConsumerServiceCalls = cached(async () =>
  (await listConsumerCalls()).map((call) => ({
    code: call.code ?? 0,
    label: `Chamado ${call.code}`,
    sub: call.subject || undefined,
  })).filter((option) => option.code),
);

/**
 * Itens do cadastro. Os **inativos** vêm marcados, não removidos: sem eles a
 * grade de um movimento antigo voltaria a mostrar "#900500" no lugar da
 * descrição, e o campo de uma ordem já gravada pareceria vazio. Quem decide se
 * eles aparecem na lista é o {@link LookupField} — e a resposta é não, exceto
 * na tela de cadastro de item (VENT0200), que precisa abri-los para reativar.
 *
 * `FANTASMA` não é inativo: é um item de planejamento que a estrutura atravessa,
 * e ele precisa continuar selecionável.
 */
/**
 * Texto de busca de cada item além do código e do nome: código anterior,
 * referência do fabricante, código do item em cada fornecedor, GTINs e
 * atributos livres. Todo seletor de item usa isto, para quem conhece o item por
 * um desses códigos achá-lo em qualquer tela. Se falhar, a busca segue pelo
 * código e pelo nome.
 */
type BuscaDoItem = { texto: string; apelidos: { kind: string; value: string }[] };
let buscaDosItens: Promise<Map<string, BuscaDoItem>> | null = null;
aoInvalidarListas(() => { buscaDosItens = null; });
export function buscaCompletaDosItens(): Promise<Map<string, BuscaDoItem>> {
  buscaDosItens ??= httpClient.get<{ item: string; text: string; aliases?: { kind: string; value: string }[] }[]>('/api/items/governanca/busca/resumo')
    .then((r) => new Map((Array.isArray(r.data) ? r.data : []).map((a) => [a.item, { texto: a.text, apelidos: a.aliases ?? [] }])))
    .catch(() => { buscaDosItens = null; return new Map<string, BuscaDoItem>(); });
  return buscaDosItens;
}
export async function textoDeBuscaDosItens(): Promise<Map<string, string>> {
  return new Map([...(await buscaCompletaDosItens())].map(([k, v]) => [k, v.texto]));
}

/** Tanques / linhas de capacidade da promessa de entrega (cadastro em VPME0102ITE (Parâmetros)). */
export const loadCapacityLines = cached(async () => {
  const { data } = await httpClient.get('/api/delivery-promise/lines');
  return (Array.isArray(data) ? data : []).map((l: Record<string, unknown>) => ({
    code: Number(l.code),
    label: String(l.description ?? `Tanque ${l.code}`),
    sub: `${Number(l.daily_capacity ?? 0).toLocaleString('pt-BR')} ${String(l.uom ?? 'UN')}/dia`,
    inactive: l.is_active === false,
  }));
});

export const loadItems = cached(async () => {
  const [itens, busca] = await Promise.all([listItems(), buscaCompletaDosItens()]);
  return itens.map((i) => ({
    code: i.code ?? '',
    label: i.description || `Item ${i.code}`,
    sub: i.uom || undefined,
    search: busca.get(i.code ?? '')?.texto,
    aliases: busca.get(i.code ?? '')?.apelidos,
    inactive: i.health === 'INATIVO',
  })).filter((o) => o.code);
});

/** Máscaras configuradas (códigos comerciais variantes) disponíveis no tenant. */
export const loadItemMasks = cached(async () => {
  const { data } = await httpClient.get<unknown>('/api/items/with-masks');
  const masks = new Set<string>();
  const collect = (value: unknown): void => {
    if (typeof value === 'string' && value.trim()) { masks.add(value.trim()); return; }
    if (Array.isArray(value)) { value.forEach(collect); return; }
    if (!value || typeof value !== 'object') return;
    const o = value as Record<string, unknown>;
    for (const key of ['mask', 'Mask', 'masks', 'Masks', 'item_masks', 'ItemMasks', 'configured_masks']) {
      if (o[key] !== undefined) collect(o[key]);
    }
    for (const key of ['data', 'items', 'results', 'records']) {
      if (o[key] !== undefined) collect(o[key]);
    }
  };
  collect(data);
  return [...masks].sort((a, b) => a.localeCompare(b, 'pt-BR')).map((mask) => ({ code: mask, label: mask }));
});

/** Classificações de item (código comercial) disponíveis no tenant. */
export const loadItemClassifications = cached(async () => {
  const { data } = await httpClient.get<unknown>('/api/items/classifications/masks');
  const seen = new Map<string, LookupOption>();
  for (const raw of unwrapArray(data)) {
    const o = unwrapObject(raw);
    const code = parseStr(o, 'code', 'Code', 'mask', 'Mask');
    if (!code) continue;
    const label = parseStr(o, 'description', 'Description', 'mask_description', 'MaskDescription') || code;
    if (!seen.has(code)) seen.set(code, { code, label });
  }
  return [...seen.values()].sort((a, b) => String(a.code).localeCompare(String(b.code), 'pt-BR', { numeric: true }));
});

/** Características do configurador (código + descrição). */
export const loadCharacteristics = cached(async () => {
  const { data } = await httpClient.get<unknown>('/api/configurator/characteristics');
  const seen = new Map<number, LookupOption>();
  for (const raw of unwrapArray(data)) {
    const o = unwrapObject(raw);
    const id = parseNum(o, 'id', 'ID', 'code', 'Code');
    if (!id) continue;
    const code = parseStr(o, 'code', 'Code');
    const label = [code, parseStr(o, 'description', 'Description')].filter(Boolean).join(' — ') || `Característica ${id}`;
    if (!seen.has(id)) seen.set(id, { code: id, label });
  }
  return [...seen.values()].sort((a, b) => String(a.code).localeCompare(String(b.code), 'pt-BR', { numeric: true }));
});


/**
 * Máquinas do parque. A inativa é a que saiu de operação — vendida, sucateada,
 * parada para sempre. Ela continua vindo marcada para o vínculo antigo não
 * perder o nome, mas não é oferecida: planejar carga numa máquina que não existe
 * mais produz uma agenda que ninguém consegue cumprir.
 */
export const loadMachines = cached(async () =>
  (await listMachines()).map((m) => ({
    code: m.code,
    label: m.name || `Máquina ${m.code}`,
    sub: m.is_active ? 'Ativa' : 'Inativa',
    inactive: !m.is_active,
  })).filter((o) => o.code),
);

/**
 * Máquinas pela chave interna (`machines.id`). A ordem de produção e o
 * apontamento gravam o id; o `loadMachines` devolve o código da máquina, e
 * escolher "Bancada 8301" mandava 8301 onde o banco espera o id 3.
 */
/**
 * Máquinas para o terminal de parada (VPRO1200): id, código, nome e situação.
 * O perfil OPERATOR não lê o cadastro de máquinas (403) — usa a lista do posto.
 */
export interface MaquinaDoPosto { id: number; code: string; name: string; is_active: boolean }
export async function listMaquinasDoPosto(): Promise<MaquinaDoPosto[]> {
  return ouDoPosto(
    async () => (await listMachines()).map((m) => ({ id: m.id, code: String(m.code), name: m.name, is_active: m.is_active })),
    async () => (await doPosto()).machines,
  );
}

export const loadMachinesById = cached(async () => ouDoPosto(async () =>
  (await listMachines()).filter((m) => m.id).map((m) => ({
    code: m.id,
    label: `${m.code} · ${m.name || `Máquina ${m.code}`}`,
    sub: m.is_active ? 'Ativa' : 'Inativa',
    inactive: !m.is_active,
  })),
async () => (await doPosto()).machines.map((m) => ({ code: m.id, label: `${m.code} · ${m.name || `Máquina ${m.code}`}`, sub: m.is_active ? 'Ativa' : 'Inativa', inactive: !m.is_active }))));

/** Operações da biblioteca de roteiro de fabricação. */
export const loadOperations = cached(async () =>
  (await listOperations()).map((o) => ({
    code: o.id ?? 0,
    label: o.name || `Operação ${o.id}`,
    sub: o.origin || undefined,
  })).filter((o) => o.code),
);

/** Planos MRP (CRP) disponíveis para o modal da VPRO0200. */
export const loadCrpPlans = cached(async () =>
  (await listCrpPlans()).map((p) => ({
    code: p.plan_code,
    label: p.name ? `${p.plan_code} · ${p.name}` : `Plano ${p.plan_code}`,
    sub: p.calculated ? `${p.total_entries ?? 0} registro(s) calculado(s)` : 'Ainda não calculado',
  })).filter((o) => o.code),
);

export const loadEstablishments = cached(() =>
  loadEndpoint('/api/enterprise/list', ['nome_fantasia', 'razao_social', 'name', 'nome'], ['cnpj', 'matriz_cnpj', 'municipio']),
);

/**
 * Classificações fiscais (mestre fiscal) usadas nas abas Contábil e Fiscal do
 * item — o usuário escolhe da lista em vez de decorar o código.
 */
export const loadFiscalClassifications = cached(async () => {
  const { listFiscalClassifications } = await import('@/services/fiscalAdvancedService');
  const rows = await listFiscalClassifications();
  return rows.map((c) => ({
    code: String(c.code),
    label: c.description ? `${c.code} · ${c.description}` : String(c.code),
    sub: c.ncm ? `NCM ${c.ncm}` : undefined,
  })).filter((o) => o.code);
});

/**
 * Empresa padrão da operação: quando a instalação tem uma única empresa, ela é
 * assumida sozinha e o usuário não precisa (nem deve) digitar o código. Com mais
 * de uma, devolve `undefined` e a tela oferece a escolha em uma lista.
 */
export async function defaultEnterprise(): Promise<LookupOption | undefined> {
  const options = await loadEstablishments();
  return options.length === 1 ? options[0] : undefined;
}

/**
 * Grupos e modificadores do PDM — pré-requisitos do cadastro de item: sem eles
 * o `POST /api/items/create` é recusado. O modificador é identificado por `id`
 * (gerado pelo backend), não por `code`; o grupo usa `code` informado.
 */
export const loadPdmGroups = cached(async () =>
  (await listarGrupos()).map((g) => ({
    code: g.code,
    label: g.description || `Grupo ${g.code}`,
    inactive: g.is_active === false,
  })).filter((o) => o.code),
);

export const loadPdmModifiers = cached(async () =>
  (await listarModificadores()).map((m) => ({
    code: m.id ?? 0,
    label: m.description || `Modificador ${m.id}`,
    inactive: m.is_active === false,
  })).filter((o) => o.code),
);

/**
 * Itens que servem de modelo (**Item Base**) para genérico/configurado.
 *
 * Os dois sinais valem: `is_base` é o marcador novo e `nature = 2` é como a
 * base antiga registrava o mesmo fato — um item pode ser base *e* configurado,
 * e aí `nature` vale 1. Usar só o marcador deixava a lista vazia em qualquer
 * cadastro anterior à migração, e o usuário tinha de digitar o código na mão.
 *
 * Quando nenhum item está marcado, devolvemos a lista inteira em vez de um
 * modal vazio: o marcador é uma convenção de cadastro, não uma trava do
 * backend, e um campo que não abre nada é pior que um campo abrangente.
 */
export const loadBaseItems = cached(async () => {
  const [itens, busca] = await Promise.all([listItems(), buscaCompletaDosItens()]);
  const todos = itens
    .map((i) => ({
      code: i.code ?? '',
      label: i.description || `Item ${i.code}`,
      sub: i.uom || undefined,
      search: busca.get(i.code ?? '')?.texto,
      aliases: busca.get(i.code ?? '')?.apelidos,
      inactive: i.health === 'INATIVO',
      base: Boolean(i.is_base) || i.nature === 2,
    }))
    .filter((o) => o.code);
  const marcados = todos.filter((o) => o.base);
  const escolhidos = marcados.length > 0 ? marcados : todos;
  return escolhidos.map(({ code, label, sub, search, aliases, inactive }) => ({ code, label, sub, search, aliases, inactive }));
});

// A rota de listagem é `/api/warehouse/list`; `/api/warehouse` (sem sufixo) é
// 404 e deixava todo campo de almoxarifado abrindo vazio.
/**
 * Almoxarifados identificados pelo CÓDIGO — não pelo id.
 *
 * O item guarda o almoxarifado de duas formas diferentes: o almoxarifado
 * padrão (`warehouse_code`) é o id, e é assim que a OF e o estoque o leem; já
 * os de transferência e de assistência técnica têm chave estrangeira para
 * `warehouse(code)`. Usar `loadWarehouses` nesses dois gravaria o id onde o
 * banco espera o código — escolher "Almoxarifado geral" (id 8, código 1)
 * apontaria para outro almoxarifado ou violaria a chave.
 */
export const loadWarehousesByCode = cached(async () => {
  const { data } = await httpClient.get<unknown>('/api/warehouse/list');
  const out: LookupOption[] = [];
  for (const raw of unwrapArray(data)) {
    const o = unwrapObject(raw);
    if (!o) continue;
    const code = parseStr(o, 'code', 'Code');
    if (!code) continue;
    const desc = parseStr(o, 'description', 'Description', 'descricao', 'nome', 'name');
    out.push({ code, label: desc || `Almoxarifado ${code}`, sub: `código ${code}` });
  }
  return out.sort((a, b) => String(a.code).localeCompare(String(b.code), 'pt-BR', { numeric: true }));
});

/**
 * Endereços de um almoxarifado. Não é cacheado por sessão como os demais: a
 * lista depende do almoxarifado escolhido, e endereço é cadastro que muda no
 * dia a dia do galpão (bloqueio para inventário, endereço novo numa prateleira).
 *
 * Existe porque o campo era digitação livre: o endereço é cadastrado
 * (`manufacturing_warehouse_addresses`), então digitar o código à mão contraria
 * a regra do sistema e deixa passar endereço inexistente ou com erro de digitação
 * — que grava saldo num lugar que ninguém encontra depois.
 */
export function loadWarehouseAddresses(warehouseId?: number): LookupLoader {
  return async () => {
    const params = warehouseId ? { warehouse_id: String(warehouseId) } : undefined;
    const { data } = await httpClient.get<unknown>('/api/warehouse-addresses', { params });
    const out: LookupOption[] = [];
    for (const raw of unwrapArray(data)) {
      const o = unwrapObject(raw);
      if (!o) continue;
      const address = parseStr(o, 'address', 'Address');
      if (!address) continue;
      const zona = parseStr(o, 'zone', 'Zone');
      const seq = parseNum(o, 'pick_sequence', 'PickSequence');
      const partes = [zona ? `zona ${zona}` : '', seq ? `rota ${seq}` : ''].filter(Boolean);
      // O endereço é o próprio identificador; repetir código e rótulo exibiria
      // "ALM-MP-A02 — ALM-MP-A02". O rótulo carrega a zona/rota, que é o que
      // ajuda o conferente a se localizar no galpão.
      out.push({ code: address, label: partes.join(' · ') || 'endereço do almoxarifado', sub: zona ? `zona ${zona}` : '' });
    }
    return out.sort((a, b) => String(a.code).localeCompare(String(b.code), 'pt-BR', { numeric: true }));
  };
}

export const loadWarehouses = cached(async () => ouDoPosto(async () => {
  const { data } = await httpClient.get<unknown>('/api/warehouse/list');
  const out: LookupOption[] = [];
  for (const raw of unwrapArray(data)) {
    const o = unwrapObject(raw);
    if (!o) continue;
    const id = parseNum(o, 'id', 'ID');
    if (!id) continue;
    const code = parseStr(o, 'code', 'Code');
    const desc = parseStr(o, 'description', 'Description', 'descricao', 'nome', 'name');
    const label = code ? `${code} · ${desc || ''}`.replace(/ · $/, '') : (desc || `Almoxarifado ${id}`);
    out.push({ code: id, label, sub: desc || code });
  }
  return out.sort((a, b) => Number(a.code) - Number(b.code));
}, async () => (await doPosto()).warehouses.map((w) => ({ code: w.id, label: `${w.code} · ${w.name}`.replace(/ · $/, ''), sub: w.name || w.code }))));

/**
 * Tipos de operação de entrada (VFIS0360, o "TES"): natureza/CFOP de entrada e
 * o comportamento da nota (estoque, financeiro, créditos).
 */
export const loadEntryOperations = cached(async () => {
  const { data } = await httpClient.get<unknown>('/api/entry-operations');
  const out: LookupOption[] = [];
  for (const raw of unwrapArray(data)) {
    const o = unwrapObject(raw);
    if (!o) continue;
    const code = parseNum(o, 'code', 'Code');
    if (!code) continue;
    const comportamento = [
      o['movimenta_estoque'] === false ? 'sem estoque' : '',
      o['gera_financeiro'] === false ? 'sem financeiro' : '',
    ].filter(Boolean).join(' · ');
    out.push({
      code,
      label: `${parseStr(o, 'nature_operation')} · ${parseStr(o, 'description', 'Description')}`,
      sub: comportamento || undefined,
      inactive: o['is_active'] === false,
    });
  }
  return out.sort((a, b) => Number(a.code) - Number(b.code));
});

/** Ferramentas da ferramentaria, para vincular à operação sem digitar o ID. */
export const loadTools = cached(() =>
  loadEndpoint('/api/routing/tools', ['name', 'Name', 'description', 'Description'], ['code', 'Code', 'description', 'Description']),
);

// Os vínculos de roteiro e custo usam a chave interna, não o código do centro.
export const loadWorkCenters = cached(async () => {
  const { data } = await httpClient.get('/api/standard-cost/work-centers?limit=500');
  return unwrapArray(data).flatMap((raw) => {
    const row = unwrapObject(raw);
    if (!row) return [];
    const id = parseNum(row, 'id', 'ID');
    if (!id) return [];
    const code = parseStr(row, 'code', 'Code');
    const name = parseStr(row, 'name', 'Name', 'description', 'Description');
    return [{ code: id, label: [code, name].filter(Boolean).join(' · ') || `Centro ${id}` }];
  });
});

/**
 * Fornecedores. O inativo é o que a empresa deixou de comprar — por qualidade,
 * por preço ou porque fechou. Continua na lista de dados (o pedido antigo
 * precisa mostrar de quem foi) e fora da lista de escolha.
 */
export const loadSuppliers = cached(async () =>
  (await listSuppliers()).map((s) => ({
    code: s.code ?? 0,
    label: s.name || s.trade_name || `Fornecedor ${s.code}`,
    sub: s.document_number || s.trade_name || undefined,
    inactive: s.is_active === false,
  })).filter((o) => o.code),
);

/** Tipos de fornecedor: a operação de entrada pode valer só para um deles. */
export const loadSupplierTypes = cached(async () =>
  (await listSupplierTypes()).filter((t) => t.code).map((t) => ({ code: String(t.code), label: t.description, sub: t.kind })),
);
/** Tipos de fornecedor pelo id (o parâmetro de compras da VSUP0500 grava supplier_types.id); a tela mostra o código. */
export const loadSupplierTypesById = cached(async () =>
  (await listSupplierTypes()).filter((t) => t.id).map((t) => ({ code: t.id as number, displayCode: t.code ? String(t.code) : undefined, label: t.description, sub: t.kind })),
);

export const loadRepresentatives = cached(async () =>
  (await listRepresentatives({ active_status: 'ACTIVE' })).filter((r) => r.is_active !== false && !r.is_blocked).map((r) => ({
    code: r.code ?? 0,
    label: r.name || `Representante ${r.code}`,
    sub: r.document_number || r.state || undefined,
  })).filter((o) => o.code),
);

/**
 * Cadastros de apoio comerciais (`/api/customers/support/*`). O backend serializa
 * essas entidades sem tags JSON, por isso os campos chegam em PascalCase.
 */
/** Centros de custo, para o rateio contábil do item comprado. */
export const loadCostCenters = cached(() =>
  loadEndpoint('/api/cost-center/list', ['description', 'Description', 'name', 'Name'], ['code', 'Code']),
);

/** Transportadoras (VEXP): a chave é o id do cadastro; o código mostrado é o do fornecedor. */
// Inativas vêm marcadas: saem da escolha, mas a carga, o pedido e o cliente
// antigos continuam mostrando o nome da transportadora em vez do id.
export const loadShippingCarriers = cached(async () =>
  (await listShippingCarriers()).filter((c) => c.id).map((c) => ({
    code: c.id ?? 0,
    displayCode: c.supplier_code,
    label: c.supplier_name || `Transportadora ${c.supplier_code}`,
    sub: c.supplier_document || undefined,
    inactive: c.is_active === false,
  })),
);

export const loadCarriers = cached(() =>
  loadEndpoint('/api/customers/support/carriers', ['Description', 'description'], ['BillingType', 'billing_type']),
);

/** Dispositivos legais (a base legal citada na nota). */
export const loadLegalDevices = cached(() =>
  loadEndpoint('/api/fiscal/support/dispositivos-legais/', ['description', 'Description'], ['type', 'Type']),
);

/** Tipos de nota fiscal de saída, dos cadastros de apoio do cliente (VCLI0500). */
export const loadInvoiceTypes = cached(() =>
  loadEndpoint('/api/customers/support/invoice-types', ['Description', 'description'], ['Type', 'type']),
);

export const loadPaymentConditions = cached(() =>
  loadEndpoint('/api/customers/support/payment-conditions', ['Description', 'description'], ['AnalysisType', 'analysis_type']),
);

export const loadSalesTables = cached(() =>
  loadEndpoint('/api/customers/support/sales-tables', ['Description', 'description'], ['TableType', 'table_type']),
);

/**
 * Tabelas de preço de compra (VSUP0120). O vínculo do fornecedor com a empresa
 * guarda o id da tabela; o usuário escolhe pelo código e pela descrição.
 */
export const loadPurchasePriceTables = cached(async () =>
  (await listPriceTables())
    .filter((t) => t.id)
    .map((t) => ({
      code: t.id ?? 0,
      displayCode: t.code,
      label: t.description || `Tabela ${t.code ?? ''}`,
      sub: t.valid_to ? `vigente até ${t.valid_to.slice(0, 10).split('-').reverse().join('/')}` : undefined,
    })),
);

export const loadSalesPricePolicies = cached(() =>
  loadEndpoint('/api/customers/support/sales-price-policies/', ['description', 'Description'], ['policy_scope', 'PolicyScope']),
);

export const loadSalesDivisions = cached(() =>
  loadEndpoint('/api/sales-division/list', ['description', 'Description']),
);

const STATUS_PEDIDO: Record<string, string> = {
  R: 'rascunho', P: 'pedido', A: 'em análise', OA: 'orçamento em análise', OF: 'orçamento', F: 'faturado', CANCELLED: 'cancelado',
};

export const loadSalesOrders = cached(async () =>
  (await listSalesOrders()).map((o) => ({
    code: o.code ?? 0,
    label: `Pedido ${o.order_number || o.code}`,
    sub: [
      o.customer_code ? `Cliente ${o.customer_code}` : '',
      o.status ? STATUS_PEDIDO[o.status] ?? o.status : '',
      o.total_net ? `R$ ${o.total_net.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : '',
    ].filter(Boolean).join(' · ') || undefined,
    inactive: o.status === 'CANCELLED',
  })).filter((o) => o.code),
);

/**
 * Origem do pedido de compra. Um pedido raramente nasce sozinho: ele vem de uma
 * requisição, de uma cotação vencida, de um contrato de fornecimento ou de uma
 * ordem planejada do MRP. Amarrar o item do pedido à sua origem é o que permite
 * responder depois "por que compramos isso?" — é assim no FoccoERP (FPDC0200) e
 * no SAP (ME21N, campo Referência).
 */
export const loadPurchaseRequisitions = cached(() =>
  loadEndpoint('/api/purchase-requisitions', ['notes', 'Notes', 'status', 'Status'], ['status', 'Status']),
);

export const loadPurchaseQuotations = cached(() =>
  loadEndpoint('/api/purchase-quotations', ['notes', 'Notes', 'status', 'Status'], ['status', 'Status']),
);

export const loadPlannedOrders = cached(() =>
  loadEndpoint('/api/planned-order/list', ['order_type', 'OrderType'], ['status', 'Status']),
);

export const loadSupplierContracts = cached(() =>
  loadEndpoint('/api/procurement/supplier-contracts', ['contract_number', 'ContractNumber', 'description', 'Description'], ['status', 'Status']),
);

/** Contratos ATIVOS do fornecedor — os únicos que a linha do pedido aceita. */
export function loadContractsDoFornecedor(fornecedor?: number): () => Promise<LookupOption[]> {
  if (!fornecedor) return async () => [];
  return () => loadEndpoint(`/api/procurement/supplier-contracts?supplier_code=${fornecedor}&status=ACTIVE`,
    ['contract_number', 'ContractNumber', 'description', 'Description'], ['valid_to', 'ValidTo']);
}

/**
 * Ordens de fabricação. O valor é o id interno (o que as rotas da OF esperam);
 * o rótulo é o NÚMERO da OF e o item — antes mostrava só o código do item e
 * duas OFs do mesmo item eram indistinguíveis na lista.
 */
export const loadProductionOrders = cached(async () => {
  const { data } = await httpClient.get<unknown>('/api/production-order/list');
  const out: LookupOption[] = [];
  for (const raw of unwrapArray(data)) {
    const o = unwrapObject(raw);
    const id = parseNum(o, 'id', 'ID');
    if (!id) continue;
    const numero = parseStr(o, 'order_number', 'OrderNumber') || String(id);
    const item = parseStr(o, 'item_code', 'ItemCode');
    const situacao = parseStr(o, 'status', 'Status');
    out.push({ code: id, label: `OF ${numero}${item ? ` — item ${item}` : ''}`, sub: situacao || undefined });
  }
  return out;
});

/** Pedidos de compra, para amarrar o título financeiro à compra que o originou. */
/** Cargas de expedição, para ligar a nota avulsa à carga que ela acompanha. */
export const loadShipmentLoads = cached(() =>
  loadEndpoint('/api/shipments/loads', ['description', 'Description', 'status_label'], ['vehicle_plate', 'driver_name']),
);

/**
 * Pedidos de compra que podem receber material (aprovados ou recebidos em
 * parte), com o nome do fornecedor — a doca escolhe o pedido na lista em vez
 * de decorar o número. Com fornecedor, só os dele.
 */
export function loadPedidosAReceber(fornecedor?: number): LookupLoader {
  return async () => {
    const [pedidos, fornecedores] = await Promise.all([listOrders(), loadSuppliers()]);
    const nome = new Map(fornecedores.map((f) => [String(f.code), f.label]));
    const dia = (s?: string) => (s ? s.slice(0, 10).split('-').reverse().join('/') : '—');
    return pedidos
      .filter((p) => (p.status === 'APPROVED' || p.status === 'PARTIAL') && (!fornecedor || p.supplier_code === fornecedor) && p.code)
      .map((p) => ({
        code: p.code!,
        displayCode: p.order_number ?? p.code,
        label: `Pedido ${p.order_number ?? p.code} — ${nome.get(String(p.supplier_code)) ?? `fornecedor ${p.supplier_code ?? '?'}`}`,
        sub: `${p.status === 'PARTIAL' ? 'recebido em parte' : 'aprovado'} · emitido ${dia(p.emission_date)} · entrega ${dia(p.delivery_date)}`,
      }));
  };
}

export const loadPurchaseOrders = cached(() =>
  loadEndpoint('/api/purchase-order/list', ['status', 'Status'], ['emission_date', 'EmissionDate']),
);

/**
 * Funcionários de uma função específica. O cadastro de máquina usa isso para
 * oferecer só mecânicos como responsável pela manutenção — é o comportamento do
 * FoccoERP (FENG0111): a lista já vem filtrada, porque oferecer a empresa
 * inteira convida a apontar alguém que não cuida de máquina.
 */
export function loadEmployeesByRole(role: string): LookupLoader {
  return cached(async () =>
    (await listEmployeesByRole(role)).map((e) => ({
      code: e.code ?? 0,
      label: e.name || `Funcionário ${e.code}`,
      sub: e.role || undefined,
    })).filter((o) => o.code),
  );
}

/** Funcionários com o papel valendo hoje, pela chave interna (colunas `*_employee_id`). */
export function loadEmployeesByRoleId(role: string): LookupLoader {
  return cached(async () =>
    (await listEmployeesByRole(role)).filter((e) => e.id).map((e) => ({
      code: e.id!,
      label: e.name || `Funcionário ${e.code}`,
      sub: e.role || undefined,
    })),
  );
}

/** Manutentores — responsáveis por manutenção de recurso. */
export const loadMaintenanceResponsibles = loadEmployeesByRole('MANUTENTOR');
/** Técnicos de assistência — quem pode receber a ordem de serviço. */
export const loadTechnicians = loadEmployeesByRole('TECNICO');
/** Motoristas da casa, pela chave interna (romaneio e carga). */
export const loadDriversById = loadEmployeesByRoleId('MOTORISTA');
/** Compradores (pedido de compra e item), pelo código do funcionário. */
export const loadBuyers = loadEmployeesByRole('COMPRADOR');
/** Planejadores (PCP) do item, pelo código do funcionário. */
export const loadPlanners = loadEmployeesByRole('PLANEJADOR');
/** Inspetores da qualidade, pela chave interna (lote de inspeção). */
export const loadInspectorsById = loadEmployeesByRoleId('INSPETOR');
/** Conferentes / separadores da expedição, pela chave interna (romaneio). */
export const loadCheckersById = loadEmployeesByRoleId('CONFERENTE');

/**
 * Mecânicos pela chave interna. `machines.maintenance_responsible_employee_id`
 * aponta para `employees.id`, e o backend grava o valor como veio: escolher o
 * mecânico de código 503 gravava o funcionário de id 503 (ou falhava). Na base
 * da Tecnofer os códigos vão de 1 a 28 e os ids de 31 a 58.
 */
export const loadMaintenanceResponsiblesById = loadEmployeesByRoleId('MANUTENTOR');

// ─── Financeiro e fiscal: o que a pessoa não sabe de cabeça ──────────────────
//
// Conta bancária, plano de contas, centro de custo e número de nota eram campos
// de digitar o ID interno do registro ("NF Saída (ID)", "Plano Contas (ID)").
// Ninguém sabe o id do banco de dados de uma nota fiscal — e o campo aceitava
// qualquer número, gravando vínculo com documento errado sem acusar nada.

/**
 * Contas bancárias da empresa. O rótulo leva banco, agência e conta porque é
 * assim que a pessoa reconhece a conta; a descrição vem no complemento.
 */
export const loadBankAccounts = cached(async () => {
  const { listContasBancarias } = await import('@/services/financialService');
  return (await listContasBancarias()).map((c) => ({
    code: c.id,
    label: `${c.banco || '—'} · Ag ${c.agencia || '—'} · CC ${c.conta || '—'}${c.digito ? `-${c.digito}` : ''}`,
    sub: c.descricao || c.titular || undefined,
  })).filter((o) => o.code);
});

/**
 * Plano de contas. O código contábil manda na ordenação — 3.1.02 tem de vir
 * depois de 3.1.01, e ordenar por descrição espalharia as contas de um mesmo
 * grupo pela lista.
 */
export const loadChartOfAccounts = cached(async () => {
  const { listPlanoContas } = await import('@/services/financialService');
  return (await listPlanoContas())
    .map((p) => ({
      code: p.id,
      label: `${p.codigo} — ${p.descricao}`,
      sub: p.tipo ? `${p.tipo}${p.natureza ? ` · ${p.natureza}` : ''}` : undefined,
    }))
    .filter((o) => o.code)
    .sort((a, b) => a.label.localeCompare(b.label, 'pt-BR', { numeric: true }));
});

/**
 * Plano de contas pelo CÓDIGO contábil (3.1.02), não pelo id: é o que o
 * fornecedor guarda como conta financeira e o que a nota de entrada procura.
 */
export const loadChartOfAccountsByCode = cached(async () => {
  const { listPlanoContas } = await import('@/services/financialService');
  return (await listPlanoContas())
    .filter((p) => p.codigo)
    .map((p) => ({
      code: p.codigo,
      label: `${p.codigo} — ${p.descricao}`,
      sub: p.tipo ? `${p.tipo}${p.natureza ? ` · ${p.natureza}` : ''}` : undefined,
    }))
    .sort((a, b) => a.label.localeCompare(b.label, 'pt-BR', { numeric: true }));
});

/** Centros de custo. */
export const loadFinancialCostCenters = cached(async () => {
  const { listCentrosCusto } = await import('@/services/financialService');
  return (await listCentrosCusto())
    .map((c) => ({ code: c.id, label: `${c.codigo} — ${c.descricao}`, sub: c.tipo || undefined }))
    .filter((o) => o.code)
    .sort((a, b) => a.label.localeCompare(b.label, 'pt-BR', { numeric: true }));
});

/**
 * Notas fiscais de SAÍDA, identificadas pelo número e série — não pelo id
 * interno. A escolha devolve o `id`, que é o que o vínculo exige, mas quem
 * escolhe vê "NF 5911/1 · CLIENTE · R$ 412,60".
 *
 * Canceladas continuam na lista e marcadas como inativas: um título já vinculado
 * a uma nota cancelada precisa ser encontrado para ser corrigido.
 */
export const loadFiscalExits = cached(async () => {
  const { listExits } = await import('@/services/nfeService');
  return (await listExits())
    .map((e) => ({
      code: e.id,
      label: `NF ${e.numero_nf}${e.serie ? `/${e.serie}` : ''}`,
      sub: [e.razao_social_destinatario, e.data_emissao?.slice(0, 10),
        e.valor_total ? `R$ ${e.valor_total.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : '']
        .filter(Boolean).join(' · ') || undefined,
      inactive: /cancel/i.test(e.status || ''),
    }))
    .filter((o) => o.code)
    .sort((a, b) => b.label.localeCompare(a.label, 'pt-BR', { numeric: true }));
});

/** Notas fiscais de ENTRADA, pelo número e pelo emitente. */
// Busca enxuta das notas de entrada (só número, emitente, data, valor e situação):
// a lista completa da VFIS0210 é do Fiscal e traz impostos e parcelas.
export const loadFiscalEntries = cached(async () => {
  const { lookupEntries } = await import('@/services/nfeService');
  return (await lookupEntries())
    .map((e) => ({
      code: e.id,
      label: `NF ${e.numero_nf}${e.serie ? `/${e.serie}` : ''}`,
      sub: [e.razao_social_emitente, e.data_entrada?.slice(0, 10),
        e.valor_total ? `R$ ${e.valor_total.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : '']
        .filter(Boolean).join(' · ') || undefined,
      inactive: /cancel/i.test(e.status || ''),
    }))
    .filter((o) => o.code)
    .sort((a, b) => b.label.localeCompare(a.label, 'pt-BR', { numeric: true }));
});

/**
 * NCMs já cadastrados na tabela tributária. Serve para reaproveitar um NCM que
 * já tem alíquota configurada em vez de digitar de novo e criar duplicata com
 * tributação divergente — que é como a mesma mercadoria acaba saindo com IPI
 * diferente em duas notas.
 */
export const loadNcmTables = cached(async () => {
  const { listNcmTaxes } = await import('@/services/taxTableService');
  return (await listNcmTaxes())
    .map((n) => ({
      code: n.ncm,
      label: n.ncm,
      sub: n.description || `IPI ${(n.aliq_ipi * 100).toFixed(2)}%` || undefined,
    }))
    .filter((o) => o.code)
    .sort((a, b) => a.code.localeCompare(b.code, 'pt-BR', { numeric: true }));
});

/** Regras do esquema de rateio de indiretos (VCUS0100). */
export const loadOverheadRules = cached(async () => {
  const { listOverheadRules } = await import('@/services/standardCostService');
  return (await listOverheadRules())
    .map((r) => ({
      code: r.id,
      label: `${r.code} — ${r.description}`,
      sub: `${r.base} · ${r.method}`,
      inactive: !r.is_active,
    }))
    .filter((o) => o.code);
});

/**
 * CFOPs cadastrados.
 *
 * A chave do CFOP é o próprio CÓDIGO de quatro dígitos (5102, 5901, 6108) — não há
 * id interno separado. Os campos da tela chamavam isso de "CFOP (ID)", o que fazia
 * parecer um número do banco de dados; é o código fiscal, e a lupa busca por ele e
 * pela descrição.
 */
export const loadCfops = cached(async () => {
  const { listCfops } = await import('@/services/fiscalSupportService');
  return (await listCfops()).map((c) => ({
    code: c.code,
    label: c.description || 'sem descrição',
    inactive: c.is_active === false,
  })).filter((o) => o.code);
});

/**
 * Linhas da apuração de ICMS (registro E110 do SPED). Identificadas pelo CÓDIGO da
 * linha, não por id interno — o campo da tela chamava isso de "Linha Apur. (ID)".
 */
export const loadIcmsApuracaoLines = cached(async () => {
  const { listLinhasApuracaoIcms } = await import('@/services/fiscalSupportService');
  return (await listLinhasApuracaoIcms()).map((l) => ({
    code: l.code,
    label: `${l.code} — ${l.description || 'sem descrição'}`,
    sub: l.accepts_entries ? 'aceita lançamento' : 'somente totalizadora',
    inactive: l.is_active === false,
  })).filter((o) => o.code);
});

/** Códigos de ajuste da apuração de ICMS (registro E111 do SPED). */
export const loadIcmsAdjustmentCodes = cached(async () => {
  const { listAjustesApuracaoIcms } = await import('@/services/fiscalSupportService');
  return (await listAjustesApuracaoIcms()).map((a) => ({
    code: a.code,
    label: `${a.code} — ${a.description || 'sem descrição'}`,
    inactive: a.is_active === false,
  })).filter((o) => o.code);
});

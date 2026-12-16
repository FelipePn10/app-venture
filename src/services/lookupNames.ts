import { httpClient, unwrapArray, parseStr, parseNum, unwrapObject } from '@/services/fiscalShared';
import { aoInvalidarListas } from '@/services/lookupInvalidation';

/**
 * Mapas código→nome para clientes e fornecedores, usados para exibir nomes em
 * telas que só recebem o código (ex.: relatórios de aging detalhado). Resultado em cache
 * por sessão para evitar refetch.
 */

type NameMap = Map<number, string>;

let customersCache: Promise<NameMap> | null = null;
let suppliersCache: Promise<NameMap> | null = null;
// Outra empresa no login (Tecnofer → Truckparts) não pode herdar os nomes da anterior.
aoInvalidarListas(() => { customersCache = null; suppliersCache = null; });

function buildMap(raw: unknown): NameMap {
  const map: NameMap = new Map();
  for (const item of unwrapArray(raw)) {
    const o = unwrapObject(item);
    if (!o) continue;
    // Os relatórios trazem o CÓDIGO (contas_pagar.fornecedor_id e
    // contas_receber.cliente_id guardam o código), não o id do cadastro.
    const codigo = parseNum(o, 'code', 'codigo');
    const name = parseStr(o, 'name', 'nome', 'trade_name', 'razao_social', 'razaoSocial');
    if (codigo !== undefined && name) map.set(codigo, name);
  }
  return map;
}

export function getCustomerNames(): Promise<NameMap> {
  if (!customersCache) {
    customersCache = httpClient
      .get<unknown>('/api/customers/')
      .then((r) => buildMap(r.data))
      .catch(() => new Map<number, string>());
  }
  return customersCache;
}

export function getSupplierNames(): Promise<NameMap> {
  if (!suppliersCache) {
    suppliersCache = httpClient
      .get<unknown>('/api/suppliers/')
      .then((r) => buildMap(r.data))
      .catch(() => new Map<number, string>());
  }
  return suppliersCache;
}

/** Invalida os caches (ex.: após mudança de ambiente/login). */
export function resetLookupNames(): void {
  customersCache = null;
  suppliersCache = null;
}

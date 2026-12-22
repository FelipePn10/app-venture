import { httpClient, parseStr, parseNum, parseBool, unwrapArray, unwrapObject, type Obj } from '@/services/fiscalShared';

const BASE = '/api/financial';

// ─── Cadastros base ─────────────────────────────────────────────────────────

export interface ContaBancariaDTO {
  banco: string;
  agencia: string;
  conta: string;
  digito: string;
  descricao: string;
  titular: string;
  saldo_inicial: number;
  chave_pix: string;
  tipo_chave_pix: string;
}
export interface ContaBancaria extends ContaBancariaDTO {
  id: number;
  /**
   * `ContaBancariaResponse` NÃO traz saldo atual — o cadastro só guarda o saldo
   * inicial. O saldo movimentado vem de `/saldo-contas` ({@link getSaldoContas}),
   * consumido pelo VFIN0300. Fica opcional para a tela poder cair no saldo inicial.
   */
  saldo_atual?: number;
  /** Conta contábil do banco (débito/crédito do caixa na contabilização da baixa). */
  accounting_account_id?: number;
}


export type PlanoTipo = 'RECEITA' | 'DESPESA' | 'ATIVO' | 'PASSIVO' | 'PATRIMONIO';
export type PlanoNatureza = 'DEBITO' | 'CREDITO';
export interface PlanoContaDTO {
  codigo: string;
  descricao: string;
  tipo: PlanoTipo;
  natureza: PlanoNatureza;
  parent_code?: string;
  nivel: number;
}
export interface PlanoConta extends PlanoContaDTO {
  id: number;
  /** Inativa: não aparece para escolha em títulos e notas, mas o histórico continua. */
  is_active?: boolean;
  /** Conta contábil analítica do plano (contabilização automática da NF de entrada). */
  accounting_account_id?: number;
  /** O lançamento nesta conta (rateio do título, item da NF de entrada) exige centro de custo. */
  exige_centro_custo?: boolean;
}

export interface CentroCustoDTO { codigo: string; descricao: string; tipo: string; }
export interface CentroCusto extends CentroCustoDTO { id: number; is_active?: boolean; }

/** Onde um plano de contas ou centro de custo está em uso. Em uso, só descrição
 *  e situação mudam, e não se exclui (o backend recusa com 409). */
export interface UsoCadastro { onde: string; quantidade: number; }
export interface UsoCadastroResumo { em_uso: boolean; usos: UsoCadastro[]; }

// ─── Contas a pagar / receber ───────────────────────────────────────────────

export interface ContaPagarDTO {
  numero_documento: string;
  tipo_documento: string;
  fornecedor_id?: number;
  fiscal_entry_id?: number;
  /**
   * Pedido de compra que originou o título. É o vínculo que fecha o ciclo
   * pedido → nota → pagamento: sem ele, o financeiro paga sem saber a que
   * compra o título corresponde.
   */
  purchase_order_id?: number;
  data_emissao: string;
  data_vencimento: string;
  valor_bruto: number;
  desconto: number;
  parcela_numero: number;
  parcela_total: number;
  forma_pagamento: string;
  plano_contas_id?: number;
  centro_custo_id?: number;
  observacao: string;
  /**
   * Rateio do título por plano de contas / centro de custo. A soma tem de
   * fechar com o valor bruto. Um título só (o boleto), várias naturezas.
   */
  rateios?: Array<{ plano_contas_id: number; centro_custo_id?: number; valor: number }>;
}

/** Parte do título que vai para um plano de contas. */
export interface RateioContaPagar {
  plano_contas_id: number;
  plano_contas_codigo?: string;
  plano_contas_nome?: string;
  centro_custo_id?: number;
  centro_custo_nome?: string;
  valor: number;
}

export interface ContaPagar {
  id: number;
  numero_documento: string;
  status: string;
  valor_bruto: number;
  valor_pago: number;
  data_vencimento: string;
  fornecedor_id?: number;
  /** Campos que a resposta já trazia e o parser descartava. */
  tipo_documento?: string;
  data_emissao?: string;
  data_pagamento?: string;
  status_aprovacao?: string;
  motivo_rejeicao?: string | null;
  fiscal_entry_id?: number;
  purchase_order_id?: number;
  plano_contas_id?: number;
  centro_custo_id?: number;
  desconto?: number;
  juros?: number;
  multa?: number;
  parcela_numero?: number;
  parcela_total?: number;
  forma_pagamento?: string;
  observacao?: string;
  rateios: RateioContaPagar[];
  /** Parte do título quitada por um adiantamento ao fornecedor. */
  valor_adiantamento_abatido?: number;
}

/** O que ainda se deve no título: bruto − pago − desconto já dado − adiantamento abatido (a mesma conta do backend). */
export function saldoContaPagar(c: ContaPagar): number {
  return Number((c.valor_bruto - (c.valor_pago ?? 0) - (c.desconto ?? 0) - (c.valor_adiantamento_abatido ?? 0)).toFixed(2));
}

export interface ContaReceberDTO {
  numero_documento: string;
  cliente_id?: number;
  fiscal_exit_id?: number;
  /** Pedido de venda que originou o título — fecha o ciclo pedido → nota → recebimento. */
  sales_order_id?: number;
  data_emissao: string;
  data_vencimento: string;
  valor_bruto: number;
  desconto: number;
  parcela_numero: number;
  parcela_total: number;
  forma_pagamento: string;
  observacao: string;
}
export interface ContaReceber {
  id: number;
  numero_documento: string;
  status: string;
  valor_bruto: number;
  valor_recebido: number;
  data_vencimento: string;
  cliente_id?: number;
  /** Crédito a receber de fornecedor (devolução de compra que passou do que havia em aberto). */
  fornecedor_id?: number;
  /**
   * Campos que a resposta já trazia e o parser descartava. Sem emissão não se
   * confere a carteira com o parceiro; sem o vínculo da nota e do pedido a grade
   * não fecha o ciclo pedido → nota → recebimento.
   */
  data_emissao?: string;
  data_recebimento?: string;
  fiscal_exit_id?: number;
  sales_order_id?: number;
  desconto?: number;
  juros?: number;
  multa?: number;
  parcela_numero?: number;
  parcela_total?: number;
  forma_pagamento?: string;
}

/** O que o cliente ainda deve: bruto − recebido − desconto já concedido (a mesma conta do backend). */
export function saldoContaReceber(c: ContaReceber): number {
  return Number((c.valor_bruto - (c.valor_recebido ?? 0) - (c.desconto ?? 0)).toFixed(2));
}

export interface BaixaPagamentoDTO {
  conta_bancaria_id: number;
  valor_pago: number;
  /** Desconto obtido na quitação: abate a dívida sem sair do caixa. */
  desconto?: number;
  data_pagamento: string;
  observacao?: string;
}
export interface BaixaRecebimentoDTO {
  conta_bancaria_id: number;
  valor_recebido: number;
  /** Desconto concedido ao cliente na quitação. */
  desconto?: number;
  data_recebimento: string;
  observacao?: string;
}

/**
 * Faixa de vencimento devolvida por `/contas-pagar/aging` e `/contas-receber/aging`.
 *
 * O backend responde uma LISTA de `{period, total}` agrupada no SQL — as faixas
 * são `Vencido`, `7 dias`, `15 dias`, `30 dias`, `60 dias` e `Acima de 60 dias`.
 * Não existe um objeto único com faixas fixas: a tela renderiza o que vier.
 */
export interface AgingBucket {
  period: string;
  total: number;
}

/**
 * Filtros da carteira. Viajam na QUERY STRING.
 *
 * ⚠️ Até esta versão o backend lia estes campos do CORPO de uma rota GET — e
 * nenhum cliente HTTP manda corpo num GET. O filtro nunca chegava: a tela mostrava
 * a carteira inteira com o filtro marcado, e quem consultava concluía que não
 * havia título vencido quando havia.
 *
 * `status` é comparado sem diferenciar maiúsculas: a coluna grava em MAIÚSCULAS.
 */
export interface ListFilters {
  status?: string;
  /** VENCIMENTO (padrão) ou EMISSAO — a data sobre a qual o período filtra. */
  date_field?: 'VENCIMENTO' | 'EMISSAO';
  start_date?: string;
  end_date?: string;
  fornecedor_id?: number | string;
  cliente_id?: number | string;
  /** Casa por trecho, sem diferenciar caixa. */
  documento?: string;
  tipo_documento?: string;
  plano_contas_id?: number | string;
  centro_custo_id?: number | string;
  sales_order_id?: number | string;
  fiscal_exit_id?: number | string;
  valor_minimo?: number | string;
  valor_maximo?: number | string;
  /** Em aberto com vencimento anterior a hoje. */
  somente_vencidos?: boolean | string;
  status_aprovacao?: string;
}

/** Situações do título, com o rótulo que a tela mostra. O valor é MAIÚSCULO porque
 *  é assim que a coluna grava; a tela enviava minúsculas e não filtrava nada. */
export const STATUS_TITULO_PAGAR = [
  { valor: '', rotulo: 'Todas as situações' },
  { valor: 'PENDENTE', rotulo: 'Pendente' },
  { valor: 'APROVADO', rotulo: 'Aprovado' },
  { valor: 'PAGO', rotulo: 'Pago' },
  { valor: 'VENCIDO', rotulo: 'Vencido' },
  { valor: 'CANCELADO', rotulo: 'Cancelado' },
] as const;

export const STATUS_TITULO_RECEBER = [
  { valor: '', rotulo: 'Todas as situações' },
  { valor: 'PENDENTE', rotulo: 'Pendente' },
  { valor: 'PARCIAL', rotulo: 'Recebido em parte' },
  { valor: 'RECEBIDO', rotulo: 'Recebido' },
  { valor: 'PAGO', rotulo: 'Quitado' },
  { valor: 'CANCELADO', rotulo: 'Cancelado' },
] as const;

/** Formas de pagamento. Era campo de texto livre: "boleto", "Boleto" e "BOL"
 *  viravam três formas diferentes nos relatórios. */
export const FORMAS_DE_PAGAMENTO = [
  'BOLETO', 'TRANSFERENCIA', 'PIX', 'DINHEIRO', 'CARTAO', 'CHEQUE', 'DEBITO_AUTOMATICO', 'OUTRO',
] as const;
export type FormaDePagamento = (typeof FORMAS_DE_PAGAMENTO)[number];

export const FORMA_PAGAMENTO_LABELS: Record<FormaDePagamento, string> = {
  BOLETO: 'Boleto',
  TRANSFERENCIA: 'Transferência',
  PIX: 'PIX',
  DINHEIRO: 'Dinheiro',
  CARTAO: 'Cartão',
  CHEQUE: 'Cheque',
  DEBITO_AUTOMATICO: 'Débito automático',
  OUTRO: 'Outra',
};

/** Tipos de documento de um título a pagar. */
export const TIPOS_DE_DOCUMENTO = ['NF-e', 'NFS-e', 'CT-e', 'FATURA', 'RECIBO', 'BOLETO', 'CONTRATO', 'OUTRO'] as const;

/**
 * Rótulo do tipo de documento. Os títulos gerados pela aprovação da NF de
 * entrada vêm como NFE (duplicata do fornecedor) e RETENCAO (imposto retido
 * na fonte, a recolher em guia própria — não se paga ao fornecedor).
 */
export const ROTULO_TIPO_DOCUMENTO: Record<string, string> = {
  NFE: 'NF-e de entrada',
  RETENCAO: 'Imposto retido a recolher',
  FINANCIAMENTO: 'Parcela de financiamento (VFIN0220)',
};
export const rotuloTipoDocumento = (t?: string): string => (t ? ROTULO_TIPO_DOCUMENTO[t.toUpperCase()] ?? t : '—');

/**
 * Dias de atraso de um título em aberto. Negativo = ainda a vencer.
 * Calculado na tela porque o endpoint não devolve; a data de referência é a do
 * navegador, e é por isso que o número aparece ao lado do vencimento e não sozinho.
 */
export function diasDeAtraso(vencimento?: string): number | undefined {
  if (!vencimento) return undefined;
  const venc = new Date(`${vencimento.slice(0, 10)}T12:00:00`);
  if (Number.isNaN(venc.getTime())) return undefined;
  const hoje = new Date();
  hoje.setHours(12, 0, 0, 0);
  return Math.round((hoje.getTime() - venc.getTime()) / 86400000);
}

/** Um filtro da carteira está ativo quando qualquer campo foi preenchido. */
export function temFiltroAtivo(f: ListFilters): boolean {
  return Object.entries(f).some(([, v]) => v !== undefined && v !== null && v !== '' && v !== false);
}

/** Título em aberto: nem pago, nem recebido, nem cancelado. */
export function estaEmAberto(status: string): boolean {
  const s = (status || '').toUpperCase();
  return !['PAGO', 'RECEBIDO', 'CANCELADO', 'QUITADO'].includes(s);
}

// ─── Fluxo de caixa & saldos ────────────────────────────────────────────────

export interface FluxoCaixaItem {
  data: string;
  tipo: string;
  valor: number;
  descricao: string;
  conta_bancaria_id?: number;
  conciliado?: boolean;
}
export interface FluxoProjetadoItem {
  data_vencimento: string;
  tipo: string;
  valor: number;
  descricao: string;
}
export interface SaldoConta {
  id: number;
  banco: string;
  descricao: string;
  saldo_atual: number;
}

// ─── Apuração ───────────────────────────────────────────────────────────────

/**
 * Apuração de impostos — `/apuracao-impostos`.
 *
 * O backend devolve uma LISTA com UMA LINHA POR IMPOSTO (`TaxAssessmentResponse`),
 * não um objeto com colunas fixas por tributo. `debitos` são as saídas,
 * `creditos` as entradas, e o resultado do período fica em `saldo_devedor` /
 * `saldo_credor` (um dos dois é zero).
 */
export interface ApuracaoImposto {
  id: number;
  imposto: string;
  competencia: string;
  debitos: number;
  creditos: number;
  saldo_devedor: number;
  saldo_credor: number;
  status: string;
  cp_id?: number;
  data_vencimento?: string;
}

// ─── Parsers (tolerate snake_case AND PascalCase — see demo doc §7) ──────────

function parseContaBancaria(raw: unknown): ContaBancaria {
  const o = unwrapObject(raw);
  return {
    id: parseNum(o, 'id', 'ID'),
    banco: parseStr(o, 'banco', 'Banco'),
    agencia: parseStr(o, 'agencia', 'Agencia'),
    conta: parseStr(o, 'conta', 'Conta'),
    digito: parseStr(o, 'digito', 'Digito'),
    descricao: parseStr(o, 'descricao', 'Descricao'),
    titular: parseStr(o, 'titular', 'Titular'),
    saldo_inicial: parseNum(o, 'saldo_inicial', 'SaldoInicial'),
    saldo_atual: parseNum(o, 'saldo_atual', 'SaldoAtual') || undefined,
    chave_pix: parseStr(o, 'chave_pix', 'ChavePix'),
    tipo_chave_pix: parseStr(o, 'tipo_chave_pix', 'TipoChavePix'),
    accounting_account_id: parseNum(o, 'accounting_account_id') || undefined,
  };
}



function parsePlano(raw: unknown): PlanoConta {
  const o = unwrapObject(raw);
  return {
    id: parseNum(o, 'id', 'ID'),
    codigo: parseStr(o, 'codigo', 'Codigo'),
    descricao: parseStr(o, 'descricao', 'Descricao'),
    tipo: (parseStr(o, 'tipo', 'Tipo') || 'RECEITA') as PlanoTipo,
    natureza: (parseStr(o, 'natureza', 'Natureza') || 'CREDITO') as PlanoNatureza,
    parent_code: parseStr(o, 'parent_code', 'ParentCode'),
    nivel: parseNum(o, 'nivel', 'Nivel'),
    accounting_account_id: parseNum(o, 'accounting_account_id') || undefined,
    is_active: o['is_active'] !== false,
    exige_centro_custo: o['exige_centro_custo'] === true,
  };
}

function parseCentro(raw: unknown): CentroCusto {
  const o = unwrapObject(raw);
  return {
    id: parseNum(o, 'id', 'ID'),
    codigo: parseStr(o, 'codigo', 'Codigo'),
    descricao: parseStr(o, 'descricao', 'Descricao'),
    tipo: parseStr(o, 'tipo', 'Tipo'),
    is_active: o['is_active'] !== false,
  };
}

function parseUso(raw: unknown): UsoCadastroResumo {
  const o = unwrapObject(raw);
  const usos = Array.isArray(o['usos']) ? (o['usos'] as Obj[]) : [];
  return {
    em_uso: o['em_uso'] === true,
    usos: usos.map((u) => ({ onde: parseStr(u, 'onde'), quantidade: parseNum(u, 'quantidade') })),
  };
}

function parsePagar(raw: unknown): ContaPagar {
  const o = unwrapObject(raw);
  return {
    id: parseNum(o, 'id', 'ID'),
    numero_documento: parseStr(o, 'numero_documento', 'NumeroDocumento'),
    status: parseStr(o, 'status', 'Status'),
    valor_bruto: parseNum(o, 'valor_bruto', 'ValorBruto'),
    valor_pago: parseNum(o, 'valor_pago', 'ValorPago'),
    data_vencimento: parseStr(o, 'data_vencimento', 'DataVencimento'),
    fornecedor_id: parseNum(o, 'fornecedor_id', 'FornecedorID') || undefined,
    tipo_documento: parseStr(o, 'tipo_documento', 'TipoDocumento') || undefined,
    data_emissao: parseStr(o, 'data_emissao', 'DataEmissao') || undefined,
    data_pagamento: parseStr(o, 'data_pagamento', 'DataPagamento') || undefined,
    status_aprovacao: parseStr(o, 'status_aprovacao', 'StatusAprovacao') || undefined,
    motivo_rejeicao: parseStr(o, 'motivo_rejeicao', 'MotivoRejeicao') || null,
    fiscal_entry_id: parseNum(o, 'fiscal_entry_id', 'FiscalEntryID') || undefined,
    purchase_order_id: parseNum(o, 'purchase_order_id', 'PurchaseOrderID') || undefined,
    plano_contas_id: parseNum(o, 'plano_contas_id', 'PlanoContasID') || undefined,
    centro_custo_id: parseNum(o, 'centro_custo_id', 'CentroCustoID') || undefined,
    desconto: parseNum(o, 'desconto', 'Desconto'),
    juros: parseNum(o, 'juros', 'Juros'),
    multa: parseNum(o, 'multa', 'Multa'),
    parcela_numero: parseNum(o, 'parcela_numero', 'ParcelaNumero') || undefined,
    parcela_total: parseNum(o, 'parcela_total', 'ParcelaTotal') || undefined,
    forma_pagamento: parseStr(o, 'forma_pagamento', 'FormaPagamento') || undefined,
    observacao: parseStr(o, 'observacao', 'Observacao') || undefined,
    valor_adiantamento_abatido: parseNum(o, 'valor_adiantamento_abatido') || undefined,
    rateios: unwrapArray(o['rateios'] ?? o['Rateios']).map(unwrapObject).map((r) => ({
      plano_contas_id: parseNum(r, 'plano_contas_id', 'PlanoContasID'),
      plano_contas_codigo: parseStr(r, 'plano_contas_codigo') || undefined,
      plano_contas_nome: parseStr(r, 'plano_contas_nome') || undefined,
      centro_custo_id: parseNum(r, 'centro_custo_id') || undefined,
      centro_custo_nome: parseStr(r, 'centro_custo_nome') || undefined,
      valor: parseNum(r, 'valor', 'Valor'),
    })),
  };
}

/** Linha do contas a pagar agrupado por plano de contas. */
export interface ContasPagarPorPlano {
  plano_contas_id?: number;
  plano_contas_codigo: string;
  plano_contas_nome: string;
  centro_custo_id?: number;
  centro_custo_nome?: string;
  qtd_titulos: number;
  valor_total: number;
  valor_pago: number;
  valor_aberto: number;
  valor_vencido: number;
}

export async function listContasPagarPorPlano(filters: { start_date?: string; end_date?: string; date_field?: string; status?: string; fornecedor_id?: number } = {}): Promise<ContasPagarPorPlano[]> {
  const params = Object.fromEntries(Object.entries(filters).filter(([, v]) => v !== undefined && v !== ''));
  const { data } = await httpClient.get(`${BASE}/contas-pagar/por-plano-contas`, { params });
  return unwrapArray(data).map(unwrapObject).map((o) => ({
    plano_contas_id: parseNum(o, 'plano_contas_id') || undefined,
    plano_contas_codigo: parseStr(o, 'plano_contas_codigo'),
    plano_contas_nome: parseStr(o, 'plano_contas_nome'),
    centro_custo_id: parseNum(o, 'centro_custo_id') || undefined,
    centro_custo_nome: parseStr(o, 'centro_custo_nome') || undefined,
    qtd_titulos: parseNum(o, 'qtd_titulos'),
    valor_total: parseNum(o, 'valor_total'),
    valor_pago: parseNum(o, 'valor_pago'),
    valor_aberto: parseNum(o, 'valor_aberto'),
    valor_vencido: parseNum(o, 'valor_vencido'),
  }));
}

function parseReceber(raw: unknown): ContaReceber {
  const o = unwrapObject(raw);
  return {
    id: parseNum(o, 'id', 'ID'),
    numero_documento: parseStr(o, 'numero_documento', 'NumeroDocumento'),
    status: parseStr(o, 'status', 'Status'),
    valor_bruto: parseNum(o, 'valor_bruto', 'ValorBruto'),
    valor_recebido: parseNum(o, 'valor_recebido', 'ValorRecebido'),
    data_vencimento: parseStr(o, 'data_vencimento', 'DataVencimento'),
    cliente_id: parseNum(o, 'cliente_id', 'ClienteID') || undefined,
    fornecedor_id: parseNum(o, 'fornecedor_id', 'FornecedorID') || undefined,
    data_emissao: parseStr(o, 'data_emissao', 'DataEmissao') || undefined,
    data_recebimento: parseStr(o, 'data_recebimento', 'DataRecebimento') || undefined,
    fiscal_exit_id: parseNum(o, 'fiscal_exit_id', 'FiscalExitID') || undefined,
    sales_order_id: parseNum(o, 'sales_order_id', 'SalesOrderID') || undefined,
    desconto: parseNum(o, 'desconto', 'Desconto'),
    juros: parseNum(o, 'juros', 'Juros'),
    multa: parseNum(o, 'multa', 'Multa'),
    parcela_numero: parseNum(o, 'parcela_numero', 'ParcelaNumero') || undefined,
    parcela_total: parseNum(o, 'parcela_total', 'ParcelaTotal') || undefined,
    forma_pagamento: parseStr(o, 'forma_pagamento', 'FormaPagamento') || undefined,
  };
}

function parseAgingBucket(raw: unknown): AgingBucket {
  const o = unwrapObject(raw);
  return {
    period: parseStr(o, 'period', 'Period'),
    total: parseNum(o, 'total', 'Total'),
  };
}

/** Soma das faixas — o backend não devolve total consolidado. */
export function agingTotal(buckets: AgingBucket[]): number {
  return buckets.reduce((sum, b) => sum + b.total, 0);
}

/**
 * Monta a query string do filtro. Campo vazio, nulo ou `false` fica FORA: mandar
 * `somente_vencidos=false` ou `status=` seria informar o filtro como "vazio", e o
 * backend distingue "não informado" de "informado vazio".
 */
function buildParams(f?: ListFilters): Record<string, string> | undefined {
  if (!f) return undefined;
  const p: Record<string, string> = {};
  for (const [k, v] of Object.entries(f)) {
    if (v === undefined || v === null || v === '' || v === false) continue;
    p[k] = v === true ? '1' : String(v);
  }
  return Object.keys(p).length ? p : undefined;
}

// ─── Contas bancárias ───────────────────────────────────────────────────────

export async function listContasBancarias(): Promise<ContaBancaria[]> {
  const { data } = await httpClient.get(`${BASE}/contas-bancarias/list`);
  return unwrapArray(data).map(parseContaBancaria);
}
export async function createContaBancaria(dto: ContaBancariaDTO): Promise<ContaBancaria> {
  const { data } = await httpClient.post(`${BASE}/contas-bancarias/create`, dto);
  return parseContaBancaria(data);
}

// ─── Condições de pagamento ─────────────────────────────────────────────────

export async function listPlanoContas(): Promise<PlanoConta[]> {
  const { data } = await httpClient.get(`${BASE}/plano-contas/list`);
  return unwrapArray(data).map(parsePlano);
}
export async function createPlanoConta(dto: PlanoContaDTO): Promise<PlanoConta> {
  const { data } = await httpClient.post(`${BASE}/plano-contas/create`, dto);
  return parsePlano(data);
}
/** Cadastro: ativos e inativos (a listagem acima, usada nas escolhas, traz só ativos). */
export async function listPlanoContasCadastro(): Promise<PlanoConta[]> {
  const { data } = await httpClient.get(`${BASE}/plano-contas/cadastro`);
  return unwrapArray(data).map(parsePlano);
}
export interface UpdatePlanoContaDTO {
  codigo: string; descricao: string; tipo: PlanoTipo; natureza: PlanoNatureza;
  /** Ausente mantém o pai; "" tira. */
  parent_code?: string; is_active?: boolean;
  /** Nulo mantém. */
  exige_centro_custo?: boolean;
}
export async function updatePlanoConta(id: number, dto: UpdatePlanoContaDTO): Promise<PlanoConta> {
  const { data } = await httpClient.put(`${BASE}/plano-contas/${id}`, dto);
  return parsePlano(data);
}
export async function deletePlanoConta(id: number): Promise<void> {
  await httpClient.delete(`${BASE}/plano-contas/${id}`);
}
export async function usoPlanoConta(id: number): Promise<UsoCadastroResumo> {
  const { data } = await httpClient.get(`${BASE}/plano-contas/${id}/uso`);
  return parseUso(data);
}

// ─── Centros de custo ───────────────────────────────────────────────────────

export async function listCentrosCusto(): Promise<CentroCusto[]> {
  const { data } = await httpClient.get(`${BASE}/centros-custo/list`);
  return unwrapArray(data).map(parseCentro);
}
export async function createCentroCusto(dto: CentroCustoDTO): Promise<CentroCusto> {
  const { data } = await httpClient.post(`${BASE}/centros-custo/create`, dto);
  return parseCentro(data);
}
export async function listCentrosCustoCadastro(): Promise<CentroCusto[]> {
  const { data } = await httpClient.get(`${BASE}/centros-custo/cadastro`);
  return unwrapArray(data).map(parseCentro);
}
export async function updateCentroCusto(id: number, dto: CentroCustoDTO & { is_active?: boolean }): Promise<CentroCusto> {
  const { data } = await httpClient.put(`${BASE}/centros-custo/${id}`, dto);
  return parseCentro(data);
}
export async function deleteCentroCusto(id: number): Promise<void> {
  await httpClient.delete(`${BASE}/centros-custo/${id}`);
}
export async function usoCentroCusto(id: number): Promise<UsoCadastroResumo> {
  const { data } = await httpClient.get(`${BASE}/centros-custo/${id}/uso`);
  return parseUso(data);
}

// ─── Contas a pagar ─────────────────────────────────────────────────────────

export async function listContasPagar(filters?: ListFilters): Promise<ContaPagar[]> {
  const { data } = await httpClient.get(`${BASE}/contas-pagar/list`, { params: buildParams(filters) });
  return unwrapArray(data).map(parsePagar);
}
export async function createContaPagar(dto: ContaPagarDTO): Promise<ContaPagar> {
  const { data } = await httpClient.post(`${BASE}/contas-pagar/create`, dto);
  return parsePagar(data);
}
/** Um título em várias parcelas, gravadas juntas: as parcelas somam o valor líquido. */
export async function createContaPagarParcelada(dto: ContaPagarDTO, parcelas: Array<{ data_vencimento: string; valor: number }>): Promise<number> {
  const { data } = await httpClient.post(`${BASE}/contas-pagar/create-parcelada`, { ...dto, parcelas });
  return Number((data as { parcelas?: number })?.parcelas ?? parcelas.length);
}
export async function approveContaPagar(id: number): Promise<void> {
  await httpClient.post(`${BASE}/contas-pagar/${id}/approve`, {});
}
/** Recusa o título: fica rejeitado com o motivo e nenhuma baixa o paga. */
export async function rejectContaPagar(id: number, motivo: string): Promise<void> {
  await httpClient.post(`${BASE}/contas-pagar/${id}/reject`, { motivo_rejeicao: motivo });
}
export async function baixarContaPagar(id: number, dto: BaixaPagamentoDTO): Promise<ContaPagar> {
  const { data } = await httpClient.post(`${BASE}/contas-pagar/${id}/baixar`, dto);
  return parsePagar(data);
}
export async function cancelContaPagar(id: number): Promise<ContaPagar> {
  const { data } = await httpClient.post(`${BASE}/contas-pagar/${id}/cancel`, {});
  return parsePagar(data);
}
export async function agingPagar(): Promise<AgingBucket[]> {
  const { data } = await httpClient.get(`${BASE}/contas-pagar/aging`);
  return unwrapArray(data).map(parseAgingBucket);
}

// ─── Contas a receber ───────────────────────────────────────────────────────

export async function listContasReceber(filters?: ListFilters): Promise<ContaReceber[]> {
  const { data } = await httpClient.get(`${BASE}/contas-receber/list`, { params: buildParams(filters) });
  return unwrapArray(data).map(parseReceber);
}
export async function createContaReceber(dto: ContaReceberDTO): Promise<ContaReceber> {
  const { data } = await httpClient.post(`${BASE}/contas-receber/create`, dto);
  return parseReceber(data);
}
export async function baixarContaReceber(id: number, dto: BaixaRecebimentoDTO): Promise<ContaReceber> {
  const { data } = await httpClient.post(`${BASE}/contas-receber/${id}/baixar`, dto);
  return parseReceber(data);
}
export async function cancelContaReceber(id: number): Promise<ContaReceber> {
  const { data } = await httpClient.post(`${BASE}/contas-receber/${id}/cancel`, {});
  return parseReceber(data);
}
export async function agingReceber(): Promise<AgingBucket[]> {
  const { data } = await httpClient.get(`${BASE}/contas-receber/aging`);
  return unwrapArray(data).map(parseAgingBucket);
}

// ─── Fluxo de caixa & saldos ────────────────────────────────────────────────

export async function getFluxoCaixa(start: string, end: string): Promise<FluxoCaixaItem[]> {
  const { data } = await httpClient.get(`${BASE}/fluxo-caixa`, { params: { start, end } });
  return unwrapArray(data).map((raw) => {
    const o = unwrapObject(raw);
    return {
      data: parseStr(o, 'data', 'Data'),
      tipo: parseStr(o, 'tipo', 'Tipo'),
      valor: parseNum(o, 'valor', 'Valor'),
      descricao: parseStr(o, 'descricao', 'Descricao'),
      conta_bancaria_id: parseNum(o, 'conta_bancaria_id', 'ContaBancariaID'),
      conciliado: parseBool(o, 'conciliado', 'Conciliado'),
    };
  });
}

/**
 * O servidor devolve o previsto por DIA (`{ data, valor_entradas, valor_saidas, saldo }`);
 * a tela lista entradas e saídas, então cada dia vira até duas linhas.
 */
export async function getFluxoProjetado(start: string): Promise<FluxoProjetadoItem[]> {
  const { data } = await httpClient.get(`${BASE}/fluxo-projetado`, { params: { start } });
  const out: FluxoProjetadoItem[] = [];
  for (const raw of unwrapArray(data)) {
    const o = unwrapObject(raw);
    const dia = parseStr(o, 'data', 'Data');
    const entradas = parseNum(o, 'valor_entradas', 'ValorEntradas');
    const saidas = parseNum(o, 'valor_saidas', 'ValorSaidas');
    if (entradas > 0) out.push({ data_vencimento: dia, tipo: 'ENTRADA', valor: entradas, descricao: 'Recebimentos previstos no dia' });
    if (saidas > 0) out.push({ data_vencimento: dia, tipo: 'SAIDA', valor: saidas, descricao: 'Pagamentos previstos no dia' });
  }
  return out;
}

export async function getSaldoContas(): Promise<SaldoConta[]> {
  // The backend returns `{ saldo_consolidado, contas: [{ conta_id, saldo }] }`
  // (no bank name/description), so we join with the bank list to give the
  // screen a usable label.
  const [saldoRes, banks] = await Promise.all([
    httpClient.get(`${BASE}/saldo-contas`),
    listContasBancarias().catch(() => [] as ContaBancaria[]),
  ]);
  const data = saldoRes.data as unknown;
  const bankById = new Map(banks.map((b) => [b.id, b]));

  let rows: unknown[] = [];
  if (Array.isArray(data)) rows = data;
  else if (data && typeof data === 'object') {
    const o = data as Obj;
    rows = Array.isArray(o['contas']) ? (o['contas'] as unknown[]) : unwrapArray(data);
  }

  return rows.map((raw) => {
    const o = unwrapObject(raw);
    const id = parseNum(o, 'conta_id', 'id', 'ID', 'ContaID');
    const bank = bankById.get(id);
    return {
      id,
      banco: parseStr(o, 'banco', 'Banco') || bank?.banco || '',
      descricao: parseStr(o, 'descricao', 'Descricao') || bank?.descricao || `Conta ${id}`,
      saldo_atual: parseNum(o, 'saldo', 'saldo_atual', 'SaldoAtual'),
    };
  });
}

// ─── Apuração de impostos ───────────────────────────────────────────────────

function parseApuracao(raw: unknown): ApuracaoImposto {
  const o = unwrapObject(raw);
  return {
    id: parseNum(o, 'id', 'ID'),
    imposto: parseStr(o, 'imposto', 'Imposto'),
    competencia: parseStr(o, 'competencia', 'Competencia'),
    debitos: parseNum(o, 'debitos', 'Debitos'),
    creditos: parseNum(o, 'creditos', 'Creditos'),
    saldo_devedor: parseNum(o, 'saldo_devedor', 'SaldoDevedor'),
    saldo_credor: parseNum(o, 'saldo_credor', 'SaldoCredor'),
    status: parseStr(o, 'status', 'Status'),
    cp_id: parseNum(o, 'cp_id', 'CpID') || undefined,
    data_vencimento: parseStr(o, 'data_vencimento', 'DataVencimento') || undefined,
  };
}

export async function apurarImpostos(competencia: string): Promise<ApuracaoImposto[]> {
  const { data } = await httpClient.post(`${BASE}/apuracao-impostos`, { competencia });
  return unwrapArray(data).map(parseApuracao);
}

export async function getApuracao(competencia: string): Promise<ApuracaoImposto[]> {
  const { data } = await httpClient.get(`${BASE}/apuracao-impostos/${encodeURIComponent(competencia)}`);
  return unwrapArray(data).map(parseApuracao);
}

// ─── Conciliação bancária por OFX (VFIN0620) ────────────────────────────────

/** O que a importação do extrato devolve. */
export interface ImportacaoOFX {
  importados: number;
  duplicados: number;
  conciliados: number;
  /** Linhas descartadas por data ou valor ilegível — antes sumiam em silêncio. */
  ignorados: number;
  avisos?: string[];
  /** Identificação lida do próprio arquivo, para conferir a conta antes de conciliar. */
  banco_do_arquivo?: string;
  conta_do_arquivo?: string;
  periodo_inicio?: string;
  periodo_fim?: string;
  /** Linhas da conta que continuam sem par e esperam conciliação manual. */
  pendentes: number;
  /** Saldo que o banco informa no arquivo, para conferir com o do sistema. */
  saldo_do_arquivo?: number;
  data_saldo_do_arquivo?: string;
}

/**
 * Importa um extrato OFX para a conta bancária e concilia o que casar.
 *
 * O arquivo vai como texto no corpo. O servidor RECUSA o que não for OFX — antes
 * aceitava qualquer coisa e respondia sucesso com zero lançamento, então importar
 * um JSON ou um PDF parecia dar certo e a pessoa concluía que o extrato do mês
 * estava vazio.
 */
export async function importarOFX(contaBancariaID: number, conteudo: string): Promise<ImportacaoOFX> {
  const { data } = await httpClient.post(`${BASE}/conciliacao/${contaBancariaID}/importar-ofx`, {
    ofx_content: conteudo,
  });
  const o = unwrapObject(data);
  return {
    importados: parseNum(o, 'importados', 'Importados'),
    duplicados: parseNum(o, 'duplicados', 'Duplicados'),
    conciliados: parseNum(o, 'conciliados', 'Conciliados'),
    ignorados: parseNum(o, 'ignorados', 'Ignorados'),
    avisos: unwrapArray(o['avisos'] ?? o['Avisos']).map(String),
    banco_do_arquivo: parseStr(o, 'banco_do_arquivo', 'BancoDoArquivo') || undefined,
    conta_do_arquivo: parseStr(o, 'conta_do_arquivo', 'ContaDoArquivo') || undefined,
    periodo_inicio: parseStr(o, 'periodo_inicio', 'PeriodoInicio') || undefined,
    periodo_fim: parseStr(o, 'periodo_fim', 'PeriodoFim') || undefined,
    pendentes: parseNum(o, 'pendentes', 'Pendentes'),
    saldo_do_arquivo: o['saldo_do_arquivo'] != null ? parseNum(o, 'saldo_do_arquivo') : undefined,
    data_saldo_do_arquivo: parseStr(o, 'data_saldo_do_arquivo') || undefined,
  };
}

/** Uma linha do extrato importado e o movimento do caixa a que está casada. */
export interface LinhaExtrato {
  id: number;
  data: string;
  valor: number;
  /** Sentido como o banco informa: crédito entra, débito sai. */
  tipo: 'CREDIT' | 'DEBIT';
  descricao: string;
  fitid: string;
  conciliado: boolean;
  fluxo_caixa_id?: number;
  movimento_data?: string;
  movimento_descricao?: string;
  movimento_valor?: number;
  contas_pagar_id?: number;
  contas_receber_id?: number;
  /** O movimento nasceu desta linha ("Lançar no caixa"): desfazer o apaga. */
  lancado_pelo_extrato: boolean;
}

export interface ExtratoDaConta {
  saldo_sistema: number;
  resumo: {
    total: number; pendentes: number; conciliados: number;
    creditos_pendentes: number; debitos_pendentes: number;
  };
  linhas: LinhaExtrato[];
}

export type SituacaoExtrato = '' | 'pendente' | 'conciliado';

function parseLinhaExtrato(o: Obj): LinhaExtrato {
  return {
    id: parseNum(o, 'id'),
    data: parseStr(o, 'data').slice(0, 10),
    valor: parseNum(o, 'valor'),
    tipo: parseStr(o, 'tipo') === 'DEBIT' ? 'DEBIT' : 'CREDIT',
    descricao: parseStr(o, 'descricao'),
    fitid: parseStr(o, 'fitid'),
    conciliado: parseBool(o, 'conciliado'),
    fluxo_caixa_id: parseNum(o, 'fluxo_caixa_id') || undefined,
    movimento_data: parseStr(o, 'movimento_data').slice(0, 10) || undefined,
    movimento_descricao: parseStr(o, 'movimento_descricao') || undefined,
    movimento_valor: o['movimento_valor'] != null ? parseNum(o, 'movimento_valor') : undefined,
    contas_pagar_id: parseNum(o, 'contas_pagar_id') || undefined,
    contas_receber_id: parseNum(o, 'contas_receber_id') || undefined,
    lancado_pelo_extrato: parseBool(o, 'lancado_pelo_extrato'),
  };
}

/** O extrato importado da conta, com o resumo e o saldo do sistema. */
export async function getExtratoDaConta(
  contaBancariaID: number,
  filtro: { situacao?: SituacaoExtrato; data_inicio?: string; data_fim?: string } = {},
): Promise<ExtratoDaConta> {
  const params: Record<string, string> = {};
  if (filtro.situacao) params.situacao = filtro.situacao;
  if (filtro.data_inicio) params.data_inicio = filtro.data_inicio;
  if (filtro.data_fim) params.data_fim = filtro.data_fim;
  const { data } = await httpClient.get(`${BASE}/conciliacao/${contaBancariaID}/extrato`, { params });
  const o = unwrapObject(data);
  const r = unwrapObject(o['resumo']);
  return {
    saldo_sistema: parseNum(o, 'saldo_sistema'),
    resumo: {
      total: parseNum(r, 'total'),
      pendentes: parseNum(r, 'pendentes'),
      conciliados: parseNum(r, 'conciliados'),
      creditos_pendentes: parseNum(r, 'creditos_pendentes'),
      debitos_pendentes: parseNum(r, 'debitos_pendentes'),
    },
    linhas: unwrapArray(o['linhas']).map((l) => parseLinhaExtrato(l as Obj)),
  };
}

/** Movimento do caixa que pode casar com a linha do extrato. */
export interface CandidatoConciliacao {
  fluxo_caixa_id: number;
  data: string;
  valor: number;
  tipo: string;
  descricao: string;
  /** Documento do título baixado, quando o movimento veio de uma baixa. */
  documento?: string;
  contas_pagar_id?: number;
  contas_receber_id?: number;
  diferenca_dias: number;
}

export async function getCandidatosConciliacao(extratoID: number): Promise<CandidatoConciliacao[]> {
  const { data } = await httpClient.get(`${BASE}/conciliacao/extrato/${extratoID}/candidatos`);
  return unwrapArray(data).map((raw) => raw as Obj).map((o) => ({
    fluxo_caixa_id: parseNum(o, 'fluxo_caixa_id'),
    data: parseStr(o, 'data').slice(0, 10),
    valor: parseNum(o, 'valor'),
    tipo: parseStr(o, 'tipo'),
    descricao: parseStr(o, 'descricao'),
    documento: parseStr(o, 'documento') || undefined,
    contas_pagar_id: parseNum(o, 'contas_pagar_id') || undefined,
    contas_receber_id: parseNum(o, 'contas_receber_id') || undefined,
    diferenca_dias: parseNum(o, 'diferenca_dias'),
  }));
}

/** Casa a linha do extrato com o movimento escolhido. */
export async function conciliarLinhaExtrato(extratoID: number, fluxoCaixaID: number): Promise<void> {
  await httpClient.post(`${BASE}/conciliacao/extrato/${extratoID}/conciliar`, { fluxo_caixa_id: fluxoCaixaID });
}

/** Cria no caixa o movimento da linha (tarifa, IOF, aplicação…) e já o concilia. */
export async function lancarLinhaExtrato(extratoID: number, descricao?: string): Promise<void> {
  await httpClient.post(`${BASE}/conciliacao/extrato/${extratoID}/lancar`, { descricao: descricao ?? '' });
}

/** Solta a linha do movimento; o lançado pelo extrato é apagado. */
export async function desfazerConciliacao(extratoID: number): Promise<void> {
  await httpClient.post(`${BASE}/conciliacao/extrato/${extratoID}/desfazer`, {});
}

/** Roda a conciliação automática de novo (depois de baixar títulos, por exemplo). */
export async function autoConciliar(contaBancariaID: number): Promise<{ conciliados: number; pendentes: number }> {
  const { data } = await httpClient.post(`${BASE}/conciliacao/${contaBancariaID}/auto`, {});
  const o = unwrapObject(data);
  return { conciliados: parseNum(o, 'conciliados'), pendentes: parseNum(o, 'pendentes') };
}

/** O que a conferência do arquivo encontrou antes de enviar. */
export interface ConferenciaDoOFX {
  valido: boolean;
  /** Mensagem pronta para a tela quando não é OFX. */
  motivo?: string;
  lancamentos: number;
  banco?: string;
  conta?: string;
  periodo?: string;
}

/**
 * Confere se o arquivo escolhido é um extrato OFX, ANTES de enviar.
 *
 * A validação definitiva é do servidor — esta é a que dá resposta imediata e evita
 * subir um arquivo de megabytes para receber a recusa. A checagem é por ESTRUTURA,
 * não por extensão: um `.ofx` é só um nome, e um PDF renomeado passaria.
 */
export function conferirArquivoOFX(conteudo: string): ConferenciaDoOFX {
  const texto = conteudo.trim();
  if (!texto) {
    return { valido: false, lancamentos: 0, motivo: 'O arquivo está vazio.' };
  }
  const temRaiz = /<OFX>/i.test(texto);
  const temHeader = /OFXHEADER\s*[:=]/i.test(texto);
  if (!temRaiz && !temHeader) {
    return {
      valido: false, lancamentos: 0,
      motivo: `Este arquivo não é um extrato OFX: ${descreverArquivo(texto)}. `
        + 'No site do banco, baixe o extrato no formato OFX (Money / Open Financial Exchange).',
    };
  }
  const lancamentos = (texto.match(/<STMTTRN>/gi) ?? []).length;
  if (lancamentos === 0) {
    return {
      valido: false, lancamentos: 0,
      motivo: 'O arquivo é um OFX válido, mas não tem nenhum lançamento. '
        + 'Confira se o período escolhido no banco tem movimento.',
    };
  }
  // A identificação da conta vem do CABEÇALHO, antes do primeiro lançamento: uma
  // tag homônima dentro de um lançamento apontaria a conta errada no aviso.
  const cabecalho = texto.split(/<STMTTRN>/i)[0];
  const banco = /<BANKID>\s*([^<\s]+)/i.exec(cabecalho)?.[1];
  const conta = /<ACCTID>\s*([^<\s]+)/i.exec(cabecalho)?.[1];
  const inicio = /<DTSTART>\s*(\d{8})/i.exec(cabecalho)?.[1];
  const fim = /<DTEND>\s*(\d{8})/i.exec(cabecalho)?.[1];
  return {
    valido: true, lancamentos, banco, conta,
    periodo: inicio && fim ? `${dataOFX(inicio)} a ${dataOFX(fim)}` : undefined,
  };
}

function dataOFX(aaaammdd: string): string {
  return `${aaaammdd.slice(6, 8)}/${aaaammdd.slice(4, 6)}/${aaaammdd.slice(0, 4)}`;
}

/** Diz o que parece ter sido escolhido, para a recusa ajudar em vez de só barrar. */
function descreverArquivo(texto: string): string {
  if (texto.startsWith('{') || texto.startsWith('[')) return 'parece um arquivo JSON';
  if (texto.startsWith('%PDF')) return 'é um arquivo PDF';
  if (texto.startsWith('PK')) return 'é um ZIP, XLSX ou DOCX';
  if (texto.startsWith('<?xml')) return 'é um XML que não é OFX (nota fiscal, talvez)';
  if (texto.includes(';') || texto.includes(',')) return 'parece uma planilha ou CSV';
  return 'é um texto sem estrutura OFX';
}

/** Gera o arquivo de remessa CNAB 240 (VFIN0610). */
export async function gerarRemessaCnab240(remessa: { config: Obj; titulos: Obj[]; conta_bancaria_id?: number }): Promise<Blob> {
  const { data } = await httpClient.post<Blob>('/api/financial/cnab/remessa-240', remessa, { responseType: 'blob' });
  return data;
}

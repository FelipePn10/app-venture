import { pendenciasDoDia, repetirPedido, simularPromessa } from "@/services/gestaoService";
import { IbsCbsDaVenda } from "@/components/fiscal/IbsCbsDaVenda";
import { PrintButton } from "@/components/ui/PrintButton";
import { imprimirPedidoVenda } from "@/services/impressaoService";
import { FINALIDADES_COMPRA } from "@/services/customerService";
import { SelectUnidade } from "@/components/ui/SelectUnidade";
import { useState, useCallback, useEffect, useMemo } from "react";
import {
  type SalesOrderDTO,
  type SalesOrderItemDTO,
  listSalesOrders, searchSalesOrders,
  getSalesOrder,
  createSalesOrder,
  cancelSalesOrder,
  blockSalesOrder,
  unblockSalesOrder,
  changeSalesOrderStatus,
  createSalesOrderItem,
  cancelSalesOrderItem,
  updateSalesOrderItem,
  setSalesOrderCustomerPO,
  setSalesOrderPaymentTerm,
  PRESENCE_INDICATORS,
} from "@/services/salesOrderService";
import { errMessage, parseNum, parseStr } from "@/services/fiscalShared";
import { findSalesTablesForItem } from "@/services/salesPricingService";
import { getCustomer, avisosDoCliente } from "@/services/customerService";
import { ExportButton } from "@/components/ui/ExportButton";
import { LookupField } from "@/components/ui/LookupField";
import { EntityName } from "@/components/ui/EntityName";
import { loadCarriers, loadCustomers, loadEstablishments, loadInvoiceTypes, loadItems, loadPaymentConditions, loadProjects, loadRepresentatives, loadWarehouses, type LookupOption } from "@/services/lookups";
import {
  getSalesOrderCommissionSplit,
  saveSalesOrderCommissionSplit,
  COMMISSION_ROLES,
  COMMISSION_BASES,
  MAX_COMMISSION_REPRESENTATIVES,
  type RateioComissaoDTO,
  type RateioComissaoLinhaDTO,
} from "@/services/salesCommissionService";
import { hojeLocal } from "@/utils/dataLocal";
import { confirmar as confirmarDialogo, pedirTexto } from "@/components/ui/dialogos";
import { ReprogramacaoEntregaPanel } from "./ReprogramacaoEntregaPanel";
import { AndamentoPedidoPanel } from "./AndamentoPedidoPanel";
import { AtendimentoMrpPanel } from "./AtendimentoMrpPanel";

type Feedback = { type: "success" | "error" | "info"; message: string } | null;
type DetailTab = "dados" | "itens" | "comissao" | "mrp" | "entrega" | "andamento";
const today = () => hojeLocal();
const money = (n?: number) => (n ?? 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Status da capa → rótulo + classe de badge. */
const STATUS_META: Record<string, { label: string; cls: string }> = {
  R: { label: "Rascunho", cls: "draft" },
  P: { label: "Confirmado", cls: "info" },
  F: { label: "Faturado", cls: "ok" },
  CANCELLED: { label: "Cancelado", cls: "err" },
};
const statusMeta = (s?: string) => (s && STATUS_META[s]) || { label: s ?? "—", cls: "draft" };
/** Situação da linha do pedido (o atendido vem das NF-e autorizadas). */
const ITEM_STATUS: Record<string, string> = { OPEN: "Em aberto", PARTIAL: "Parcial", DELIVERED: "Atendido", CANCELLED: "Cancelado" };
const itemStatusLabel = (s?: string) => (s && ITEM_STATUS[s]) || s || "—";

const EMPTY_ORDER: SalesOrderDTO = {
  enterprise_code: 1, customer_code: 0, currency_code: "BRL", payment_term_code: 0,
  emission_date: today(), delivery_date: today(), commission_pct: 0, additional_days: 0,
};
const EMPTY_ITEM: SalesOrderItemDTO = {
  item_code: "", requested_qty: 1, unit_price: 0, warehouse_code: 0, sales_uom: "", discount_pct: 0,
};

export function Vvnd0200Page(): JSX.Element {
  const [orders, setOrders] = useState<SalesOrderDTO[]>([]);
  const [selected, setSelected] = useState<SalesOrderDTO | null>(null);
  const [newOrder, setNewOrder] = useState<SalesOrderDTO>(EMPTY_ORDER);
  /** O cliente escolhido exige o número do pedido de compra (VCLI0500). */
  const [exigePC, setExigePC] = useState(false);
  const [newItem, setNewItem] = useState<SalesOrderItemDTO>(EMPTY_ITEM);
  const [filterCustomer, setFilterCustomer] = useState("");
  const [filterStatus, setFilterStatus] = useState("");
  // Andamento: "campo=valor" da busca (análise comercial/financeira ou conferência).
  const [filterAndamento, setFilterAndamento] = useState("");
  const [listSearch, setListSearch] = useState("");
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<DetailTab>("dados");
  const [rateio, setRateio] = useState<RateioComissaoDTO | null>(null);
  const [rateioLinhas, setRateioLinhas] = useState<RateioComissaoLinhaDTO[]>([]);
  /** modo criação (form em branco) vs. visualização de um pedido existente */
  const [creating, setCreating] = useState(true);
  const [cancelDialog, setCancelDialog] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelComplement, setCancelComplement] = useState("");
  const [itemTableOptions, setItemTableOptions] = useState<LookupOption[]>([]);
  const [itemTablePrices, setItemTablePrices] = useState<Record<number, number>>({});

  const setO = useCallback(<K extends keyof SalesOrderDTO>(k: K, v: SalesOrderDTO[K]) => setNewOrder((p) => ({ ...p, [k]: v })), []);
  const setI = useCallback(<K extends keyof SalesOrderItemDTO>(k: K, v: SalesOrderItemDTO[K]) => setNewItem((p) => ({ ...p, [k]: v })), []);

  const selecionarItem = (code: string | number | undefined) => {
    const itemCode = String(code ?? "");
    setNewItem((current) => ({ ...current, item_code: itemCode, price_table_code: undefined, unit_price: 0 })); setItemTableOptions([]); setItemTablePrices({});
    if (itemCode) void run(async () => {
      const candidates = await findSalesTablesForItem(itemCode, {
        customerCode: selected?.customer_code ?? newOrder.customer_code,
        quantity: newItem.requested_qty,
        unit: newItem.sales_uom,
        currency: selected?.currency_code ?? newOrder.currency_code,
        referenceDate: selected?.emission_date ?? newOrder.emission_date,
      });
      const options = candidates.map(({ table, price }) => ({ code: table.code!, label: table.description || `Tabela ${table.code}`, sub: `Preço: R$ ${money(price.price)}` }));
      setItemTableOptions(options);
      setItemTablePrices(Object.fromEntries(candidates.map(({ table, price }) => [table.code!, price.price])));
      const preferred = candidates.find((candidate) => candidate.autoSelected)
        ?? candidates.find(({ table }) => table.code === (selected?.price_table_code ?? newOrder.price_table_code))
        ?? (candidates.length === 1 ? candidates[0] : undefined);
      if (preferred) setNewItem((current) => ({ ...current, price_table_code: preferred.table.code, unit_price: preferred.price.price, sales_uom: preferred.price.ume || current.sales_uom }));
      else if (candidates.length === 0) setFeedback({ type: "error", message: `O item ${itemCode} não possui preço ativo em nenhuma tabela de venda.` });
      else setFeedback({ type: "info", message: "O item existe em mais de uma tabela. Selecione uma das tabelas válidas." });
    });
  };

  const run = useCallback(async (fn: () => Promise<void>) => {
    setBusy(true); setFeedback(null);
    try { await fn(); } catch (e) { setFeedback({ type: "error", message: errMessage(e) }); } finally { setBusy(false); }
  }, []);

  const refreshSelected = useCallback(async (code: number) => {
    const detail = await getSalesOrder(code);
    setSelected(detail);
    setOrders((current) => current.map((order) => order.code === code ? { ...order, ...detail } : order));
    // O rateio de comissão vem junto: o pedido pode ter mais de um representante
    // (o da região e o parceiro que trouxe o cliente), e a capa mostra só um.
    const rt = await getSalesOrderCommissionSplit(code).catch(() => null);
    setRateio(rt);
    setRateioLinhas(rt?.representatives.map((l) => ({ ...l })) ?? []);
  }, []);

  const somaRateioPct = useMemo(() => rateioLinhas.reduce((acc, l) => acc + (Number(l.commission_pct) || 0), 0), [rateioLinhas]);
  const addRepresentante = () => setRateioLinhas((atual) => atual.length >= MAX_COMMISSION_REPRESENTATIVES ? atual : [...atual, {
    representative_code: 0,
    role: atual.some((l) => l.role === "PRINCIPAL") ? "PARCEIRO" : "PRINCIPAL",
    commission_pct: 0,
    commission_base: "TOTAL_PRODUTOS",
  }]);
  const alterarRepresentante = (idx: number, campo: keyof RateioComissaoLinhaDTO, valor: string | number) => {
    setRateioLinhas((atual) => atual
      .map((l, i) => (i === idx ? { ...l, [campo]: valor } as RateioComissaoLinhaDTO : l))
      // Só um principal: marcar outro rebaixa o anterior aqui, sem gastar uma
      // ida ao servidor para ouvir "não".
      .map((l, i) => (campo === "role" && valor === "PRINCIPAL" && i !== idx && l.role === "PRINCIPAL" ? { ...l, role: "PARCEIRO" } : l)));
  };
  const removerRepresentante = (idx: number) => setRateioLinhas((atual) => atual.filter((_, i) => i !== idx));
  const salvarRateio = () => { const code = selected?.code; if (!code) return; void run(async () => {
    const atualizado = await saveSalesOrderCommissionSplit(code, rateioLinhas.filter((l) => l.representative_code > 0));
    setRateio(atualizado);
    setRateioLinhas(atualizado.representatives.map((l) => ({ ...l })));
    await refreshSelected(code);
    setFeedback({ type: "success", message: `Rateio gravado: ${atualizado.representatives.length} representante(s), R$ ${money(atualizado.total_valor)} de comissão.` });
  }); };

  const listarTodos = () => run(async () => { setOrders(await listSalesOrders()); });
  // Os filtros se somam (antes escolher o cliente apagava a situação e
  // vice-versa): vão juntos para a busca do backend.
  const aplicarFiltro = () => run(async () => {
    if (!filterCustomer && !filterStatus && !filterAndamento) { setOrders(await listSalesOrders()); return; }
    const [campo, valor] = filterAndamento.split("=");
    setOrders(await searchSalesOrders({ status: filterStatus || undefined, customer_code: filterCustomer ? Number(filterCustomer) : undefined, ...(campo ? { [campo]: valor } : {}) }));
  });

  const novoPedido = () => { setCreating(true); setSelected(null); setNewOrder(EMPTY_ORDER); setExigePC(false); setTab("dados"); setFeedback(null); };
  const selecionarCliente = (code: string | number | undefined) => {
    const customerCode = Number(code ?? 0); setO("customer_code", customerCode);
    if (customerCode) void run(async () => {
      // Do cadastro vêm portador e frete; preço é da tabela do item e a
      // condição de pagamento se negocia no pedido.
      const customer = await getCustomer(customerCode);
      const carrier = parseNum(customer, "carrier_code");
      const freight = parseStr(customer, "freight_type");
      setNewOrder((p) => ({
        ...p,
        carrier_code: p.carrier_code || carrier || undefined,
        freight_type: p.freight_type || freight || undefined,
      }));
      setExigePC(customer["requires_customer_po"] === true);
      const avisos = avisosDoCliente(customer);
      if (avisos.length) setFeedback({ type: "info", message: avisos.join(" · ") });
    });
  };
  const alterarPedidoDeCompra = () => run(async () => {
    if (!selected?.code) return;
    const po = await pedirTexto({ titulo: "Pedido de compra do cliente", rotulo: "Número (até 15 caracteres)", valorInicial: selected.customer_po_number ?? "", maximo: 15, opcional: true, rotuloConfirmar: "Gravar" });
    if (po === null) return;
    await setSalesOrderCustomerPO(selected.code, po.trim());
    await refreshSelected(selected.code);
    setFeedback({ type: "success", message: po.trim() ? "Pedido de compra do cliente gravado." : "Pedido de compra do cliente removido." });
  });
  const alterarCondicao = (cond: number | undefined) => run(async () => {
    // Pedido bloqueado: a mesma condição vai ao servidor, que reabre a liberação de crédito se ela faltou.
    if (!selected?.code || !cond || (cond === selected.payment_term_code && !selected.is_blocked)) return;
    const code = selected.code;
    // Com erro também recarrega: a troca pode ter gravado e bloqueado o pedido antes
    // de a liberação falhar, e a tela mostraria a condição e a situação antigas.
    const r = await setSalesOrderPaymentTerm(code, cond).catch(async (e) => { await refreshSelected(code).catch(() => undefined); throw e; });
    await refreshSelected(code);
    setFeedback(r.bloqueado_por_credito
      ? { type: "info", message: "Com esta condição o pedido passa do limite de crédito do cliente e está bloqueado: a liberação foi pedida na análise de crédito." }
      : { type: "success", message: "Condição de pagamento trocada. A nota do pedido já sai com ela." });
  });
  // Prazo possível (promessa de entrega): o saldo das linhas contra o estoque,
  // o que já vai entrar e a reposição pela estrutura — sem gravar nada.
  const prazoPossivel = () => { const linhas = (selected?.items ?? [])
      .filter((l) => l.status !== "CANCELLED" && l.item_code)
      .map((l) => ({ item_code: l.item_code, quantity: String(Math.max(0, (l.requested_qty ?? 0) - (l.attended_qty ?? 0) - (l.cancelled_qty ?? 0))) }))
      .filter((l) => Number(l.quantity) > 0);
    if (!linhas.length) { setFeedback({ type: "info", message: "Não há saldo a entregar neste pedido." }); return; }
    void run(async () => {
      const r = await simularPromessa(linhas);
      const ultima = r.reduce((m, p) => (p.promised_date > m ? p.promised_date : m), "");
      const br = (iso: string) => new Date(`${iso.slice(0, 10)}T12:00:00`).toLocaleDateString("pt-BR");
      const ORIGEM: Record<string, string> = { ESTOQUE: "do estoque", ENTRADA_PREVISTA: "entrada já prevista", NOVA_PRODUCAO: "fabricar", NOVA_COMPRA: "comprar" };
      const detalhe = r.map((p) => `${p.item_code}: ${ORIGEM[p.source] ?? p.source}, pronto em ${br(p.promised_date)}`).join(" · ");
      const combinada = selected?.delivery_date?.slice(0, 10);
      const atrasa = combinada && ultima && ultima.slice(0, 10) > combinada;
      setFeedback({ type: atrasa ? "error" : "success", message: `Prazo possível: ${br(ultima)}${combinada ? ` (entrega combinada ${br(combinada)}${atrasa ? " — antes do possível: renegocie ou reprograme" : " — dá para cumprir"})` : ""}. ${detalhe}.` });
    });
  };
  // Repetir: copia o pedido como rascunho novo, com o preço de hoje.
  const repetir = (code?: number) => { if (!code) return; void run(async () => {
    const r = await repetirPedido(code);
    setOrders(await listSalesOrders());
    setCreating(false); setTab("dados"); await refreshSelected(r.code);
    setFeedback({ type: r.skipped.length ? "info" : "success", message: `Pedido ${r.code} criado como rascunho com ${r.lines} linha(s) do pedido ${code}${r.skipped.length ? `. Ficaram de fora: ${r.skipped.join("; ")}` : ""}.` });
  }); };
  const abrir = (code?: number) => { if (!code) return; setCreating(false); setTab("dados"); void run(async () => { await refreshSelected(code); }); };

  const criarPedido = () => run(async () => {
    if (!newOrder.customer_code) { setFeedback({ type: "error", message: "Cliente é obrigatório." }); return; }
    if (!newOrder.enterprise_code) { setFeedback({ type: "error", message: "Estabelecimento é obrigatório." }); return; }
    const created = await createSalesOrder(newOrder);
    setNewOrder(EMPTY_ORDER);
    setOrders(await listSalesOrders());
    if (created.code) { setCreating(false); await refreshSelected(created.code); }
    setFeedback({ type: "success", message: `Pedido ${created.code} criado como rascunho.` });
  });

  const confirmar = (code?: number) => { if (code) void run(async () => {
    await changeSalesOrderStatus(code, "P"); await refreshSelected(code);
    // A confirmação roda a análise de crédito: diz logo se o pedido ficou bloqueado.
    const confirmado = await getSalesOrder(code);
    setFeedback(confirmado.is_blocked
      ? { type: "error", message: `Pedido ${code} confirmado, mas ficou bloqueado (crédito ou bloqueio manual). Libere-o antes de faturar.` }
      : { type: "success", message: `Pedido ${code} confirmado: crédito aprovado; o que há em estoque foi reservado e o que falta foi para o planejamento.` });
  }); };
  const cancelar = (code?: number) => { if (code) void run(async () => {
    if (!cancelReason.trim()) { setFeedback({ type: "error", message: "Informe o motivo do cancelamento." }); return; }
    await cancelSalesOrder(code, cancelReason.trim(), cancelComplement.trim() || undefined); await refreshSelected(code);
    setCancelDialog(false); setCancelReason(""); setCancelComplement("");
    setFeedback({ type: "success", message: `Pedido ${code} cancelado.` });
  }); };
  const bloquear = (code?: number) => { if (code) void run(async () => {
    await blockSalesOrder(code); await refreshSelected(code);
    setFeedback({ type: "success", message: `Pedido ${code} bloqueado.` });
  }); };
  const desbloquear = (code?: number) => { if (code) void run(async () => {
    await unblockSalesOrder(code); await refreshSelected(code);
    setFeedback({ type: "success", message: `Pedido ${code} desbloqueado.` });
  }); };

  const adicionarItem = () => { const code = selected?.code; if (!code) return; void run(async () => {
    if (!newItem.item_code) { setFeedback({ type: "error", message: "Informe o código do item." }); return; }
    if (!newItem.price_table_code) { setFeedback({ type: "error", message: "Selecione uma tabela que possua preço válido para o item." }); return; }
    const validTables = await findSalesTablesForItem(newItem.item_code, {
      customerCode: selected?.customer_code,
      quantity: newItem.requested_qty,
      unit: newItem.sales_uom,
      currency: selected?.currency_code,
      referenceDate: selected?.emission_date,
    });
    const resolved = validTables.find(({ table }) => table.code === newItem.price_table_code);
    if (!resolved) { setFeedback({ type: "error", message: "A tabela selecionada não possui preço válido para este item nas condições atuais." }); return; }
    await createSalesOrderItem({ ...newItem, sales_order_code: code, price_table_code: resolved.table.code, unit_price: resolved.price.price });
    setNewItem(EMPTY_ITEM); setItemTableOptions([]); setItemTablePrices({}); await refreshSelected(code);
    setFeedback({ type: "success", message: "Item adicionado ao pedido." });
  }); };
  const cancelarItem = async (it: SalesOrderItemDTO) => {
    const code = selected?.code; if (!code || !it.code) return;
    const atendido = it.attended_qty ?? 0;
    const ok = await confirmarDialogo({
      titulo: "Cancelar item do pedido?",
      mensagem: atendido > 0
        ? `Já foram faturados ${atendido} de ${it.requested_qty}. Só o saldo em aberto será cancelado e a reserva de estoque dele, liberada.`
        : "O item sai da carteira e a reserva de estoque dele é liberada.",
      assunto: `Pedido ${code} · seq. ${it.sequence ?? "—"} · item ${it.item_code ?? "—"}`,
      rotulo: "Cancelar item", rotuloVoltar: "Manter item", tom: "perigo",
    });
    if (!ok) return;
    void run(async () => {
      await cancelSalesOrderItem(it.code!); await refreshSelected(code);
      setFeedback({ type: "success", message: atendido > 0 ? `Saldo do item seq. ${it.sequence} cancelado.` : `Item seq. ${it.sequence} cancelado.` });
    });
  };
  const alterarQtd = async (it: SalesOrderItemDTO) => {
    const code = selected?.code; if (!code || !it.code) return;
    const minimo = (it.attended_qty ?? 0) + (it.cancelled_qty ?? 0);
    const resposta = await pedirTexto({
      titulo: "Alterar quantidade do item",
      mensagem: minimo > 0
        ? `Já foram atendidos ${it.attended_qty ?? 0} e cancelados ${it.cancelled_qty ?? 0}: a nova quantidade não pode ficar abaixo de ${minimo}. O preço é conferido na tabela pela nova quantidade e a reserva de estoque acompanha o saldo.`
        : "O preço é conferido na tabela pela nova quantidade e a reserva de estoque acompanha o saldo.",
      assunto: `Pedido ${code} · seq. ${it.sequence ?? "—"} · item ${it.item_code ?? "—"}`,
      rotulo: "Nova quantidade", tipo: "number", valorInicial: String(it.requested_qty ?? ""), rotuloConfirmar: "Alterar",
    });
    if (resposta === null) return;
    const nova = Number(resposta.replace(",", "."));
    if (!Number.isFinite(nova) || nova <= 0) { setFeedback({ type: "error", message: "Informe uma quantidade maior que zero." }); return; }
    if (nova < minimo) { setFeedback({ type: "error", message: `A quantidade não pode ficar abaixo de ${minimo} (já atendido + cancelado).` }); return; }
    if (nova === it.requested_qty) return;
    void run(async () => {
      // A linha vai inteira: o atendido e o cancelado o servidor mantém pelos dele.
      await updateSalesOrderItem(String(it.code), { ...it, requested_qty: nova, delivery_date: it.delivery_date?.slice(0, 10) });
      await refreshSelected(code);
      setFeedback({ type: "success", message: `Quantidade do item seq. ${it.sequence} alterada para ${nova}.` });
    });
  };
  /** Linha com saldo em aberto num pedido que ainda não foi faturado nem cancelado. */
  const podeCancelarLinha = (it: SalesOrderItemDTO) =>
    selected?.status !== "F" && selected?.status !== "CANCELLED" && (it.status === "OPEN" || it.status === "PARTIAL" || !it.status);

  const items = useMemo(() => selected?.items ?? [], [selected?.items]);
  const itemsTotal = useMemo(() => items.reduce((s, it) => s + (it.total_net ?? 0), 0), [items]);
  const isDraft = selected?.status === "R";

  // Pedidos que o cliente fez pelo portal: o aviso fica no topo até alguém
  // confirmar (vem da Central de Pendências, a mesma contagem do cartão).
  const [portalAbertos, setPortalAbertos] = useState(0);
  const [soPortal, setSoPortal] = useState(false);
  const contarPortal = useCallback(() => {
    void pendenciasDoDia().then((l) => setPortalAbertos(l.find((p) => p.key === "pedidos_portal")?.count ?? 0)).catch(() => setPortalAbertos(0));
  }, []);
  useEffect(() => { contarPortal(); }, [contarPortal, orders]);
  const verPedidosDoPortal = () => void run(async () => { setOrders(await listSalesOrders()); setSoPortal(true); });

  const visibleOrders = useMemo(() => {
    const q = listSearch.trim().toLowerCase();
    const base = soPortal ? orders.filter((o) => o.origin === "PORTAL" && o.status === "R") : orders;
    if (!q) return base;
    return base.filter((o) => String(o.code ?? "").includes(q) || String(o.customer_code ?? "").includes(q));
  }, [orders, listSearch, soPortal]);

  const sm = statusMeta(selected?.status);

  return (
    <div className="erp-screen">
      {/* ── TITLE BAR ─────────────────────────────────────────────────── */}
      <header className="erp-titlebar">
        <div className="erp-brand"><div className="erp-brand-logo">V</div></div>
        <nav className="erp-crumbs">
          <span className="erp-crumb-mut">Comercial &amp; Vendas</span>
          <span className="erp-crumb-sep">›</span>
          <span className="erp-crumb-cur">Pedido de Venda</span>
          <span className="erp-crumb-code">VVND0200</span>
        </nav>
        <div className="erp-titlebar-spacer" />
        <span className="erp-titlebar-meta">Fluxo: Rascunho → Confirmado → Faturado</span>
      </header>

      {/* ── TOOLBAR ───────────────────────────────────────────────────── */}
      <div className="erp-toolbar">
        <div className="erp-tgroup">
          <button className="erp-btn erp-btn-primary" onClick={novoPedido} disabled={busy}>
            <svg width="13" height="13" viewBox="0 0 14 14" fill="none"><path d="M7 2v10M2 7h10" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/></svg>
            Novo pedido
          </button>
        </div>
        <div className="erp-tgroup">
          <span className="erp-tgroup-label">Pedido</span>
          <button className="erp-btn erp-btn-dark" onClick={() => confirmar(selected?.code)} disabled={busy || !isDraft}>Confirmar</button>
          {selected?.is_blocked
            ? <button className="erp-btn" onClick={() => desbloquear(selected?.code)} disabled={busy}>Desbloquear</button>
            : <button className="erp-btn" onClick={() => bloquear(selected?.code)} disabled={busy || !selected}>Bloquear</button>}
          <button className="erp-btn erp-btn-danger" onClick={() => { setCancelReason(""); setCancelComplement(""); setCancelDialog(true); }} disabled={busy || !selected || selected?.status === "CANCELLED" || selected?.status === "F"}
            title={selected?.status === "F" ? "Pedido faturado: cancele a NF-e antes — ela devolve o pedido à carteira" : undefined}>Cancelar</button>
          <button className="erp-btn" onClick={prazoPossivel} disabled={busy || !selected?.code || !(selected?.items?.length)}
            title="Quando dá para entregar o saldo do pedido: estoque, entradas previstas e reposição pela estrutura">Prazo possível</button>
          <button className="erp-btn" onClick={() => repetir(selected?.code)} disabled={busy || !selected?.code}
            title="Cria um pedido novo, em rascunho, com os mesmos itens e o preço de hoje">Repetir pedido</button>
          <PrintButton label="Imprimir pedido" onPrint={() => imprimirPedidoVenda(selected!.code!)} disabled={busy || !selected?.code}
            title="PDF do pedido para o cliente: entrega, condições, itens com impostos, parcelas, totais e aceite" />
        </div>
        <div className="erp-tspacer" />
        <div className="erp-tgroup">
          <span className="erp-tgroup-label">Filtrar</span>
          <div style={{ width: 170 }}><LookupField value={filterCustomer ? Number(filterCustomer) : undefined} loader={loadCustomers} entityLabel="cliente" placeholder="Cliente (todos)" onChange={(code) => setFilterCustomer(code ? String(code) : "")} /></div>
          <select className="erp-tselect" style={{ width: 130 }} value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)}>
            <option value="">Todos status</option>
            <option value="R">Rascunho</option><option value="P">Confirmado</option><option value="F">Faturado</option><option value="CANCELLED">Cancelado</option>
          </select>
          <select className="erp-tselect" style={{ width: 190 }} aria-label="Andamento" value={filterAndamento} onChange={(e) => setFilterAndamento(e.target.value)}>
            <option value="">Todo andamento</option>
            <option value="commercial_analysis_status=NOT_ANALYZED">Análise comercial pendente</option>
            <option value="financial_analysis_status=NOT_ANALYZED">Análise financeira pendente</option>
            <option value="commercial_analysis_status=REJECTED">Reprovado no comercial</option>
            <option value="financial_analysis_status=REJECTED">Reprovado no financeiro</option>
            <option value="conference_status=PENDING">Conferência pendente</option>
            <option value="conference_status=DIVERGENT">Conferência com divergência</option>
          </select>
          <button className="erp-btn" onClick={aplicarFiltro} disabled={busy}>Aplicar</button>
          <button className="erp-btn" onClick={listarTodos} disabled={busy}>Listar todos</button>
        </div>
        <div className="erp-tgroup">
          <ExportButton title="VVND0200 — Pedido de Venda" filename="vvnd0200" build={() => ({
            columns: ["Código", "Cliente", "Situação", "Emissão", "Entrega", "Comissão %", "Total bruto", "Total líquido", "Bloqueado"],
            rows: visibleOrders.map((o) => [String(o.code ?? ""), String(o.customer_code ?? ""), statusMeta(o.status).label, o.emission_date?.slice(0, 10) ?? "—", o.delivery_date?.slice(0, 10) ?? "—", String(o.commission_pct ?? 0), money(o.total_gross), money(o.total_net), o.is_blocked ? "Sim" : "Não"]),
            subtitle: filterCustomer ? `Cliente ${filterCustomer}` : filterStatus ? `Status ${statusMeta(filterStatus).label}` : "Todos os pedidos",
          })} />
        </div>
      </div>

      <div className="erp-content">
      {feedback && (
        <div className={`erp-feedback ${feedback.type}`}>
          {busy && <span className="erp-spin" />}{feedback.message}
        </div>
      )}

      {portalAbertos > 0 && (
        <div className="erp-feedback info" role="status" style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <span style={{ flex: 1 }}><strong>{portalAbertos} pedido(s) feito(s) pelo cliente no portal</strong> aguardam a sua confirmação (preço e prazo). O cliente vê "Aguardando confirmação" até você confirmar.</span>
          {soPortal
            ? <button className="erp-btn erp-btn-sm" onClick={() => setSoPortal(false)}>Mostrar todos</button>
            : <button className="erp-btn erp-btn-sm erp-btn-primary" onClick={verPedidosDoPortal}>Ver pedidos do portal</button>}
        </div>
      )}

      {/* ── MASTER-DETAIL ─────────────────────────────────────────────── */}
      <div className="erp-main">
        {/* LIST */}
        <aside className="erp-list-panel">
          <div className="erp-panel-head">
            <span className="erp-panel-title">Pedidos</span>
            <span className="erp-count">{visibleOrders.length}</span>
            <div className="erp-panel-head-spacer" />
            <input className="erp-search" placeholder="Buscar…" value={listSearch} onChange={(e) => setListSearch(e.target.value)} />
          </div>
          <div className="erp-list">
            {visibleOrders.length === 0 && (
              <div className="erp-list-empty">Nenhum pedido carregado.<br />Use <strong>Aplicar</strong> ou <strong>Listar todos</strong> na barra acima.</div>
            )}
            {visibleOrders.map((o) => {
              const m = statusMeta(o.status);
              return (
                <div key={o.code} className={`erp-list-row${selected?.code === o.code ? " sel" : ""}`} onClick={() => abrir(o.code)}>
                  <span className="erp-list-code">#{o.code}</span>
                  <span className="erp-list-sub"><EntityName code={o.customer_code} loader={loadCustomers} prefix="Cliente" /></span>
                  <span className="erp-list-money">R$ {money(o.total_net)}</span>
                  <div className="erp-list-meta">
                    <span className={`erp-badge ${m.cls}`}>{m.label}</span>
                    {o.is_blocked && <span className="erp-badge warn">Bloqueado</span>}
                    {o.origin === "PORTAL" && <span className="erp-badge info" title="Pedido feito pelo próprio cliente no portal">Portal</span>}
                    <span style={{ marginLeft: "auto", fontSize: 11, color: "var(--v-text-3)" }}>{o.emission_date?.slice(0, 10)}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </aside>

        {/* DETAIL */}
        <section className="erp-detail-panel">
          {creating ? (
            <>
              <div className="erp-tabs"><button className="erp-tab active">Novo pedido</button></div>
              <div className="erp-detail-body">
                <div className="erp-fieldset">
                  <div className="erp-fieldset-head">Identificação</div>
                  <div className="erp-fieldset-body">
                    <div className="erp-field erp-c3">
                      <label className="erp-label">Nº do pedido</label>
                      <input className="erp-input" value="(gerado automaticamente)" readOnly />
                    </div>
                    <div className="erp-field erp-c3">
                      <label className="erp-label erp-req">Estabelecimento</label>
                      <LookupField value={newOrder.enterprise_code} loader={loadEstablishments} entityLabel="estabelecimento" placeholder="Selecionar estabelecimento" clearable={false} onChange={(code) => setO("enterprise_code", code ?? 0)} />
                    </div>
                    <div className="erp-field erp-c3">
                      <label className="erp-label erp-req">Cliente</label>
                      <LookupField value={newOrder.customer_code} loader={loadCustomers} entityLabel="cliente" placeholder="Selecionar cliente" onChange={selecionarCliente} />
                    </div>
                    <div className="erp-field erp-c3">
                      <label className="erp-label">Moeda</label>
                      <select className="erp-input" value={newOrder.currency_code ?? "BRL"} onChange={(e) => setO("currency_code", e.target.value)}><option value="BRL">Real (BRL)</option><option value="USD">Dólar (USD)</option><option value="EUR">Euro (EUR)</option></select>
                    </div>
                  </div>
                </div>
                <div className="erp-fieldset">
                  <div className="erp-fieldset-head">Condições comerciais</div>
                  <div className="erp-fieldset-body">
                    <div className="erp-field erp-c3"><label className="erp-label">Condição de pagamento</label><LookupField value={newOrder.payment_term_code} loader={loadPaymentConditions} entityLabel="condição de pagamento" placeholder="Negociada neste pedido" onChange={(code) => setO("payment_term_code", code ?? undefined)} /></div>
                    <div className="erp-field erp-c3"><label className="erp-label">Comissão %</label><input className="erp-input num" type="number" value={newOrder.commission_pct || ""} onChange={(e) => setO("commission_pct", Number(e.target.value))} /></div>
                    <div className="erp-field erp-c3"><label className={`erp-label${exigePC ? " erp-req" : ""}`}>Pedido de compra do cliente</label><input className="erp-input" maxLength={15} value={newOrder.customer_po_number ?? ""} onChange={(e) => setO("customer_po_number", e.target.value || undefined)} /><span className="erp-field-hint">{exigePC ? "Este cliente exige: sem ele o pedido não é confirmado." : "Vai para a NF-e (xPed)."}</span></div>
                    <div className="erp-field erp-c3"><label className="erp-label">Finalidade da compra</label><select className="erp-input" value={newOrder.finalidade_compra ?? ""} onChange={(e) => setO("finalidade_compra", e.target.value || undefined)}>{FINALIDADES_COMPRA.map((f) => <option key={f.value} value={f.value}>{f.value === "" ? "Do cadastro do cliente" : f.label}</option>)}</select><span className="erp-field-hint">Define a tributação: uso, consumo ou ativo é consumidor final.</span></div>
                    <div className="erp-field erp-c3"><label className="erp-label">Emissão</label><input className="erp-input" type="date" value={newOrder.emission_date ?? ""} onChange={(e) => setO("emission_date", e.target.value)} /></div>
                    <div className="erp-field erp-c3"><label className="erp-label">Entrega</label><input className="erp-input" type="date" value={newOrder.delivery_date ?? ""} onChange={(e) => setO("delivery_date", e.target.value)} /></div>
                    <div className="erp-field erp-c3"><label className="erp-label">Canal de venda</label><input className="erp-input" value={newOrder.sales_channel ?? ""} placeholder="Ex.: representante, e-commerce" onChange={(e) => setO("sales_channel", e.target.value || undefined)} /></div>
                    <div className="erp-field erp-c3"><label className="erp-label">Pedido do representante</label><input className="erp-input num" type="number" value={newOrder.representative_order_number ?? ""} onChange={(e) => setO("representative_order_number", e.target.value ? Number(e.target.value) : undefined)} /></div>
                  </div>
                </div>

                <div className="erp-fieldset">
                  <div className="erp-fieldset-head">Nota fiscal</div>
                  <div className="erp-fieldset-body">
                    <div className="erp-field erp-c4">
                      <label className="erp-label">Indicador de presença</label>
                      <select className="erp-input" value={newOrder.presence_indicator ?? ""} onChange={(e) => setO("presence_indicator", e.target.value || undefined)}>
                        <option value="">Usar o padrão do estabelecimento</option>
                        {PRESENCE_INDICATORS.map((p) => <option key={p.value} value={p.value}>{p.value} — {p.label}</option>)}
                      </select>
                      <span className="erp-field-hint">Campo obrigatório da NF-e (indPres). Errado, a SEFAZ rejeita a nota.</span>
                    </div>
                    <div className="erp-field erp-c4"><label className="erp-label">Tipo de NF padrão</label><LookupField value={newOrder.default_nf_type ? Number(newOrder.default_nf_type) : undefined} loader={loadInvoiceTypes} entityLabel="tipo de nota" placeholder="Nenhum" clearable onChange={(code) => setO("default_nf_type", code ? String(code) : undefined)} /><span className="erp-field-hint">Vem escolhido no faturamento do pedido; lá dá para trocar.</span></div>
                    <div className="erp-field erp-c4"><label className="erp-label">Estabelecimento de cobrança</label><LookupField value={newOrder.collection_establishment_code} loader={loadEstablishments} entityLabel="estabelecimento" placeholder="O mesmo do pedido" clearable onChange={(code) => setO("collection_establishment_code", code ? Number(code) : undefined)} /></div>
                  </div>
                </div>

                <div className="erp-fieldset">
                  <div className="erp-fieldset-head">Transporte e expedição</div>
                  <div className="erp-fieldset-body">
                    <div className="erp-field erp-c3" title="Banco ou carteira por onde o cliente paga. Vem do cliente (VCLI0500) e serve de critério na Política Comercial de Descontos (VPDV0108). Não vai para a NF-e nem para os títulos. Cadastre na VCLI0500 → Cadastros de apoio → Portador. Não é obrigatório."><label className="erp-label erp-label-tip">Portador (cobrança)</label><LookupField value={newOrder.carrier_code} loader={loadCarriers} entityLabel="portador" placeholder="Do cadastro do cliente" dica="Banco ou carteira por onde o cliente paga. Vem do cliente (VCLI0500) e serve de critério na Política Comercial de Descontos (VPDV0108). Não vai para a NF-e nem para os títulos. Cadastre na VCLI0500 → Cadastros de apoio → Portador. Não é obrigatório." clearable onChange={(code) => setO("carrier_code", code ? Number(code) : undefined)} /></div>
                    <div className="erp-field erp-c2">
                      <label className="erp-label">Frete</label>
                      <select className="erp-input" value={newOrder.freight_type ?? ""} onChange={(e) => setO("freight_type", e.target.value || undefined)}>
                        <option value="">Não informado</option>
                        <option value="CIF">CIF — remetente paga</option>
                        <option value="FOB">FOB — destinatário paga</option>
                        <option value="TERCEIROS">Terceiros</option>
                        <option value="SEM_FRETE">Sem frete</option>
                      </select>
                    </div>
                    <div className="erp-field erp-c2"><label className="erp-label">Volumes</label><input className="erp-input num" type="number" value={newOrder.volume_quantity || ""} onChange={(e) => setO("volume_quantity", Number(e.target.value))} /></div>
                    <div className="erp-field erp-c2"><label className="erp-label">Espécie</label><input className="erp-input" value={newOrder.volume_type ?? ""} placeholder="caixa, palete" onChange={(e) => setO("volume_type", e.target.value || undefined)} /></div>
                    <div className="erp-field erp-c2"><label className="erp-label">Peso líquido (kg)</label><input className="erp-input num" type="number" step="0.001" value={newOrder.net_weight || ""} onChange={(e) => setO("net_weight", Number(e.target.value))} /></div>
                    <div className="erp-field erp-c2"><label className="erp-label">Peso bruto (kg)</label><input className="erp-input num" type="number" step="0.001" value={newOrder.gross_weight || ""} onChange={(e) => setO("gross_weight", Number(e.target.value))} /></div>
                    <div className="erp-field erp-c12"><span className="erp-field-hint">Peso e volume alimentam o romaneio e os campos de transporte da NF-e.</span></div>
                  </div>
                </div>

                <div className="erp-fieldset">
                  <div className="erp-fieldset-head">Projeto</div>
                  <div className="erp-fieldset-body">
                    <div className="erp-field erp-c9"><label className="erp-label">Projeto</label>
                      {/* Do cadastro de Projetos (VPLA0120): a OF deste pedido herda o projeto, e as dos componentes também. */}
                      <LookupField value={newOrder.project_code || undefined} loader={loadProjects} entityLabel="projeto" clearable allowManualCode={false} textoLivre
                        placeholder="Sem projeto" vazio="Nenhum projeto cadastrado — cadastre na VPLA0120"
                        onChange={(c, op) => { setO("project_code", c ? String(c) : undefined); setO("project_name", c ? op?.label ?? newOrder.project_name : undefined); }} /></div>
                    <div className="erp-field erp-c12"><span className="erp-field-hint">Usado para agrupar pedidos de uma mesma obra ou contrato.</span></div>
                  </div>
                </div>
                <div style={{ display: "flex", gap: 8 }}>
                  <button className="erp-btn erp-btn-primary" onClick={criarPedido} disabled={busy}>
                    {busy && <span className="erp-spin" />}Criar pedido
                  </button>
                  <button className="erp-btn" onClick={() => setNewOrder(EMPTY_ORDER)} disabled={busy}>Limpar</button>
                </div>
              </div>
            </>
          ) : selected ? (
            <>
              <div className="erp-tabs">
                <button className={`erp-tab${tab === "dados" ? " active" : ""}`} onClick={() => setTab("dados")}>Dados gerais</button>
                <button className={`erp-tab${tab === "itens" ? " active" : ""}`} onClick={() => setTab("itens")}>Itens ({items.length})</button>
                <button className={`erp-tab${tab === "comissao" ? " active" : ""}`} onClick={() => setTab("comissao")}>Comissão ({rateioLinhas.length})</button>
                <button className={`erp-tab${tab === "mrp" ? " active" : ""}`} onClick={() => setTab("mrp")} disabled={isDraft} title={isDraft ? "O pedido entra no MRP depois de confirmado" : undefined}>Atendimento (MRP)</button>
                <button className={`erp-tab${tab === "entrega" ? " active" : ""}`} onClick={() => setTab("entrega")} disabled={selected.status === "CANCELLED"} title="Reprogramar a data de entrega e ver o histórico de remarcações">Entrega</button>
                <button className={`erp-tab${tab === "andamento" ? " active" : ""}`} onClick={() => setTab("andamento")} disabled={isDraft} title={isDraft ? "Análise e conferência valem depois de confirmar o pedido" : "Análise comercial e financeira, conferência, atendimento e atraso"}>Andamento</button>
              </div>
              <div className="erp-detail-body">
                {tab === "dados" && (
                  <>
                    <div className="erp-fieldset">
                      <div className="erp-fieldset-head">
                        Pedido #{selected.code}
                        <span className={`erp-badge ${sm.cls}`} style={{ marginLeft: 4 }}>{sm.label}</span>
                        {selected.is_blocked && <span className="erp-badge warn">Bloqueado</span>}
                      </div>
                      <div className="erp-fieldset-body">
                        <div className="erp-field erp-c3"><label className="erp-label">Nº do pedido</label><input className="erp-input strong" value={selected.order_number ?? selected.code ?? ""} readOnly /></div>
                        <div className="erp-field erp-c3"><label className="erp-label">Estabelecimento</label><LookupField value={selected.enterprise_code} loader={loadEstablishments} entityLabel="estabelecimento" disabled clearable={false} onChange={() => undefined} /></div>
                        <div className="erp-field erp-c3"><label className="erp-label">Cliente</label><div className="erp-input"><EntityName code={selected.customer_code} loader={loadCustomers} prefix="Cliente" /></div></div>
                        <div className="erp-field erp-c3"><label className="erp-label">Cond. pagamento</label><LookupField value={selected.payment_term_code || undefined} loader={loadPaymentConditions} entityLabel="condição de pagamento" placeholder="Sem condição (à vista)" clearable={false} disabled={busy || selected.status === "F" || selected.status === "CANCELLED"} onChange={(code) => void alterarCondicao(code ?? undefined)} /></div>
                        <div className="erp-field erp-c3"><label className="erp-label">Emissão</label><input className="erp-input" value={selected.emission_date?.slice(0, 10) ?? "—"} readOnly /></div>
                        <div className="erp-field erp-c3"><label className="erp-label">Entrega</label><input className="erp-input" value={selected.delivery_date?.slice(0, 10) ?? "—"} readOnly /></div>
                        <div className="erp-field erp-c3"><label className="erp-label">Comissão %</label><input className="erp-input num" value={selected.commission_pct ?? 0} readOnly /></div>
                        <div className="erp-field erp-c3"><label className="erp-label">Finalidade da compra</label><input className="erp-input" value={FINALIDADES_COMPRA.find((f) => f.value === (selected.finalidade_compra ?? ""))?.label.replace("Deduzir pela inscrição estadual", "Do cadastro do cliente") ?? "—"} readOnly /></div>
                        <div className="erp-field erp-c3"><label className="erp-label">Moeda</label><input className="erp-input" value={selected.currency_code ?? "—"} readOnly /></div>
                        <div className="erp-field erp-c3"><label className="erp-label">Pedido de compra do cliente</label>
                          <div style={{ display: "flex", gap: 6 }}><input className="erp-input" value={selected.customer_po_number ?? "—"} readOnly />
                            {selected.status !== "F" && selected.status !== "CANCELLED" && <button className="erp-btn erp-btn-sm" onClick={() => void alterarPedidoDeCompra()} disabled={busy}>Alterar</button>}</div></div>
                      </div>
                    </div>
                    <div className="erp-fieldset">
                      <div className="erp-fieldset-head">Totais</div>
                      <div className="erp-fieldset-body">
                        <div className="erp-field erp-c3"><label className="erp-label">Total bruto</label><input className="erp-input num" value={money(selected.total_gross)} readOnly /></div>
                        <div className="erp-field erp-c3"><label className="erp-label">Total c/ IPI+ST</label><input className="erp-input num" value={money(selected.total_with_ipi_with_st)} readOnly /></div>
                        <div className="erp-field erp-c3"><label className="erp-label">Frete</label><input className="erp-input num" value={money(selected.freight_value)} readOnly /></div>
                        <div className="erp-field erp-c3"><label className="erp-label">Total líquido</label><input className="erp-input strong num" value={money(selected.total_net)} readOnly /></div>
                      </div>
                    </div>
                    {selected.status !== "CANCELLED" && <IbsCbsDaVenda salesOrderCode={selected.code} linhas={items} entrega={selected.delivery_date}
                      frete={selected.freight_value} desconto={selected.discount_value} />}
                  </>
                )}

                {tab === "itens" && (
                  <>
                    {isDraft && (
                      <div className="erp-fieldset">
                        <div className="erp-fieldset-head">Adicionar item</div>
                        <div className="erp-fieldset-body">
                          <div className="erp-field erp-c4"><label className="erp-label erp-req">Item</label><LookupField value={newItem.item_code} loader={loadItems} entityLabel="item" placeholder="Selecionar item" onChange={selecionarItem} /></div>
                          <div className="erp-field erp-c3"><label className="erp-label erp-req">Tabela válida para o item</label><LookupField key={`${newItem.item_code}-${itemTableOptions.map((option) => option.code).join("-")}`} value={newItem.price_table_code} loader={async () => itemTableOptions} entityLabel="tabela de venda" disabled={!newItem.item_code || itemTableOptions.length === 0} onChange={(code) => { const tableCode = Number(code ?? 0); setNewItem((current) => ({ ...current, price_table_code: tableCode || undefined, unit_price: itemTablePrices[tableCode] ?? 0 })); }} /></div>
                          <div className="erp-field erp-c3"><label className="erp-label">Almoxarifado</label><LookupField value={newItem.warehouse_code} loader={loadWarehouses} entityLabel="almoxarifado" placeholder="Selecionar almoxarifado" onChange={(code) => setI("warehouse_code", code ?? 0)} /></div>
                          <div className="erp-field erp-c1"><label className="erp-label erp-req">Qtd</label><input className="erp-input num" type="number" value={newItem.requested_qty || ""} onChange={(e) => setI("requested_qty", Number(e.target.value))} /></div>
                          <div className="erp-field erp-c1"><label className="erp-label">UM</label><SelectUnidade aria-label="Unidade de venda" vazio="A do item" value={newItem.sales_uom ?? ""} onChange={(u) => setI("sales_uom", u)} /></div>
                          <div className="erp-field erp-c2"><label className="erp-label erp-req">Preço da tabela</label><input className="erp-input num" type="number" value={newItem.unit_price || ""} readOnly title="Preço calculado pela tabela selecionada para esta linha" /></div>
                          <div className="erp-field erp-c1"><label className="erp-label">Desc.%</label><input className="erp-input num" type="number" value={newItem.discount_pct || ""} onChange={(e) => setI("discount_pct", Number(e.target.value))} /></div>
                          <div className="erp-field erp-c2"><label className="erp-label">Lote</label><input className="erp-input" value={newItem.lot ?? ""} placeholder="Se o item é rastreado" onChange={(e) => setI("lot", e.target.value || undefined)} /></div>
                          <div className="erp-field erp-c2"><label className="erp-label">Tipo de NF da linha</label><LookupField value={newItem.nf_type ? Number(newItem.nf_type) : undefined} loader={loadInvoiceTypes} entityLabel="tipo de nota" placeholder="Do pedido" clearable onChange={(c) => setI("nf_type", c ? String(c) : undefined)} /></div>
                          <div className="erp-field erp-c3"><label className="erp-label">Entrega combinada</label><input className="erp-input" value={newItem.customer_delivery ?? ""} placeholder="O que foi prometido ao cliente" onChange={(e) => setI("customer_delivery", e.target.value || undefined)} /></div>
                          <div className="erp-field erp-c2"><label className="erp-label">Peso líq. unitário</label><input className="erp-input num" type="number" step="0.001" value={newItem.unit_weight_net || ""} onChange={(e) => setI("unit_weight_net", Number(e.target.value))} /></div>
                          <div className="erp-field erp-c2"><label className="erp-label">Peso bruto unitário</label><input className="erp-input num" type="number" step="0.001" value={newItem.unit_weight_gross || ""} onChange={(e) => setI("unit_weight_gross", Number(e.target.value))} /></div>
                          <div className="erp-field erp-c12"><span className="erp-field-hint">Peso em branco usa o do cadastro do item; preencha só quando esta venda for diferente.</span></div>
                          <div className="erp-field erp-c12" style={{ flexDirection: "row" }}><button className="erp-btn erp-btn-primary" onClick={adicionarItem} disabled={busy}>{busy && <span className="erp-spin" />}Adicionar item ao pedido</button></div>
                        </div>
                      </div>
                    )}
                    <div className="erp-grid-wrap">
                      <table className="erp-grid">
                        <thead>
                          <tr>
                            <th className="num">Seq</th><th className="num">Item</th><th className="num">Almoxarifado</th>
                            <th className="num">Qtd</th><th>UM</th><th className="num">Preço unit.</th><th className="num">Desc. %</th>
                            <th className="num">Total líq.</th><th className="num" title="Calculado pela regra de ICMS/IPI quando não informado">IPI %</th><th className="num">ICMS %</th><th>Status</th><th style={{ width: 170 }}></th>
                          </tr>
                        </thead>
                        <tbody>
                          {items.length === 0 && (
                            <tr><td colSpan={12} className="erp-grid-empty">Nenhum item neste pedido{isDraft ? " — use a barra acima para adicionar" : ""}.</td></tr>
                          )}
                          {items.map((it) => (
                            <tr key={it.code}>
                              <td className="num">{it.sequence}</td>
                              <td><EntityName code={it.item_code} loader={loadItems} prefix="Item" /></td>
                              <td><EntityName code={it.warehouse_code} loader={loadWarehouses} prefix="Almoxarifado" /></td>
                              <td className="num">{it.requested_qty}</td>
                              <td>{it.sales_uom ?? "—"}</td>
                              <td className="num">{money(it.unit_price)}</td>
                              <td className="num">{it.discount_pct ?? 0}</td>
                              <td className="num">{money(it.total_net)}</td>
                              <td className="num">{it.ipi_pct ?? 0}</td>
                              <td className="num">{it.icms_pct ?? 0}</td>
                              <td title={(it.attended_qty ?? 0) > 0 || (it.cancelled_qty ?? 0) > 0 ? `Atendido ${it.attended_qty ?? 0} · cancelado ${it.cancelled_qty ?? 0}` : undefined}>{itemStatusLabel(it.status)}</td>
                              <td style={{ whiteSpace: "nowrap" }}>{podeCancelarLinha(it) && <>
                                <button className="erp-btn erp-btn-sm" onClick={() => void alterarQtd(it)} disabled={busy}>Alterar qtd</button>{" "}
                                <button className="erp-btn erp-btn-danger erp-btn-sm" onClick={() => void cancelarItem(it)} disabled={busy}>Cancelar</button>
                              </>}</td>
                            </tr>
                          ))}
                        </tbody>
                        {items.length > 0 && (
                          <tfoot>
                            <tr><td colSpan={7} className="num">Total líquido dos itens</td><td className="num">{money(itemsTotal)}</td><td colSpan={4}></td></tr>
                          </tfoot>
                        )}
                      </table>
                    </div>
                    {!isDraft && <p style={{ fontSize: 12, color: "var(--v-text-3)" }}>Itens só podem ser adicionados enquanto o pedido está em <strong>Rascunho</strong>. Depois de confirmado, a quantidade de um item ainda pode ser alterada e o saldo em aberto, cancelado.</p>}
                  </>
                )}

                {tab === "mrp" && selected.code && <AtendimentoMrpPanel orderCode={selected.code} />}
                {tab === "andamento" && selected.code && <AndamentoPedidoPanel pedido={selected} aoMudar={() => void refreshSelected(selected.code!)} />}
                {tab === "entrega" && selected.code && <ReprogramacaoEntregaPanel orderCode={selected.code} aoReprogramar={() => void refreshSelected(selected.code!)} />}

                {tab === "comissao" && (
                  <div className="erp-fieldset">
                    <div className="erp-fieldset-head">
                      Rateio de comissão
                      {rateio && <span className="erp-badge info">{somaRateioPct.toLocaleString("pt-BR")}% · R$ {money(rateio.total_valor)}</span>}
                    </div>
                    <div className="erp-fieldset-body">
                      <div className="erp-field erp-c12">
                        <small className="erp-hint">
                          Dois representantes podem receber comissão no mesmo pedido — o da região e o parceiro
                          que trouxe o cliente — e o percentual muda de pedido para pedido. O <strong>principal</strong>
                          é o que fica espelhado na capa (o campo &quot;Comissão %&quot; dos dados gerais).
                          A base de cada linha decide o valor: o total líquido carrega frete e acréscimos, o total
                          dos produtos não.
                        </small>
                      </div>
                      {rateio && (
                        <>
                          <div className="erp-field erp-c3"><label className="erp-label">Base: total dos produtos</label><input className="erp-input num" value={money(rateio.total_produtos)} readOnly /></div>
                          <div className="erp-field erp-c3"><label className="erp-label">Base: total líquido</label><input className="erp-input num" value={money(rateio.total_liquido)} readOnly /></div>
                          <div className="erp-field erp-c3"><label className="erp-label">Comissão total</label><input className="erp-input strong num" value={money(rateio.total_valor)} readOnly /></div>
                          <div className="erp-field erp-c3"><label className="erp-label">Soma dos percentuais</label><input className="erp-input num" value={`${somaRateioPct.toLocaleString("pt-BR")}%`} readOnly /></div>
                        </>
                      )}
                      <div className="erp-field erp-c12">
                        <div className="erp-grid-wrap">
                          <table className="erp-grid">
                            <thead>
                              <tr>
                                <th style={{ width: 240 }}>Representante</th>
                                <th style={{ width: 170 }}>Papel</th>
                                <th className="num" style={{ width: 110 }}>Comissão %</th>
                                <th style={{ width: 210 }}>Base de cálculo</th>
                                <th className="num" style={{ width: 130 }}>Valor</th>
                                <th>Observação</th>
                                <th style={{ width: 90 }} />
                              </tr>
                            </thead>
                            <tbody>
                              {rateioLinhas.length === 0 && (
                                <tr><td colSpan={7} className="erp-grid-empty">Nenhum representante no rateio deste pedido.</td></tr>
                              )}
                              {rateioLinhas.map((l, idx) => (
                                <tr key={l.id ?? `novo-${idx}`}>
                                  <td>
                                    <LookupField
                                      value={l.representative_code || undefined}
                                      onChange={(v) => alterarRepresentante(idx, "representative_code", Number(v) || 0)}
                                      loader={loadRepresentatives}
                                      entityLabel="representante"
                                    />
                                  </td>
                                  <td>
                                    <select className="erp-cell-input" value={l.role}
                                      onChange={(e) => alterarRepresentante(idx, "role", e.target.value)}>
                                      {COMMISSION_ROLES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
                                    </select>
                                  </td>
                                  <td>
                                    <input className="erp-cell-input num" type="number" step="0.01" min="0" max="100"
                                      value={l.commission_pct} onChange={(e) => alterarRepresentante(idx, "commission_pct", Number(e.target.value))} />
                                  </td>
                                  <td>
                                    <select className="erp-cell-input" value={l.commission_base}
                                      onChange={(e) => alterarRepresentante(idx, "commission_base", e.target.value)}>
                                      {COMMISSION_BASES.map((b) => <option key={b.value} value={b.value}>{b.label}</option>)}
                                    </select>
                                  </td>
                                  <td className="num">{money(l.commission_value)}</td>
                                  <td>
                                    <input className="erp-cell-input" value={l.notes ?? ""} placeholder="por que este representante entra"
                                      onChange={(e) => alterarRepresentante(idx, "notes", e.target.value)} />
                                  </td>
                                  <td><button className="erp-btn erp-btn-danger erp-btn-sm" onClick={() => removerRepresentante(idx)} disabled={busy}>Remover</button></td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                      <div className="erp-field erp-c3">
                        <button className="erp-btn" onClick={addRepresentante} disabled={busy || rateioLinhas.length >= MAX_COMMISSION_REPRESENTATIVES}>+ Representante</button>
                      </div>
                      <div className="erp-field erp-c3">
                        <button className="erp-btn erp-btn-primary" onClick={salvarRateio}
                          disabled={busy || rateioLinhas.some((l) => !l.representative_code) || somaRateioPct > 100}>Gravar rateio</button>
                      </div>
                      <div className="erp-field erp-c6">
                        <small className="erp-hint">
                          {rateioLinhas.length >= MAX_COMMISSION_REPRESENTATIVES
                            ? `Limite de ${MAX_COMMISSION_REPRESENTATIVES} representantes por pedido.`
                            : somaRateioPct > 100
                              ? "A soma das comissões passa de 100% — acerte os percentuais antes de gravar."
                              : "Gravar substitui o rateio inteiro do pedido e espelha o principal na capa."}
                        </small>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="erp-detail-empty">
              <svg width="46" height="46" viewBox="0 0 24 24" fill="none"><rect x="3" y="4" width="18" height="16" rx="2" stroke="currentColor" strokeWidth="1.4"/><path d="M3 9h18M8 4v16" stroke="currentColor" strokeWidth="1.4"/></svg>
              <div className="erp-detail-empty-title">Nenhum pedido selecionado</div>
              <div className="erp-detail-empty-sub">Selecione um pedido na lista à esquerda para ver seus dados e itens, ou clique em <strong>Novo pedido</strong> para começar.</div>
            </div>
          )}
        </section>
      </div>

      {/* ── STATUS BAR ────────────────────────────────────────────────── */}
      </div>
      <footer className="erp-statusbar">
        <div className="erp-status-item">Pedidos na lista: <strong>{visibleOrders.length}</strong></div>
        {selected && <div className="erp-status-item">Selecionado: <strong>#{selected.code}</strong></div>}
        {selected && <div className="erp-status-item">Situação: <strong>{sm.label}</strong></div>}
        {selected && <div className="erp-status-item">Itens: <strong>{items.length}</strong></div>}
        <div className="erp-status-spacer" />
        <span className="erp-status-brand">GRUPO VENTURE LTDA — VentureERP</span>
      </footer>
      {cancelDialog && selected?.code && <div className="erp-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="cancel-order-title" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) setCancelDialog(false); }}><div className="erp-modal" style={{ width: "min(560px, 94vw)" }}><div className="erp-modal-head"><div><strong id="cancel-order-title">Cancelar pedido {selected.code}?</strong><div className="erp-field-hint">O pedido ficará cancelado e não seguirá para faturamento. Os itens em aberto saem da carteira e as reservas de estoque são liberadas.</div></div><button className="erp-btn erp-btn-sm" onClick={() => setCancelDialog(false)} disabled={busy}>Fechar</button></div><div className="erp-modal-body"><div className="erp-fieldset"><div className="erp-fieldset-body"><div className="erp-field erp-c12"><label className="erp-label erp-req">Motivo do cancelamento</label><textarea className="erp-input" style={{ height: 76, paddingTop: 8 }} value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} autoFocus /></div><div className="erp-field erp-c12"><label className="erp-label">Complemento</label><textarea className="erp-input" style={{ height: 64, paddingTop: 8 }} value={cancelComplement} onChange={(e) => setCancelComplement(e.target.value)} /></div></div></div><div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 14 }}><button className="erp-btn" onClick={() => setCancelDialog(false)} disabled={busy}>Manter pedido</button><button className="erp-btn erp-btn-danger" onClick={() => cancelar(selected.code)} disabled={busy || !cancelReason.trim()}>{busy && <span className="erp-spin" />}Confirmar cancelamento</button></div></div></div></div>}
    </div>
  );
}

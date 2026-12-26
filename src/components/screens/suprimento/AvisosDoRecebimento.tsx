import { useCallback, useEffect, useMemo, useState } from "react";
import { EntityName } from "@/components/ui/EntityName";
import { SelectUnidade } from "@/components/ui/SelectUnidade";
import { LookupField } from "@/components/ui/LookupField";
import {
  type ReceivingNotice, type NoticeItem, type ReceivingDivergence, type NoticeStatus, type DivergenceType, type DivergenceResolution,
  PROXIMAS_DO_AVISO, ROTULO_AVISO, ROTULO_DIVERGENCIA, DIVERGENCE_TYPES,
  listReceivingNotices, getReceivingNotice, createReceivingNotice, updateNoticeStatus,
  listReceivingDivergences, createReceivingDivergence, resolveDivergence, aDecidir,
} from "@/services/procurementService";
import { errMessage } from "@/services/fiscalShared";
import { ROTULO_RECUPERACAO, type SituacaoRecuperacao } from "@/services/posVendaService";
import { enumLabel } from "@/utils/enumLabels";
import { loadShippingCarriers, loadItems, loadSuppliers, loadPedidosAReceber } from "@/services/lookups";
import { getOrderDetail } from "@/services/purchaseOrderService";
import { useAcessoStore } from "@/store/acessoStore";
import { useAuthStore } from "@/store/authStore";

type Feedback = { type: "success" | "error" | "info" | "warn"; message: string } | null;
type Filtro = "ABERTOS" | "ATRASADOS" | "COM_DIVERGENCIA" | "TODOS" | NoticeStatus;

const ABERTOS: NoticeStatus[] = ["SCHEDULED", "ARRIVED", "IN_CONFERENCE", "BLOCKED"];
const COR_AVISO: Record<NoticeStatus, string> = {
  SCHEDULED: "erp-badge-blue", ARRIVED: "erp-badge-amber", IN_CONFERENCE: "erp-badge-amber",
  RELEASED: "erp-badge-green", BLOCKED: "erp-badge-red", CANCELLED: "erp-badge-gray",
};
const PASSOS: NoticeStatus[] = ["SCHEDULED", "ARRIVED", "IN_CONFERENCE", "RELEASED"];
// O que se decide numa divergência pendente, na ordem em que o comprador pensa.
const DECISOES: { r: DivergenceResolution; rotulo: string; dica: string }[] = [
  { r: "FULL_RETURN", rotulo: "Devolver tudo", dica: "O material volta ao fornecedor (NF-e de devolução)" },
  { r: "PARTIAL_RETURN", rotulo: "Devolver parte", dica: "Parte volta ao fornecedor, o resto fica" },
  { r: "SUPPLIER_DEBIT", rotulo: "Debitar", dica: "Fica com o material e cobra a diferença do fornecedor (reclamação na VATC0320)" },
  { r: "ACCEPTED", rotulo: "Aceitar", dica: "Aceita como veio; conta no IQF se marcado" },
  { r: "WAIVED", rotulo: "Dispensar", dica: "Não foi culpa do fornecedor: não conta no IQF" },
];
const CAPA_INI = { supplier_code: "", purchase_order_code: "", shipping_carrier_id: "", dock: "", scheduled_at: "", invoice_number: "", notes: "" };
const ITEM_INI = { item_code: "", mask: "", expected_qty: "", unit: "" };
const DIV_INI = { item_code: "", divergence_type: "SHORTAGE" as DivergenceType, expected_qty: "", actual_qty: "", affects_supplier_score: true };

const quando = (s?: string) => (s ? new Date(s).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—");
const qtd = (n?: number) => (n ?? 0).toLocaleString("pt-BR", { maximumFractionDigits: 3 });
const rotulo = (s?: string) => ROTULO_AVISO[s as NoticeStatus] ?? enumLabel(s ?? "");
/** Agendado com a hora já passada e o caminhão ainda não chegou. */
const atrasado = (n: ReceivingNotice, agora: number) => n.status === "SCHEDULED" && !!n.scheduled_at && new Date(n.scheduled_at).getTime() < agora;
const hojeAinda = (n: ReceivingNotice, agora: number) => {
  if (n.status !== "SCHEDULED" || !n.scheduled_at) return false;
  const d = new Date(n.scheduled_at), h = new Date(agora);
  return d.toDateString() === h.toDateString() && d.getTime() >= agora;
};

/**
 * Aba "Avisos e divergências" da VAVR0200: a agenda de chegada (quem vem, quando,
 * por qual pedido) à esquerda e, à direita, o aviso aberto — andamento, itens
 * esperados × recebidos e as divergências para decidir.
 */
export function AvisosDoRecebimento(p: { recarga: number; aoContar: (n: number) => void; irParaConferencia: () => void }): JSX.Element {
  const { aoContar } = p;
  // Quem recebe registra a divergência; decidir é do comprador (aprovar em
  // Suprimentos) — sem isso a tela não oferece os botões que o servidor recusa.
  const isAdmin = useAuthStore((s) => s.user?.role?.toUpperCase() === "ADMIN");
  const acesso = useAcessoStore((s) => s.acesso);
  const decide = !acesso?.restrito || isAdmin || acesso.permissoes.some((x) => x.modulo === "suprimentos" && x.acao === "APROVAR");
  const [notices, setNotices] = useState<ReceivingNotice[]>([]);
  const [pendentes, setPendentes] = useState<Map<number, number>>(new Map());
  const [filtro, setFiltro] = useState<Filtro>("ABERTOS");
  const [busca, setBusca] = useState("");
  const [modo, setModo] = useState<"ver" | "novo">("ver");
  const [detalhe, setDetalhe] = useState<ReceivingNotice | null>(null);
  const [divs, setDivs] = useState<ReceivingDivergence[]>([]);
  const [novoStatus, setNovoStatus] = useState<NoticeStatus>("ARRIVED");
  const [capa, setCapa] = useState({ ...CAPA_INI });
  const [itemForm, setItemForm] = useState({ ...ITEM_INI });
  const [items, setItems] = useState<NoticeItem[]>([]);
  const [divForm, setDivForm] = useState({ ...DIV_INI });
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [busy, setBusy] = useState(false);
  const agora = Date.now();

  const run = useCallback(async (fn: () => Promise<void>) => {
    setBusy(true); setFeedback(null);
    try { await fn(); } catch (e) { setFeedback({ type: "error", message: errMessage(e) }); } finally { setBusy(false); }
  }, []);
  const setC = useCallback(<K extends keyof typeof capa>(k: K, v: string) => setCapa((c) => ({ ...c, [k]: v })), []);

  const recarregar = useCallback(async () => {
    const [ns, ds] = await Promise.all([listReceivingNotices(), listReceivingDivergences({ resolution: "PENDING" })]);
    setNotices(ns); aoContar(ns.length);
    const m = new Map<number, number>();
    for (const d of ds) if (d.notice_id && aDecidir(d)) m.set(d.notice_id, (m.get(d.notice_id) ?? 0) + 1);
    setPendentes(m);
  }, [aoContar]);
  useEffect(() => { void run(recarregar); }, [p.recarga, run, recarregar]);

  const contagem = useMemo(() => {
    const c: Record<string, number> = { ABERTOS: 0, ATRASADOS: 0, COM_DIVERGENCIA: 0, TODOS: notices.length, HOJE: 0 };
    for (const n of notices) {
      if (n.status && ABERTOS.includes(n.status)) c.ABERTOS++;
      if (atrasado(n, agora)) c.ATRASADOS++;
      if (hojeAinda(n, agora)) c.HOJE++;
      if (n.id && pendentes.get(n.id)) c.COM_DIVERGENCIA++;
      if (n.status) c[n.status] = (c[n.status] ?? 0) + 1;
    }
    return c;
  }, [notices, pendentes, agora]);

  const visiveis = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return notices.filter((n) => {
      if (filtro === "ABERTOS" && !(n.status && ABERTOS.includes(n.status))) return false;
      if (filtro === "ATRASADOS" && !atrasado(n, agora)) return false;
      if (filtro === "COM_DIVERGENCIA" && !(n.id && pendentes.get(n.id))) return false;
      if (filtro !== "ABERTOS" && filtro !== "ATRASADOS" && filtro !== "COM_DIVERGENCIA" && filtro !== "TODOS" && n.status !== filtro) return false;
      if (!q) return true;
      return [n.notice_number, n.id, n.purchase_order_code, n.invoice_number, n.dock, n.supplier_code].some((v) => v != null && String(v).toLowerCase().includes(q));
    }).sort((a, b) => {
      // Primeiro o que precisa de gente: atrasado, chegou, em conferência; depois por horário.
      const peso = (n: ReceivingNotice) => (atrasado(n, agora) ? 0 : n.status === "ARRIVED" ? 1 : n.status === "IN_CONFERENCE" ? 2 : n.status === "BLOCKED" ? 3 : n.status === "SCHEDULED" ? 4 : 5);
      return peso(a) - peso(b) || (a.scheduled_at ?? "9").localeCompare(b.scheduled_at ?? "9");
    });
  }, [notices, filtro, busca, pendentes, agora]);

  const abrir = (id?: number) => { if (!id) return; setModo("ver"); void run(async () => {
    const [n, d] = await Promise.all([getReceivingNotice(id), listReceivingDivergences({ notice_id: id })]);
    setDetalhe(n); setDivs(d);
  }); };
  const proximas = detalhe ? (PROXIMAS_DO_AVISO[detalhe.status as NoticeStatus] ?? []) : [];

  const chegou = (id?: number) => { if (!id) return; void run(async () => {
    const n = await updateNoticeStatus(id, "ARRIVED", false);
    if (detalhe?.id === id) setDetalhe(n);
    await recarregar();
    setFeedback({ type: "success", message: `Aviso ${n.notice_number ?? n.id}: chegada registrada. O pedido sobe para o topo da fila do recebimento (aba Conferir chegada).` });
  }); };
  const avancar = () => { if (!detalhe?.id) return; void run(async () => {
    const para = proximas.includes(novoStatus) ? novoStatus : proximas[0];
    if (!para) return;
    const n = await updateNoticeStatus(detalhe.id!, para, para === "BLOCKED");
    setDetalhe(n); await recarregar();
    setFeedback({ type: "success", message: `Aviso ${n.notice_number ?? n.id} → ${rotulo(n.status)}.` });
  }); };

  // Novo aviso: o pedido traz o fornecedor e o saldo de cada linha.
  const loaderPedidos = useMemo(() => loadPedidosAReceber(), []);
  const escolherPedido = (code?: number) => {
    setC("purchase_order_code", code ? String(code) : "");
    if (!code) { setC("supplier_code", ""); setItems([]); return; }
    void run(async () => {
      const ped = await getOrderDetail(code);
      if (ped.supplier_code) setC("supplier_code", String(ped.supplier_code));
      setItems((ped.items ?? []).filter((i) => i.code && i.status !== "CANCELLED").map((i) => ({
        purchase_order_item_code: i.code, item_code: i.item_code, mask: i.mask ?? "",
        expected_qty: Math.max(0, (i.requested_qty ?? 0) - (i.received_qty ?? 0) - (i.cancelled_qty ?? 0)), unit: i.purchase_uom || undefined,
      })).filter((i) => i.expected_qty > 0));
    });
  };
  const addItem = () => {
    const item_code = itemForm.item_code.trim(), expected_qty = Number(itemForm.expected_qty);
    if (!item_code || !expected_qty) { setFeedback({ type: "error", message: "Item e quantidade esperada são obrigatórios." }); return; }
    setItems((a) => [...a, { item_code, mask: itemForm.mask.trim(), expected_qty, unit: itemForm.unit.trim() || undefined }]);
    setItemForm({ ...ITEM_INI }); setFeedback(null);
  };
  const criar = () => run(async () => {
    if (!capa.supplier_code && !capa.purchase_order_code) { setFeedback({ type: "error", message: "Escolha o pedido de compra (ou, sem pedido, o fornecedor)." }); return; }
    if (items.length === 0) { setFeedback({ type: "error", message: "Inclua ao menos um item esperado." }); return; }
    const n = await createReceivingNotice({
      supplier_code: Number(capa.supplier_code) || undefined,
      purchase_order_code: Number(capa.purchase_order_code) || undefined,
      shipping_carrier_id: Number(capa.shipping_carrier_id) || undefined,
      dock: capa.dock.trim() || undefined,
      scheduled_at: capa.scheduled_at ? new Date(capa.scheduled_at).toISOString() : undefined,
      invoice_number: capa.invoice_number.trim() || undefined,
      notes: capa.notes.trim() || undefined,
      items,
    });
    setCapa({ ...CAPA_INI }); setItems([]);
    await recarregar();
    setModo("ver"); setDetalhe(n); setDivs([]);
    const criado = `Aviso ${n.notice_number ?? n.id} criado (${rotulo(n.status)})`;
    setFeedback(n.avisos?.length ? { type: "warn", message: `${criado}. Atenção: ${n.avisos.join("; ")}.` } : { type: "success", message: `${criado}.` });
  });

  const addDiv = () => { if (!detalhe?.id) return; const item_code = divForm.item_code.trim(); const eq = Number(divForm.expected_qty), aq = Number(divForm.actual_qty);
    void run(async () => {
      await createReceivingDivergence({ notice_id: detalhe.id, supplier_code: detalhe.supplier_code, purchase_order_code: detalhe.purchase_order_code, item_code: item_code || undefined, divergence_type: divForm.divergence_type, expected_qty: eq, actual_qty: aq, affects_supplier_score: divForm.divergence_type !== "OTHER" && divForm.affects_supplier_score });
      setDivForm({ ...DIV_INI }); setDivs(await listReceivingDivergences({ notice_id: detalhe.id })); await recarregar();
      setFeedback({ type: "success", message: "Divergência registrada: o comprador é avisado e ela conta no IQF do fornecedor se marcado." });
    }); };
  const resolver = (d: ReceivingDivergence, r: DivergenceResolution) => { if (!d.id) return; void run(async () => {
    await resolveDivergence(d.id!, r);
    if (detalhe?.id) setDivs(await listReceivingDivergences({ notice_id: detalhe.id }));
    await recarregar();
    setFeedback({ type: "success", message: `${ROTULO_DIVERGENCIA[d.divergence_type] ?? enumLabel(d.divergence_type)}: ${enumLabel(r)}.${r === "SUPPLIER_DEBIT" ? " Abra a reclamação ao fornecedor na VATC0320 (Divergências a reclamar)." : r === "FULL_RETURN" || r === "PARTIAL_RETURN" ? " Emita a NF-e de devolução na VFIS0210." : ""}` });
  }); };

  const chips: { f: Filtro; rotulo: string; n: number; tom?: string }[] = [
    { f: "ABERTOS", rotulo: "Em aberto", n: contagem.ABERTOS },
    { f: "ATRASADOS", rotulo: "Atrasados", n: contagem.ATRASADOS, tom: "erp-badge-red" },
    { f: "ARRIVED", rotulo: "Chegou", n: contagem.ARRIVED ?? 0, tom: "erp-badge-amber" },
    { f: "COM_DIVERGENCIA", rotulo: "Com divergência", n: contagem.COM_DIVERGENCIA, tom: "erp-badge-red" },
    { f: "SCHEDULED", rotulo: "Agendado", n: contagem.SCHEDULED ?? 0 },
    { f: "BLOCKED", rotulo: "Bloqueado", n: contagem.BLOCKED ?? 0 },
    { f: "RELEASED", rotulo: "Conferido", n: contagem.RELEASED ?? 0 },
    { f: "TODOS", rotulo: "Todos", n: contagem.TODOS },
  ];
  const pendDoAberto = divs.filter(aDecidir).length;
  const passoAtual = detalhe ? PASSOS.indexOf(detalhe.status as NoticeStatus) : -1;

  return (
    <div className="erp-main" style={{ gridTemplateColumns: "minmax(0, 440px) minmax(0, 1fr)", minHeight: 520 }}>
      <aside className="erp-list-panel">
        <div className="erp-panel-head"><span className="erp-panel-title">Agenda de chegada</span><span className="erp-count">{visiveis.length}</span><span className="erp-panel-head-spacer" />
          <button className="erp-btn erp-btn-primary erp-btn-sm" onClick={() => { setModo("novo"); setDetalhe(null); setFeedback(null); }} disabled={busy}>+ Novo aviso</button></div>
        <div style={{ display: "flex", gap: 6, padding: "8px 12px 0", fontSize: 12 }} aria-label="Resumo do dia">
          <span className="erp-badge erp-badge-blue" title="Agendados para hoje que ainda não chegaram">{contagem.HOJE} chegam hoje</span>
          <span className={`erp-badge ${contagem.ATRASADOS ? "erp-badge-red" : ""}`} title="Agendados com a hora já passada e sem chegada registrada">{contagem.ATRASADOS} atrasado(s)</span>
          <span className={`erp-badge ${contagem.ARRIVED ? "erp-badge-amber" : ""}`} title="Chegaram e esperam a conferência">{contagem.ARRIVED ?? 0} esperando conferência</span>
        </div>
        <div style={{ padding: "8px 12px", borderBottom: "1px solid var(--v-border)", display: "grid", gap: 8 }}>
          <input className="erp-search" style={{ width: "100%" }} placeholder="Nº do aviso, pedido, NF, local ou fornecedor" value={busca} onChange={(e) => setBusca(e.target.value)} />
          <div className="erp-chips" role="group" aria-label="Situação">
            {chips.map((c) => (
              <button key={c.f} type="button" className={`erp-chip${filtro === c.f ? " active" : ""}`} aria-pressed={filtro === c.f} onClick={() => setFiltro(c.f)}>
                {c.rotulo} <span className={`erp-badge ${c.n && c.tom ? c.tom : ""}`} style={{ marginLeft: 4 }}>{c.n}</span></button>))}
          </div>
        </div>
        <div className="erp-list" id="avisos-lista">
          {visiveis.length === 0 && <div className="erp-list-empty">{notices.length ? "Nenhum aviso com esse filtro." : "Nenhum aviso de recebimento. O aviso nasce sozinho quando a NF-e do fornecedor é importada, ou crie um em “+ Novo aviso”."}</div>}
          {visiveis.map((n) => {
            const pend = (n.id && pendentes.get(n.id)) || 0;
            return (
              <div key={n.id} className={`erp-list-row${detalhe?.id === n.id && modo === "ver" ? " sel" : ""}`} onClick={() => abrir(n.id)}>
                <span className="erp-list-code">Aviso {n.notice_number ?? n.id}</span>
                <span style={{ fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{n.supplier_code ? <EntityName code={n.supplier_code} loader={loadSuppliers} showCode={false} /> : "Sem fornecedor"}</span>
                <span style={{ fontSize: 12, opacity: 0.8, whiteSpace: "nowrap" }}>{n.arrived_at ? `chegou ${quando(n.arrived_at)}` : quando(n.scheduled_at)}</span>
                <div className="erp-list-meta">
                  <span className={`erp-badge ${COR_AVISO[n.status as NoticeStatus] ?? ""}`}>{rotulo(n.status)}</span>
                  {atrasado(n, agora) && <span className="erp-badge erp-badge-red">atrasado</span>}
                  {n.origem === "NFE" && <span className="erp-badge erp-badge-blue" title={`Aberto pela NF-e ${n.invoice_number ?? ""} do fornecedor`}>NF-e</span>}
                  {pend > 0 && <span className="erp-badge erp-badge-red" title="Divergências esperando decisão">{pend} divergência(s)</span>}
                  <span style={{ fontSize: 11.5, opacity: 0.75 }}>{[n.purchase_order_code && `Pedido ${n.purchase_order_code}`, n.invoice_number && `NF ${n.invoice_number}`, n.dock].filter(Boolean).join(" · ")}</span>
                  <span style={{ flex: 1 }} />
                  {n.status === "SCHEDULED" && !n.blocked && <button className="erp-btn erp-btn-sm erp-btn-primary" title="O caminhão chegou: o pedido sobe para o topo da fila do recebimento" onClick={(e) => { e.stopPropagation(); chegou(n.id); }} disabled={busy}>Registrar chegada</button>}
                </div>
              </div>);
          })}
        </div>
      </aside>

      <section className="erp-detail-panel"><div className="erp-detail-body" id="avisos-detalhe">
        {feedback && <div className={`erp-feedback ${feedback.type}`} style={{ marginBottom: 8 }}>{feedback.message}</div>}

        {modo === "ver" && !detalhe && <div className="erp-list-empty">
          Escolha um aviso na agenda.<br />O aviso agenda a chegada antes do caminhão: quem vem, por qual pedido, quando e onde descarrega. A NF-e do fornecedor importada abre o aviso sozinha.
          Quando o caminhão chega, “Registrar chegada” põe o pedido no topo da fila; a conferência (aba Conferir chegada) confere o material, dá a entrada e libera o aviso.
        </div>}

        {modo === "ver" && detalhe && <>
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <div style={{ fontSize: 16, fontWeight: 700 }}>Aviso {detalhe.notice_number ?? detalhe.id}{detalhe.supplier_code ? <> · <EntityName code={detalhe.supplier_code} loader={loadSuppliers} showCode={false} /></> : null}</div>
            <span className={`erp-badge ${COR_AVISO[detalhe.status as NoticeStatus] ?? ""}`}>{rotulo(detalhe.status)}</span>
            {detalhe.origem === "NFE" && <span className="erp-badge erp-badge-blue">aberto pela NF-e {detalhe.invoice_number ?? ""}</span>}
            {atrasado(detalhe, agora) && <span className="erp-badge erp-badge-red">atrasado</span>}
            <span style={{ flex: 1 }} />
            {detalhe.status === "SCHEDULED" && !detalhe.blocked && <button className="erp-btn erp-btn-primary" onClick={() => chegou(detalhe.id)} disabled={busy}>Registrar chegada</button>}
            {(detalhe.status === "ARRIVED" || detalhe.status === "IN_CONFERENCE") && <button className="erp-btn erp-btn-primary" onClick={p.irParaConferencia} title="A conferência confere o material contra o pedido, dá a entrada e libera o aviso">Conferir agora</button>}
          </div>

          <div style={{ display: "flex", alignItems: "center", margin: "12px 0" }} aria-label="Andamento">
            {PASSOS.map((s, k) => {
              const feito = passoAtual >= k, atual = passoAtual === k;
              return (
                <div key={s} style={{ display: "flex", alignItems: "center", flex: k < PASSOS.length - 1 ? 1 : "0 0 auto" }}>
                  <div style={{ display: "flex", flexDirection: "column", alignItems: "center", minWidth: 96 }}>
                    <span style={{ width: 22, height: 22, borderRadius: 11, display: "grid", placeItems: "center", fontSize: 12, fontWeight: 700,
                      background: feito ? "var(--v-green)" : "var(--v-border)", color: feito ? "#fff" : "inherit", outline: atual ? "3px solid var(--v-green-soft)" : undefined }}>{k + 1}</span>
                    <span style={{ fontSize: 12, marginTop: 4, fontWeight: atual ? 700 : 400 }}>{ROTULO_AVISO[s]}</span>
                  </div>
                  {k < PASSOS.length - 1 && <div style={{ flex: 1, height: 2, background: passoAtual > k ? "var(--v-green)" : "var(--v-border)", margin: "0 4px 16px" }} />}
                </div>);
            })}
          </div>
          {(detalhe.status === "BLOCKED" || detalhe.status === "CANCELLED") && <div className={`erp-feedback ${detalhe.status === "BLOCKED" ? "error" : "info"}`} style={{ marginBottom: 8 }}>
            {detalhe.status === "BLOCKED" ? "Aviso bloqueado: o recebimento não confere este material até ele voltar para Agendado ou Chegou." : "Aviso cancelado: situação final."}</div>}

          <div className="erp-fieldset"><div className="erp-fieldset-head">Dados da chegada</div><div className="erp-fieldset-body">
            <div className="erp-field erp-c3"><span className="erp-label">Pedido de compra</span><span>{detalhe.purchase_order_code ?? "—"}</span></div>
            <div className="erp-field erp-c3"><span className="erp-label">Nota fiscal</span><span>{detalhe.invoice_number || "—"}</span></div>
            <div className="erp-field erp-c3"><span className="erp-label">Transportadora</span><span>{detalhe.shipping_carrier_id ? <EntityName code={detalhe.shipping_carrier_id} loader={loadShippingCarriers} showCode={false} /> : "A do pedido"}</span></div>
            <div className="erp-field erp-c3"><span className="erp-label">Local de descarga</span><span>{detalhe.dock || "—"}</span></div>
            <div className="erp-field erp-c3"><span className="erp-label">Agendado para</span><span>{quando(detalhe.scheduled_at)}</span></div>
            <div className="erp-field erp-c3"><span className="erp-label">Chegou em</span><span>{quando(detalhe.arrived_at)}</span></div>
            <div className="erp-field erp-c6"><span className="erp-label">Observações</span><span>{detalhe.notes || "—"}</span></div>
            <div className="erp-field erp-c12" style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              {proximas.length > 0 ? <>
                <span className="erp-label" style={{ margin: 0 }}>Passar para</span>
                <select className="erp-input" style={{ height: 28, width: 170 }} aria-label="Passar para" value={proximas.includes(novoStatus) ? novoStatus : proximas[0]} onChange={(e) => setNovoStatus(e.target.value as NoticeStatus)}>
                  {proximas.map((s) => <option key={s} value={s}>{ROTULO_AVISO[s]}</option>)}</select>
                <button className="erp-btn erp-btn-sm" onClick={avancar} disabled={busy}>Aplicar</button>
                <span className="erp-field-hint">Conferido só pela conferência do recebimento.</span>
              </> : <span className="erp-field-hint">{detalhe.status === "RELEASED" ? "Conferido: situação final." : "Cancelado: situação final."}</span>}
            </div>
          </div></div>

          <div className="erp-fieldset"><div className="erp-fieldset-head">Itens esperados × recebidos</div><div className="erp-fieldset-body"><div className="erp-field erp-c12">
            <table className="erp-grid">
              <thead><tr><th>Item</th><th>Máscara</th><th className="num">Esperada</th><th className="num">Recebida</th><th className="num">Diferença</th><th>UM</th></tr></thead>
              <tbody>
                {(detalhe.items ?? []).length === 0 && <tr><td colSpan={6} className="erp-grid-empty">Aviso sem itens: a conferência usa o saldo do pedido.</td></tr>}
                {(detalhe.items ?? []).map((it, i) => {
                  const rec = it.received_qty ?? 0, dif = rec - it.expected_qty, conferido = detalhe.status === "RELEASED";
                  return (<tr key={i}>
                    <td><EntityName code={it.item_code} loader={loadItems} prefix="Item" /></td><td>{it.mask || "—"}</td>
                    <td className="num">{qtd(it.expected_qty)}</td><td className="num">{rec ? qtd(rec) : "—"}</td>
                    <td className="num">{!conferido && !rec ? <span style={{ opacity: 0.6 }}>a conferir</span>
                      : dif === 0 ? <span className="erp-badge erp-badge-green">ok</span>
                      : <span className={`erp-badge ${dif < 0 ? "erp-badge-red" : "erp-badge-amber"}`}>{dif > 0 ? "+" : ""}{qtd(dif)}</span>}</td>
                    <td>{it.unit || "—"}</td></tr>);
                })}
              </tbody>
            </table>
          </div></div></div>

          <div className="erp-fieldset"><div className="erp-fieldset-head">Divergências {divs.length ? `(${pendDoAberto} a decidir de ${divs.length})` : ""} — <span style={{ fontWeight: 400, opacity: 0.65 }}>a conferência registra falta, sobra e avaria sozinha; a inspeção, a reprovação</span></div><div className="erp-fieldset-body">
            <div className="erp-field erp-c12">
              {divs.length === 0 ? <div className="erp-list-empty" style={{ padding: 12 }}>Nenhuma divergência neste aviso.</div> : (
                <table className="erp-grid">
                  <thead><tr><th>Tipo</th><th>Item</th><th className="num">Esperada</th><th className="num">Real</th><th>IQF</th><th>Decisão</th></tr></thead>
                  <tbody>{divs.map((d) => (
                    <tr key={d.id} title={d.notes || undefined}>
                      <td><span className={`erp-badge ${aDecidir(d) ? "erp-badge-red" : ""}`}>{ROTULO_DIVERGENCIA[d.divergence_type] ?? enumLabel(d.divergence_type)}</span></td>
                      <td>{d.item_code ? <EntityName code={String(d.item_code)} loader={loadItems} prefix="Item" /> : "—"}</td>
                      <td className="num">{qtd(d.expected_qty)}{d.expected_price ? <span className="vpl-sub"> R$ {d.expected_price.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}</span> : null}</td>
                      <td className="num">{qtd(d.actual_qty)}{d.actual_price ? <span className="vpl-sub"> R$ {d.actual_price.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}</span> : null}</td>
                      <td>{d.affects_supplier_score ? <span className="erp-badge erp-badge-amber" title="Conta no IQF do fornecedor (VAVF0300)">conta</span> : <span style={{ opacity: 0.6 }}>não conta</span>}</td>
                      <td>{d.resolution === "PENDING" && d.complaint_number && d.complaint_status !== "RECUSADA" ? (
                        <span className="erp-badge erp-badge-amber" title="O comprador levou a divergência ao fornecedor (VATC0320)">Em reclamação nº {d.complaint_number} · {ROTULO_RECUPERACAO[d.complaint_status as SituacaoRecuperacao] ?? d.complaint_status}</span>
                      ) : d.resolution === "PENDING" && d.complaint_number ? (
                        <span className="erp-badge erp-badge-red" title="Contestar, dar razão ao fornecedor, assumir a perda ou cobrar a transportadora: a decisão é na reclamação">Reclamação nº {d.complaint_number} recusada pelo fornecedor: trate a recusa na VATC0320</span>
                      ) : d.resolution === "PENDING" && !decide ? (
                        <span className="erp-badge erp-badge-amber" title="Aceitar, dispensar, debitar o fornecedor ou devolver: decide quem tem aprovar em Suprimentos">Aguardando a decisão do comprador</span>
                      ) : d.resolution === "PENDING" ? (
                        <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                          {DECISOES.map((x) => <button key={x.r} className="erp-btn erp-btn-sm" title={x.dica} onClick={() => resolver(d, x.r)} disabled={busy}>{x.rotulo}</button>)}
                        </div>) : <span className="erp-badge erp-badge-green">{enumLabel(d.resolution ?? "")}</span>}</td>
                    </tr>))}</tbody>
                </table>)}
            </div>
            {detalhe.status !== "CANCELLED" && <details className="erp-field erp-c12" style={{ marginTop: 8 }}>
              <summary style={{ cursor: "pointer", fontWeight: 600 }}>Registrar divergência à mão (atraso, preço, documento…)</summary>
              <div className="erp-fieldset-body" style={{ padding: "8px 0 0" }}>
                <div className="erp-field erp-c3"><label className="erp-label">Item</label><LookupField<string> value={divForm.item_code || undefined} loader={loadItems} entityLabel="item" placeholder="Item (opcional)" clearable onChange={(c) => setDivForm((f) => ({ ...f, item_code: c ? String(c) : "" }))} /></div>
                <div className="erp-field erp-c3"><label className="erp-label">Tipo</label><select className="erp-input" value={divForm.divergence_type} onChange={(e) => setDivForm((f) => ({ ...f, divergence_type: e.target.value as DivergenceType }))}>{DIVERGENCE_TYPES.map((t) => <option key={t} value={t}>{ROTULO_DIVERGENCIA[t]}</option>)}</select></div>
                <div className="erp-field erp-c2"><label className="erp-label">Esperada</label><input className="erp-input num" type="number" value={divForm.expected_qty} onChange={(e) => setDivForm((f) => ({ ...f, expected_qty: e.target.value }))} /></div>
                <div className="erp-field erp-c2"><label className="erp-label">Real</label><input className="erp-input num" type="number" value={divForm.actual_qty} onChange={(e) => setDivForm((f) => ({ ...f, actual_qty: e.target.value }))} /></div>
                <div className="erp-field erp-c2" style={{ alignSelf: "end" }}><label className="erp-label" style={{ display: "flex", gap: 6, alignItems: "center" }} title={divForm.divergence_type === "OTHER" ? "“Outra” não atinge critério do IQF; escolha o tipo para pontuar" : "Zera o critério do tipo no IQF do fornecedor (VAVF0300): falta/sobra/item errado → quantidade, avaria → qualidade, atraso → prazo, preço/documento → documentação"}><input type="checkbox" checked={divForm.divergence_type !== "OTHER" && divForm.affects_supplier_score} disabled={divForm.divergence_type === "OTHER"} onChange={(e) => setDivForm((f) => ({ ...f, affects_supplier_score: e.target.checked }))} />Conta no IQF</label></div>
                <div className="erp-field erp-c12" style={{ alignItems: "flex-end" }}><button className="erp-btn erp-btn-primary" onClick={addDiv} disabled={busy}>Registrar divergência</button></div>
              </div>
            </details>}
          </div></div>
        </>}

        {modo === "novo" && <>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8 }}>
            <div style={{ fontSize: 16, fontWeight: 700 }}>Novo aviso de recebimento</div><span style={{ flex: 1 }} />
            <button className="erp-btn" onClick={() => { setModo("ver"); setFeedback(null); }}>Fechar</button>
          </div>
          <div className="erp-feedback info" style={{ marginBottom: 8 }}>Para agendar a chegada antes do caminhão. Com NF-e importada o aviso já nasce sozinho — use este só para o que vem sem nota eletrônica ou para reservar horário.</div>
          <div className="erp-fieldset"><div className="erp-fieldset-head">Chegada</div><div className="erp-fieldset-body">
            <div className="erp-field erp-c4"><label className="erp-label erp-req">Pedido de compra</label><LookupField value={Number(capa.purchase_order_code) || undefined} loader={loaderPedidos} entityLabel="pedido de compra" placeholder="Escolha o pedido" clearable allowManualCode={false} onChange={(c) => void escolherPedido(c ? Number(c) : undefined)} /><span className="erp-field-hint">O fornecedor e os itens esperados vêm do saldo do pedido.</span></div>
            <div className="erp-field erp-c4"><label className="erp-label">Fornecedor</label><LookupField<string> value={capa.supplier_code || undefined} loader={loadSuppliers} entityLabel="fornecedor" placeholder={capa.purchase_order_code ? "vem do pedido" : "Sem pedido: escolha o fornecedor"} disabled={Boolean(capa.purchase_order_code)} onChange={(c) => setC("supplier_code", c ? String(c) : "")} /></div>
            <div className="erp-field erp-c4"><label className="erp-label">Transportadora</label><LookupField value={Number(capa.shipping_carrier_id) || undefined} loader={loadShippingCarriers} entityLabel="transportadora" placeholder="Vazio: a do pedido de compra" clearable onChange={(c) => setC("shipping_carrier_id", c ? String(c) : "")} /></div>
            <div className="erp-field erp-c4"><label className="erp-label">Agendado para</label><input className="erp-input" type="datetime-local" value={capa.scheduled_at} onChange={(e) => setC("scheduled_at", e.target.value)} /></div>
            <div className="erp-field erp-c3"><label className="erp-label">Local de descarga</label><input className="erp-input" value={capa.dock} onChange={(e) => setC("dock", e.target.value)} /></div>
            <div className="erp-field erp-c2"><label className="erp-label">Nº NF</label><input className="erp-input" value={capa.invoice_number} onChange={(e) => setC("invoice_number", e.target.value)} /></div>
            <div className="erp-field erp-c3"><label className="erp-label">Observações</label><input className="erp-input" value={capa.notes} onChange={(e) => setC("notes", e.target.value)} /></div>
          </div></div>
          <div className="erp-fieldset"><div className="erp-fieldset-head">Itens esperados ({items.length})</div><div className="erp-fieldset-body">
            {items.length > 0 && <div className="erp-field erp-c12"><table className="erp-grid">
              <thead><tr><th>Item</th><th>Máscara</th><th className="num">Qtd. esperada</th><th>Unidade</th><th style={{ width: 90 }} /></tr></thead>
              <tbody>{items.map((it, i) => <tr key={i}><td><EntityName code={it.item_code} loader={loadItems} prefix="Item" /></td><td>{it.mask || "—"}</td><td className="num">{qtd(it.expected_qty)}</td><td>{it.unit || "—"}</td><td><button className="erp-btn erp-btn-sm" onClick={() => setItems((a) => a.filter((_, idx) => idx !== i))}>Remover</button></td></tr>)}</tbody>
            </table></div>}
            <div className="erp-field erp-c4"><label className="erp-label">Incluir item</label><LookupField<string> value={itemForm.item_code || undefined} loader={loadItems} entityLabel="item" placeholder="Buscar item" onChange={(c) => setItemForm((f) => ({ ...f, item_code: c ? String(c) : "" }))} /></div>
            <div className="erp-field erp-c3"><label className="erp-label">Máscara</label><input className="erp-input" value={itemForm.mask} onChange={(e) => setItemForm((f) => ({ ...f, mask: e.target.value }))} /></div>
            <div className="erp-field erp-c2"><label className="erp-label">Qtd. esperada</label><input className="erp-input num" type="number" value={itemForm.expected_qty} onChange={(e) => setItemForm((f) => ({ ...f, expected_qty: e.target.value }))} /></div>
            <div className="erp-field erp-c2"><label className="erp-label">Unidade</label><SelectUnidade aria-label="Unidade" value={itemForm.unit} onChange={(u) => setItemForm((f) => ({ ...f, unit: u }))} /></div>
            <div className="erp-field erp-c1" style={{ alignSelf: "end" }}><button className="erp-btn" style={{ width: "100%" }} onClick={addItem}>Incluir</button></div>
            <div className="erp-field erp-c12" style={{ alignItems: "flex-end" }}><button className="erp-btn erp-btn-primary" onClick={criar} disabled={busy}>Criar aviso de recebimento</button></div>
          </div></div>
        </>}
      </div></section>
    </div>
  );
}

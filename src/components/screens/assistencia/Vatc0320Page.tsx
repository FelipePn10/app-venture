import { useCallback, useEffect, useMemo, useState } from "react";
import {
  type DivergenciaLivre, type OrigemReclamacao, type ProvaDaReclamacao, type Recuperacao, type SituacaoRecuperacao, type TipoDeTratamento,
  CAUSAS_DA_RAZAO, MAX_CONTESTACOES, ROTULO_EXIGENCIA, ROTULO_FORMA, FORMAS_DO_RESSARCIMENTO, ROTULO_ORIGEM, ROTULO_RECUPERACAO, ROTULO_TRATAMENTO,
  abrirReclamacaoDaDoca, divergenciasLivres, juntarProva, listarRecuperacoes, marcarEnviada, mudarRecuperacao, obterRecuperacao,
  pdfDaReclamacao, tirarProva, tratarRecusa, urlProva,
} from "@/services/posVendaService";
import { type ShippingCarrierDTO, listShippingCarriers } from "@/services/shippingCarrierService";
import { baixarConteudo, enviarArquivo } from "@/services/arquivosService";
import { downloadBlob } from "@/services/fileDownload";
import { errMessage } from "@/services/fiscalShared";
import { ExportButton } from "@/components/ui/ExportButton";
import { LookupField } from "@/components/ui/LookupField";
import { loadSuppliers } from "@/services/lookups";
import { confirmar } from "@/components/ui/dialogos";
import { enumLabel } from "@/utils/enumLabels";
import { hojeLocal } from "@/utils/dataLocal";

type FeedbackState = { type: "success" | "error" | "info"; message: string } | null;
const brl = (v?: string | number) => Number(v ?? 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const qtd = (v?: string | number) => Number(v ?? 0).toLocaleString("pt-BR", { maximumFractionDigits: 4 });
const dia = (s?: string) => (s ? s.slice(0, 10).split("-").reverse().join("/") : "—");
const rotuloDivergencia = (t: string) => (t === "QUALITY" ? "Reprovado na inspeção" : enumLabel(t));
const COR: Record<SituacaoRecuperacao, string> = { RECLAMADA: "erp-badge-blue", ACEITA: "erp-badge-amber", RECUSADA: "erp-badge-gray", RECUPERADA: "erp-badge-green" };
// "1.234,5" ou "10,5" (vírgula decimal) ou "75.5" (ponto decimal, como vem do servidor).
const decimalDe = (v: string) => { const t = v.trim() || "0"; return t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t; };
const ehImagem = (t: string) => /^image\/(jpeg|png|webp)$/i.test(t);
/** Recusada pelo fornecedor e ainda sem desfecho: a empresa precisa decidir. */
const aTratar = (r: Recuperacao) => r.situacao === "RECUSADA" && !r.desfecho;

const OPCOES_DA_RECUSA: { tipo: TipoDeTratamento; titulo: string; efeito: string }[] = [
  { tipo: "CONTESTACAO", titulo: "Contestar", efeito: "Volta para o fornecedor com a nova justificativa e um novo prazo. Junte provas novas antes de reenviar o PDF." },
  { tipo: "FORNECEDOR_COM_RAZAO", titulo: "O fornecedor tem razão", efeito: "O erro foi nosso: as divergências são dispensadas e saem do IQF do fornecedor. A causa fica registrada para corrigir o processo." },
  { tipo: "PERDA_ASSUMIDA", titulo: "Assumir a perda", efeito: "A empresa fica com o prejuízo. As divergências continuam no IQF do fornecedor." },
  { tipo: "TRANSPORTADORA", titulo: "Cobrar da transportadora", efeito: "A avaria foi no frete: abre uma reclamação contra a transportadora com o valor não recuperado. As divergências saem do IQF do fornecedor." },
];

/** Decisão da empresa sobre a recusa do fornecedor. */
function TratarRecusa({ r, busy, onTratar }: { r: Recuperacao; busy: boolean; onTratar: (dto: { tipo: TipoDeTratamento; causa?: string; texto: string; prazo?: string; shipping_carrier_id?: number }) => void }): JSX.Element {
  const [tipo, setTipo] = useState<TipoDeTratamento | "">("");
  const [texto, setTexto] = useState("");
  const [causa, setCausa] = useState("");
  const [prazo, setPrazo] = useState("");
  const [transportadora, setTransportadora] = useState<number | undefined>(r.transportadora_sugerida);
  const [transportadoras, setTransportadoras] = useState<ShippingCarrierDTO[]>([]);
  useEffect(() => { setTipo(""); setTexto(""); setCausa(""); setPrazo(""); setTransportadora(r.transportadora_sugerida); }, [r.id, r.transportadora_sugerida]);
  useEffect(() => {
    if (tipo !== "TRANSPORTADORA" || transportadoras.length) return;
    void listShippingCarriers({ onlyActive: true }).then(setTransportadoras).catch(() => setTransportadoras([]));
  }, [tipo, transportadoras.length]);
  const perda = Math.max(Number(r.valor_reclamado) - Number(r.valor_recuperado), 0);
  // A transportadora responde só por avaria e falta no frete.
  const doFrete = (r.divergencias ?? []).length > 0 && (r.divergencias ?? []).every((d) => d.tipo === "DAMAGE" || d.tipo === "SHORTAGE");
  const opcoes = OPCOES_DA_RECUSA.filter((o) => (o.tipo !== "CONTESTACAO" || r.contestacoes < MAX_CONTESTACOES) && (o.tipo !== "TRANSPORTADORA" || (r.origem === "DOCA" && doFrete)));
  const limiteDoPrazo = (() => { const d = new Date(); d.setDate(d.getDate() + 60); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; })();
  const pronto = Boolean(tipo) && texto.trim() !== "" && (tipo !== "FORNECEDOR_COM_RAZAO" || causa !== "") && (tipo !== "CONTESTACAO" || prazo !== "") && (tipo !== "TRANSPORTADORA" || Boolean(transportadora));
  return (
    <div className="erp-fieldset" id="rec-tratar"><div className="erp-fieldset-head">Tratar a recusa <span style={{ fontWeight: 400, opacity: 0.65 }}>— o fornecedor recusou; decida o que fazer{r.contestacoes ? ` (já contestada ${r.contestacoes} de ${MAX_CONTESTACOES} vezes)` : ""}</span></div><div className="erp-fieldset-body">
      <div className="erp-field erp-c12" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: 8 }}>
        {opcoes.map((o) => (
          <button key={o.tipo} type="button" className="erp-btn" data-tratamento={o.tipo} aria-pressed={tipo === o.tipo}
            style={{ height: "auto", minHeight: 74, padding: "8px 10px", display: "flex", flexDirection: "column", alignItems: "flex-start", textAlign: "left", whiteSpace: "normal", gap: 3,
              border: tipo === o.tipo ? "2px solid var(--v-blue, #2563eb)" : undefined, background: tipo === o.tipo ? "var(--v-blue-soft, #eef4ff)" : undefined }}
            onClick={() => setTipo(o.tipo)}>
            <strong>{o.titulo}</strong><span style={{ fontSize: 11.5, opacity: 0.8, fontWeight: 400 }}>{o.efeito}</span>
          </button>))}
      </div>
      {r.origem === "DOCA" && !doFrete && <div className="erp-field erp-c12 erp-field-hint" id="rec-sem-frete">Cobrar da transportadora não aparece: ela responde só por avaria e falta no frete, e esta reclamação tem item errado, excesso, preço, documento ou qualidade.</div>}
      {r.contestacoes >= MAX_CONTESTACOES && <div className="erp-field erp-c12 erp-field-hint">Já foram {MAX_CONTESTACOES} contestações: agora a empresa decide o desfecho.</div>}
      {tipo === "FORNECEDOR_COM_RAZAO" && <div className="erp-field erp-c4"><label className="erp-label" htmlFor="rec-causa">Onde foi o erro</label>
        <select className="erp-input" id="rec-causa" value={causa} onChange={(e) => setCausa(e.target.value)}><option value="">Escolha…</option>{Object.entries(CAUSAS_DA_RAZAO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>}
      {tipo === "CONTESTACAO" && <div className="erp-field erp-c3"><label className="erp-label" htmlFor="rec-novo-prazo">Novo prazo de resposta</label>
        <input className="erp-input" id="rec-novo-prazo" type="date" min={hojeLocal()} max={limiteDoPrazo} value={prazo} onChange={(e) => setPrazo(e.target.value)} /></div>}
      {tipo === "TRANSPORTADORA" && <div className="erp-field erp-c5"><label className="erp-label" htmlFor="rec-transportadora">Transportadora</label>
        <select className="erp-input" id="rec-transportadora" value={transportadora ?? ""} onChange={(e) => setTransportadora(e.target.value ? Number(e.target.value) : undefined)}>
          <option value="">Escolha…</option>
          {transportadoras.map((t) => <option key={t.id} value={t.id}>{t.supplier_name || t.supplier_code}{t.id === r.transportadora_sugerida ? " (do aviso de recebimento)" : ""}</option>)}
        </select>
        <span className="erp-field-hint">{r.transportadora_sugerida ? "Já vem a transportadora informada no aviso de recebimento." : "O aviso não informou a transportadora: escolha a que fez o frete."} Valor cobrado: {brl(perda)}; prazo de 5 dias úteis.</span></div>}
      {tipo === "PERDA_ASSUMIDA" && <div className="erp-field erp-c12 erp-field-hint">Prejuízo registrado: {brl(perda)} (reclamado menos o já recuperado).</div>}
      {tipo && <div className="erp-field erp-c12"><label className="erp-label" htmlFor="rec-justificativa">{tipo === "CONTESTACAO" ? "Por que contestamos (vai no PDF reenviado)" : "Justificativa"}</label>
        <textarea className="erp-input" id="rec-justificativa" rows={2} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder={tipo === "CONTESTACAO" ? "Ex.: as fotos da descarga mostram a embalagem perfurada antes da abertura" : "Obrigatória"} /></div>}
      {tipo && <div className="erp-field erp-c12" style={{ display: "flex", flexDirection: "row", gap: 8 }}>
        <button className="erp-btn erp-btn-primary" id="rec-tratar-confirmar" disabled={busy || !pronto}
          onClick={() => onTratar({ tipo: tipo as TipoDeTratamento, texto: texto.trim(), causa: causa || undefined, prazo: prazo || undefined, shipping_carrier_id: tipo === "TRANSPORTADORA" ? transportadora : undefined })}>
          {tipo === "CONTESTACAO" ? "Contestar" : tipo === "TRANSPORTADORA" ? "Abrir reclamação contra a transportadora" : "Registrar o desfecho"}</button>
        <button className="erp-btn" disabled={busy} onClick={() => setTipo("")}>Cancelar</button>
      </div>}
    </div></div>
  );
}

/** Miniatura da foto (o conteúdo vem autenticado, não por endereço público). */
function Miniatura({ id, prova, onAbrir }: { id: number; prova: ProvaDaReclamacao; onAbrir: () => void }): JSX.Element {
  const [src, setSrc] = useState("");
  useEffect(() => {
    if (!ehImagem(prova.tipo_conteudo)) return;
    const ctrl = new AbortController();
    let url = "";
    void baixarConteudo(urlProva(id, prova.arquivo_id), ctrl.signal).then((b) => { url = URL.createObjectURL(b); setSrc(url); }).catch(() => undefined);
    return () => { ctrl.abort(); if (url) URL.revokeObjectURL(url); };
  }, [id, prova.arquivo_id, prova.tipo_conteudo]);
  return (
    <button type="button" className="erp-btn" style={{ width: 132, height: 110, padding: 2, display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden" }} title={prova.nome} onClick={onAbrir}>
      {src ? <img src={src} alt={prova.legenda || prova.nome} style={{ maxWidth: "100%", maxHeight: "100%", objectFit: "contain" }} /> : <span style={{ fontSize: 11, wordBreak: "break-all" }}>{prova.nome}</span>}
    </button>
  );
}

/**
 * VATC0320 — Reclamações ao Fornecedor. Um cadastro só para cobrar o
 * fornecedor, venha a falha de onde vier:
 *  - Recebimento (doca): avaria, falta, excesso ou item errado apurados na
 *    conferência da chegada (VAVR0200), com as fotos tiradas lá;
 *  - Garantia: componente comprado que falhou no cliente (OS da VATC0300).
 * A reclamação junta as provas, gera o PDF para enviar ao fornecedor com o que
 * a empresa exige (troca, devolução com crédito, abatimento, ressarcimento) e
 * acompanha o prazo de resposta até o fornecedor aceitar ou recusar e o
 * ressarcimento ser registrado. O recuperado abate o custo nos indicadores.
 */
export function Vatc0320Page(): JSX.Element {
  const [feedback, setFeedback] = useState<FeedbackState>(null);
  const [busy, setBusy] = useState(false);
  const [filtro, setFiltro] = useState({ situacao: "", origem: "", fornecedor: undefined as number | undefined, vencidas: false });
  const [lista, setLista] = useState<Recuperacao[]>([]);
  const [todas, setTodas] = useState<Recuperacao[]>([]);
  const [aberta, setAberta] = useState<Recuperacao | null>(null);
  const [acao, setAcao] = useState({ resposta: "", valor: "", forma: "NOTA_CREDITO", documento: "", data: hojeLocal() });
  const [livres, setLivres] = useState<DivergenciaLivre[]>([]);
  const [marcadas, setMarcadas] = useState<Set<number>>(new Set());
  const [nova, setNova] = useState({ exigencia: "TROCA", prazo: "5", motivo: "" });
  const [prova, setProva] = useState<{ arquivo?: File; legenda: string; progresso: string; chave: number }>({ legenda: "", progresso: "", chave: 0 });
  const [aba, setAba] = useState<"reclamacoes" | "divergencias">("reclamacoes");
  const [busca, setBusca] = useState("");

  const recarregar = useCallback(async () => {
    setBusy(true);
    try {
      const [l, t, d] = await Promise.all([
        listarRecuperacoes({ situacao: filtro.situacao, fornecedor: filtro.fornecedor, origem: filtro.origem, vencidas: filtro.vencidas }),
        listarRecuperacoes({}),
        divergenciasLivres({ fornecedor: filtro.fornecedor }),
      ]);
      setLista(l); setTodas(t); setLivres(d);
      setMarcadas((m) => new Set([...m].filter((id) => d.some((x) => x.id === id))));
    } catch (e) { setFeedback({ type: "error", message: errMessage(e, "Falha ao consultar as reclamações.") }); }
    finally { setBusy(false); }
  }, [filtro]);
  // Mudou o filtro, a lista acompanha.
  useEffect(() => { void recarregar(); }, [recarregar]);

  const executar = async (fn: () => Promise<void>) => {
    setBusy(true); setFeedback(null);
    try { await fn(); } catch (e) { setFeedback({ type: "error", message: errMessage(e) }); } finally { setBusy(false); }
  };

  const mostrar = (r: Recuperacao) => {
    setAberta(r);
    setAcao({ resposta: "", valor: Number(r.valor_reclamado).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }), forma: r.exigencia === "TROCA" ? "REPOSICAO" : "NOTA_CREDITO", documento: "", data: hojeLocal() });
    setProva({ legenda: "", progresso: "", chave: Date.now() });
  };
  const abrir = (r: Recuperacao) => void executar(async () => mostrar(await obterRecuperacao(r.id)));

  // Divergências ainda não cobradas, agrupadas por pedido: uma reclamação é de um pedido só.
  const porPedido = useMemo(() => {
    const m = new Map<number, DivergenciaLivre[]>();
    for (const d of livres) m.set(d.purchase_order_code, [...(m.get(d.purchase_order_code) ?? []), d]);
    return [...m.entries()];
  }, [livres]);
  const pedidoMarcado = livres.find((d) => marcadas.has(d.id))?.purchase_order_code;
  const marcar = (d: DivergenciaLivre, v: boolean) => setMarcadas((m) => {
    const n = new Set(m);
    if (v) n.add(d.id); else n.delete(d.id);
    return n;
  });

  const abrirDaDoca = () => void executar(async () => {
    const prazo = Number(nova.prazo);
    if (!Number.isInteger(prazo) || prazo < 1 || prazo > 60) throw new Error("O prazo de resposta vai de 1 a 60 dias úteis.");
    const r = await abrirReclamacaoDaDoca({ divergence_ids: [...marcadas], exigencia: nova.exigencia, motivo: nova.motivo.trim() || undefined, prazo_dias: prazo });
    setMarcadas(new Set()); setNova({ exigencia: "TROCA", prazo: "5", motivo: "" });
    await recarregar(); mostrar(r); setAba("reclamacoes");
    setFeedback({ type: "success", message: `Reclamação ${r.numero} aberta. Confira as provas, gere o PDF e envie ao fornecedor.` });
  });

  const mudar = (situacao: SituacaoRecuperacao, ok: string) => void executar(async () => {
    if (!aberta) return;
    const r = await mudarRecuperacao(aberta.id, situacao === "RECUPERADA"
      ? { situacao, valor_recuperado: decimalDe(acao.valor), forma: acao.forma, documento: acao.documento || undefined, recuperado_em: acao.data, resposta: acao.resposta || undefined }
      : { situacao, resposta: acao.resposta || undefined });
    mostrar(await obterRecuperacao(r.id)); await recarregar(); setFeedback({ type: "success", message: ok });
  });

  const tratar = (dto: Parameters<typeof tratarRecusa>[1]) => void executar(async () => {
    if (!aberta) return;
    const r = await tratarRecusa(aberta.id, dto);
    mostrar(r); await recarregar();
    const gerada = dto.tipo === "TRANSPORTADORA" ? r.tratativas?.[r.tratativas.length - 1]?.reclamacao_gerada : undefined;
    setFeedback({ type: "success", message: dto.tipo === "CONTESTACAO" ? "Reclamação contestada: voltou para o fornecedor. Gere o PDF e reenvie."
      : gerada ? "Reclamação contra a transportadora aberta. Abra-a pelo histórico do tratamento para gerar o PDF e enviar."
      : dto.tipo === "FORNECEDOR_COM_RAZAO" ? "Registrado: o fornecedor tinha razão. As divergências saíram do IQF dele."
      : "Perda assumida registrada." });
  });
  const abrirPorId = (id: number) => void executar(async () => mostrar(await obterRecuperacao(id)));

  const juntar = () => void executar(async () => {
    if (!aberta || !prova.arquivo) return;
    const f = prova.arquivo;
    const a = await enviarArquivo(f, (p) => setProva((x) => ({ ...x, progresso: `Enviando ${Math.round((p.enviado / Math.max(p.total, 1)) * 100)}%` })));
    const r = await juntarProva(aberta.id, a.id, prova.legenda.trim() || undefined);
    mostrar(r);
    setFeedback({ type: "success", message: "Prova juntada à reclamação." });
  });
  const tirar = (p: ProvaDaReclamacao) => void executar(async () => {
    if (!aberta || !p.id) return;
    if (!(await confirmar({ titulo: "Tirar a prova", mensagem: "A prova sai da reclamação e do PDF.", assunto: p.nome, rotulo: "Tirar", tom: "perigo" }))) return;
    mostrar(await tirarProva(aberta.id, p.id));
  });
  const verProva = (p: ProvaDaReclamacao) => void executar(async () => {
    if (!aberta) return;
    downloadBlob(await baixarConteudo(urlProva(aberta.id, p.arquivo_id)), p.nome);
  });
  const gerarPdf = () => void executar(async () => {
    if (!aberta) return;
    downloadBlob(await pdfDaReclamacao(aberta.id), `reclamacao-${aberta.numero}.pdf`);
  });
  const enviada = () => void executar(async () => {
    if (!aberta) return;
    mostrar(await marcarEnviada(aberta.id)); await recarregar();
    setFeedback({ type: "success", message: "Reclamação marcada como enviada ao fornecedor. O prazo de resposta está correndo." });
  });

  const final = aberta && (aberta.situacao === "RECUSADA" || aberta.situacao === "RECUPERADA");
  const reposicao = acao.forma === "REPOSICAO";
  const coberto = (aberta?.abatimentos ?? []).filter((a) => a.tipo === "DEVOLUCAO").reduce((s, a) => s + Number(a.valor), 0);
  // Indicadores: sempre sobre todas as reclamações da empresa, não só as filtradas.
  const emAberto = todas.filter((r) => r.situacao === "RECLAMADA" || r.situacao === "ACEITA");
  const soma = (rs: Recuperacao[], campo: "valor_reclamado" | "valor_recuperado") => rs.reduce((t, r) => t + Number(r[campo] ?? 0), 0);
  const marcadasLista = livres.filter((d) => marcadas.has(d.id));
  const visiveis = lista.filter((r) => {
    const t = busca.trim().toLowerCase();
    return !t || `${r.numero} ${r.fornecedor_nome ?? ""} ${r.purchase_order_number ?? r.purchase_order_code ?? ""} ${r.os_numero ?? ""}`.toLowerCase().includes(t);
  });
  const passos: { rotulo: string; feito: boolean; quando?: string; tom?: string }[] = aberta ? [
    { rotulo: "Aberta", feito: true, quando: dia(aberta.created_at) },
    { rotulo: "Enviada ao fornecedor", feito: Boolean(aberta.enviada_em), quando: aberta.enviada_em ? dia(aberta.enviada_em) : undefined },
    { rotulo: "Aceita", feito: aberta.situacao === "ACEITA" || aberta.situacao === "RECUPERADA" },
    ...(aberta.situacao === "RECUSADA"
      ? [{ rotulo: "Recusada", feito: true, tom: "var(--v-red, #b42318)" },
        { rotulo: aberta.desfecho ? ROTULO_TRATAMENTO[aberta.desfecho] : "Tratar a recusa", feito: Boolean(aberta.desfecho), tom: aberta.desfecho ? undefined : "var(--v-amber, #b7791f)" }]
      : [{ rotulo: "Recuperada", feito: aberta.situacao === "RECUPERADA", quando: aberta.recuperado_em ? dia(aberta.recuperado_em) : undefined }]),
  ] : [];
  const Kpi = ({ rotulo, valor, sub, tom, onClick }: { rotulo: string; valor: string; sub?: string; tom?: string; onClick?: () => void }) => (
    <div role={onClick ? "button" : undefined} tabIndex={onClick ? 0 : undefined} onClick={onClick} onKeyDown={(e) => { if (onClick && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); onClick(); } }}
      title={onClick ? "Clique para filtrar" : undefined}
      style={{ flex: "1 1 170px", textAlign: "left", color: "var(--v-text)", background: "var(--v-surface)", border: "1px solid var(--v-border-strong)", borderLeft: `4px solid ${tom ?? "var(--v-green)"}`, borderRadius: 6, padding: "8px 12px", cursor: onClick ? "pointer" : "default" }}>
      <div style={{ fontSize: 10.5, fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.6, opacity: 0.7 }}>{rotulo}</div>
      <div style={{ fontSize: 18, fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>{valor}</div>
      {sub && <div style={{ fontSize: 11.5, opacity: 0.7 }}>{sub}</div>}
    </div>
  );
  return (
    <div className="erp-screen">
      <header className="erp-titlebar">
        <div className="erp-brand"><div className="erp-brand-logo">V</div></div>
        <nav className="erp-crumbs"><span className="erp-crumb-mut">Assistência</span><span className="erp-crumb-sep">›</span><span className="erp-crumb-cur">Reclamações ao Fornecedor</span><span className="erp-crumb-code">VATC0320</span></nav>
        <div className="erp-titlebar-spacer" />
        <span className="erp-titlebar-meta">Entrega com problema no recebimento e componente em garantia: uma reclamação por pedido ou OS, com provas, PDF e prazo</span>
      </header>
      <div className="erp-toolbar">
        <div className="erp-tgroup"><span className="erp-tgroup-label">Consulta</span><button className="erp-btn" onClick={() => void recarregar()} disabled={busy}>{busy && <span className="erp-spin" />}Atualizar</button></div>
        <div className="erp-tspacer" />
        <div className="erp-tgroup"><span className="erp-tgroup-label">Relatório</span><ExportButton title="VATC0320 — Reclamações ao Fornecedor" filename="vatc0320" /></div>
      </div>
      <div className="erp-content">
        {feedback && <div className={`erp-feedback ${feedback.type}`}>{feedback.message}</div>}
        <div id="rec-kpis" style={{ display: "flex", gap: 10, flexWrap: "wrap", padding: "10px 14px", flexShrink: 0, borderBottom: "1px solid var(--v-border-strong)" }}>
          <Kpi rotulo="Em aberto" valor={String(emAberto.length)} sub={brl(soma(emAberto, "valor_reclamado"))} tom="var(--v-blue, #2563eb)" onClick={() => { setAba("reclamacoes"); setFiltro((f) => ({ ...f, situacao: "", vencidas: false })); }} />
          <Kpi rotulo="Prazo vencido" valor={String(todas.filter((r) => r.vencida).length)} sub="sem resposta do fornecedor" tom="var(--v-red, #b42318)" onClick={() => { setAba("reclamacoes"); setFiltro((f) => ({ ...f, vencidas: true })); }} />
          <Kpi rotulo="Falta enviar" valor={String(emAberto.filter((r) => !r.enviada_em).length)} sub="abertas, PDF não enviado" tom="var(--v-amber, #b7791f)" onClick={() => { setAba("reclamacoes"); setFiltro((f) => ({ ...f, situacao: "RECLAMADA", vencidas: false })); }} />
          <Kpi rotulo="Recusas a tratar" valor={String(todas.filter(aTratar).length)} sub="o fornecedor recusou: decida" tom="var(--v-red, #b42318)" onClick={() => { setAba("reclamacoes"); setFiltro((f) => ({ ...f, situacao: "RECUSADA", vencidas: false })); }} />
          <Kpi rotulo="Recuperado" valor={brl(soma(todas.filter((r) => r.situacao === "RECUPERADA"), "valor_recuperado"))} sub={`${todas.filter((r) => r.situacao === "RECUPERADA").length} reclamação(ões)`} />
          <Kpi rotulo="Divergências a reclamar" valor={String(livres.length)} sub={brl(livres.reduce((t, d) => t + Number(d.valor ?? 0), 0))} tom="var(--v-amber, #b7791f)" onClick={() => setAba("divergencias")} />
        </div>
        <div className="erp-tabs">
          <button className={`erp-tab${aba === "reclamacoes" ? " active" : ""}`} onClick={() => setAba("reclamacoes")}>Reclamações ({lista.length})</button>
          <button className={`erp-tab${aba === "divergencias" ? " active" : ""}`} onClick={() => setAba("divergencias")}>Divergências a reclamar ({livres.length})</button>
        </div>

        {aba === "divergencias" && <div className="erp-main" style={{ gridTemplateColumns: "minmax(0, 1fr) minmax(0, 380px)" }}>
          <section className="erp-detail-panel"><div className="erp-detail-body">
            {livres.length === 0 && <div className="erp-list-empty">Nenhuma divergência pendente. Elas nascem na conferência da chegada (VAVR0200); as de garantia, na OS concluída (VATC0300).</div>}
            {porPedido.map(([pedido, ds]) => {
              const bloqueado = pedidoMarcado !== undefined && pedidoMarcado !== pedido;
              const todas = ds.every((d) => marcadas.has(d.id));
              return (
                <div key={pedido} className="erp-fieldset" style={{ opacity: bloqueado ? 0.55 : 1 }}>
                  <div className="erp-fieldset-head" style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <span>Pedido {ds[0].purchase_order_number || pedido} — {ds[0].fornecedor_nome || ds[0].supplier_code}</span>
                    <span style={{ fontWeight: 400, opacity: 0.7 }}>{ds.length} divergência(s) · {brl(ds.reduce((t, d) => t + Number(d.valor ?? 0), 0))}</span>
                    <span style={{ flex: 1 }} />
                    <button type="button" className="erp-btn erp-btn-sm" disabled={bloqueado} onClick={() => setMarcadas((m) => { const n = new Set(m); for (const d of ds) { if (todas) n.delete(d.id); else n.add(d.id); } return n; })}>{todas ? "Desmarcar o pedido" : "Reclamar este pedido"}</button>
                  </div>
                  <div className="erp-fieldset-body"><div className="erp-field erp-c12" style={{ overflowX: "auto" }}>
                    <table className="erp-grid"><thead><tr><th style={{ width: 30 }} /><th>Item</th><th>Tipo</th><th className="num">Qtd</th><th className="num">Valor</th><th>Registrada</th><th>O que aconteceu</th></tr></thead>
                      <tbody>{ds.map((d) => (
                        <tr key={d.id} style={{ cursor: bloqueado ? "default" : "pointer" }} onClick={() => { if (!bloqueado) marcar(d, !marcadas.has(d.id)); }}>
                          <td><input type="checkbox" aria-label={`Reclamar a divergência ${d.id}`} checked={marcadas.has(d.id)} disabled={bloqueado} onClick={(e) => e.stopPropagation()} onChange={(e) => marcar(d, e.target.checked)} /></td>
                          <td>{d.item_code}{d.item_nome ? ` · ${d.item_nome}` : ""}</td><td><span className={`erp-badge ${d.tipo === "EXCESS" ? "erp-badge-gray" : d.tipo === "SHORTAGE" ? "erp-badge-amber" : "erp-badge-red"}`}>{rotuloDivergencia(d.tipo)}</span></td>
                          <td className="num">{qtd(d.quantidade)} {d.unidade ?? ""}</td><td className="num">{brl(d.valor)}</td><td>{dia(d.registrada_em)}</td><td>{d.observacao || "—"}</td>
                        </tr>))}</tbody></table>
                  </div></div>
                </div>);
            })}
          </div></section>
          <aside className="erp-list-panel" style={{ borderRight: 0, borderLeft: "1px solid var(--v-border-strong)" }}>
            <div className="erp-panel-head"><span className="erp-panel-title">Nova reclamação</span><span className="erp-count">{marcadas.size}</span></div>
            <div className="erp-detail-body">
              {marcadas.size === 0 ? <div className="erp-list-empty">Marque as divergências de um pedido (ou clique em “Reclamar este pedido”). Uma reclamação cobre um pedido; excesso entra sem valor, porque o material volta.</div> : <>
                <div><div style={{ fontWeight: 700 }}>Pedido {marcadasLista[0]?.purchase_order_number || marcadasLista[0]?.purchase_order_code} — {marcadasLista[0]?.fornecedor_nome}</div>
                  <div style={{ opacity: 0.75 }}>{marcadas.size} divergência(s) · {brl(marcadasLista.reduce((t, d) => t + Number(d.valor ?? 0), 0))} reclamado</div></div>
                <div className="erp-field"><label className="erp-label erp-req">O que exigimos</label>
                  <select className="erp-input" value={nova.exigencia} onChange={(e) => setNova((x) => ({ ...x, exigencia: e.target.value }))}>{Object.entries(ROTULO_EXIGENCIA).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
                <div className="erp-field"><label className="erp-label">Prazo de resposta (dias úteis)</label><input className="erp-input num" inputMode="numeric" value={nova.prazo} onChange={(e) => setNova((x) => ({ ...x, prazo: e.target.value }))} /><span className="erp-field-hint">De 1 a 60, pelo calendário da empresa.</span></div>
                <div className="erp-field"><label className="erp-label">Texto da reclamação</label><textarea className="erp-input" rows={4} maxLength={2000} value={nova.motivo} placeholder="Em branco, o sistema descreve as divergências" onChange={(e) => setNova((x) => ({ ...x, motivo: e.target.value }))} /></div>
                <button className="erp-btn erp-btn-primary" disabled={busy} onClick={abrirDaDoca}>Abrir reclamação ({marcadas.size})</button>
                <button className="erp-btn" disabled={busy} onClick={() => setMarcadas(new Set())}>Limpar a seleção</button>
              </>}
            </div>
          </aside>
        </div>}

        {aba === "reclamacoes" && <div className="erp-main" style={{ gridTemplateColumns: "minmax(0, 460px) minmax(0, 1fr)" }}>
          <aside className="erp-list-panel">
            <div className="erp-panel-head"><span className="erp-panel-title">Reclamações</span><span className="erp-count">{visiveis.length}</span><span className="erp-panel-head-spacer" />
              <input className="erp-search" placeholder="Nº, fornecedor, pedido" value={busca} onChange={(e) => setBusca(e.target.value)} /></div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6, padding: "8px 12px", borderBottom: "1px solid var(--v-border)" }}>
              <select className="erp-input" aria-label="Situação" value={filtro.situacao} onChange={(e) => setFiltro((f) => ({ ...f, situacao: e.target.value }))}>
                <option value="">Todas as situações</option>{(Object.keys(ROTULO_RECUPERACAO) as SituacaoRecuperacao[]).map((x) => <option key={x} value={x}>{ROTULO_RECUPERACAO[x]}</option>)}</select>
              <select className="erp-input" aria-label="Origem" value={filtro.origem} onChange={(e) => setFiltro((f) => ({ ...f, origem: e.target.value }))}>
                <option value="">Todas as origens</option>{(Object.keys(ROTULO_ORIGEM) as OrigemReclamacao[]).map((x) => <option key={x} value={x}>{ROTULO_ORIGEM[x]}</option>)}</select>
              <div style={{ gridColumn: "1 / -1" }}><LookupField value={filtro.fornecedor} loader={loadSuppliers} entityLabel="fornecedor" placeholder="Todos os fornecedores" clearable onChange={(c) => setFiltro((f) => ({ ...f, fornecedor: c ? Number(c) : undefined }))} /></div>
              <label className="erp-check"><input type="checkbox" checked={filtro.vencidas} onChange={(e) => setFiltro((f) => ({ ...f, vencidas: e.target.checked }))} />Só com prazo vencido</label>
              <button className="erp-btn" onClick={() => void recarregar()} disabled={busy}>Consultar</button>
            </div>
            <div className="erp-list" id="rec-lista">
              {visiveis.length === 0 && <div className="erp-list-empty">Nenhuma reclamação com esses filtros.</div>}
              {visiveis.map((r) => (
                <div key={r.id} className={`erp-list-row${aberta?.id === r.id ? " sel" : ""}`} onClick={() => abrir(r)}>
                  <span className="erp-list-code">Nº {r.numero}</span>
                  <span style={{ fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.fornecedor_nome || r.supplier_code}</span>
                  <span className="erp-list-money">{brl(r.valor_reclamado)}</span>
                  <div className="erp-list-meta">
                    <span className={`erp-badge ${COR[r.situacao]}`}>{ROTULO_RECUPERACAO[r.situacao]}</span>
                    <span className="erp-badge">{ROTULO_ORIGEM[r.origem] ?? r.origem}</span>
                    <span style={{ fontSize: 11.5, opacity: 0.75 }}>{r.purchase_order_code ? `Pedido ${r.purchase_order_number ?? r.purchase_order_code}` : r.os_numero ? `OS ${r.os_numero}` : ""}</span>
                    <span style={{ flex: 1 }} />
                    {r.vencida ? <span className="erp-badge erp-badge-red">vencida</span> : r.prazo_resposta && (r.situacao === "RECLAMADA" || r.situacao === "ACEITA") ? <span style={{ fontSize: 11.5, opacity: 0.75 }}>prazo {dia(r.prazo_resposta)}</span> : null}
                    {!r.enviada_em && (r.situacao === "RECLAMADA" || r.situacao === "ACEITA") && <span className="erp-badge erp-badge-amber">não enviada</span>}
                    {aTratar(r) && <span className="erp-badge erp-badge-red">tratar a recusa</span>}
                    {r.desfecho && <span className="erp-badge">{ROTULO_TRATAMENTO[r.desfecho]}</span>}
                    {r.contestacoes > 0 && r.situacao !== "RECUSADA" && <span className="erp-badge erp-badge-amber">contestada {r.contestacoes}×</span>}
                  </div>
                </div>))}
            </div>
          </aside>

          <section className="erp-detail-panel"><div className="erp-detail-body" id="rec-detalhe-corpo">
            {!aberta && <div className="erp-list-empty">Escolha uma reclamação na lista.<br />Para abrir uma nova, vá em “Divergências a reclamar” ou abra direto na conferência da chegada (VAVR0200). As de garantia nascem na OS concluída (VATC0300).</div>}
            {aberta && <>
              <div id="rec-detalhe" style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                <div style={{ fontSize: 16, fontWeight: 700 }}>Reclamação {aberta.numero} · {aberta.fornecedor_nome || aberta.supplier_code}</div>
                <span className={`erp-badge ${COR[aberta.situacao]}`}>{ROTULO_RECUPERACAO[aberta.situacao]}</span>
                {aberta.vencida && <span className="erp-badge erp-badge-red">prazo vencido</span>}
                <span style={{ flex: 1 }} />
                <button className="erp-btn erp-btn-primary" disabled={busy} onClick={gerarPdf}>Gerar PDF para o fornecedor</button>
                {!final && !aberta.enviada_em && <button className="erp-btn" disabled={busy} onClick={enviada}>Marcar como enviada</button>}
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 0 }} aria-label="Andamento">
                {passos.map((p, k) => (
                  <div key={p.rotulo} style={{ display: "flex", alignItems: "center", flex: k < passos.length - 1 ? 1 : "0 0 auto" }}>
                    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", minWidth: 110 }}>
                      <div style={{ width: 22, height: 22, borderRadius: 11, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 12, fontWeight: 700, color: "#fff", background: p.feito ? (p.tom ?? "var(--v-green)") : "var(--v-border-strong)" }}>{p.feito ? "✓" : k + 1}</div>
                      <div style={{ fontSize: 11.5, fontWeight: p.feito ? 700 : 400, marginTop: 3 }}>{p.rotulo}</div>
                      <div style={{ fontSize: 11, opacity: 0.65, minHeight: 14 }}>{p.quando ?? ""}</div>
                    </div>
                    {k < passos.length - 1 && <div style={{ flex: 1, height: 2, background: passos[k + 1].feito ? "var(--v-green)" : "var(--v-border-strong)", marginBottom: 28 }} />}
                  </div>))}
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 10 }}>
                {[
                  ["Origem", `${ROTULO_ORIGEM[aberta.origem] ?? aberta.origem}${aberta.purchase_order_code ? ` · pedido ${aberta.purchase_order_number ?? aberta.purchase_order_code}` : ""}${aberta.os_numero ? ` · OS ${aberta.os_numero}` : ""}${aberta.origem_numero ? ` · da reclamação ${aberta.origem_numero}` : ""}`],
                  ["O que exigimos", aberta.exigencia ? ROTULO_EXIGENCIA[aberta.exigencia] ?? aberta.exigencia : "—"],
                  ["Reclamado", brl(aberta.valor_reclamado)],
                  ["Recuperado", `${brl(aberta.valor_recuperado)}${aberta.forma ? ` · ${ROTULO_FORMA[aberta.forma] ?? aberta.forma}` : ""}${aberta.documento ? ` · ${aberta.documento}` : ""}`],
                  ["Prazo de resposta", aberta.prazo_resposta ? dia(aberta.prazo_resposta) : "—"],
                  ...(aberta.capa_id ? [["CAPA ligada", `${aberta.capa_id} (VINS0500)`]] : []),
                ].map(([k, v]) => <div key={k} style={{ border: "1px solid var(--v-border)", borderRadius: 6, padding: "6px 10px", background: "var(--v-surface)" }}><div style={{ fontSize: 10.5, fontWeight: 700, textTransform: "uppercase", opacity: 0.65 }}>{k}</div><div style={{ fontWeight: 600 }}>{v}</div></div>)}
              </div>

              <div className="erp-fieldset"><div className="erp-fieldset-head">O que aconteceu</div><div className="erp-fieldset-body">
                <div className="erp-field erp-c12">{aberta.motivo}{aberta.resposta ? <><br /><strong>Resposta do fornecedor:</strong> {aberta.resposta}</> : null}</div>
                {(aberta.divergencias?.length ?? 0) > 0 && <div className="erp-field erp-c12" style={{ overflowX: "auto" }}>
                  <table className="erp-grid"><thead><tr><th>Item</th><th>Tipo</th><th className="num">Esperado</th><th className="num">Encontrado</th><th className="num">Reclamado</th><th className="num">Preço</th><th className="num">Valor</th><th>Lote</th></tr></thead>
                    <tbody>{aberta.divergencias!.map((d) => <tr key={d.id}><td>{d.item_code}{d.item_nome ? ` · ${d.item_nome}` : ""}</td><td>{rotuloDivergencia(d.tipo)}</td><td className="num">{qtd(d.esperado)}</td><td className="num">{qtd(d.encontrado)}</td>
                      <td className="num">{qtd(d.quantidade)} {d.unidade ?? ""}</td><td className="num">{brl(d.preco_unitario)}</td><td className="num">{brl(d.valor)}</td><td>{d.lote || "—"}</td></tr>)}</tbody></table>
                </div>}
              </div></div>

              {aberta.origem === "TRANSPORTE" && aberta.origem_recuperacao_id && <div className="erp-field-hint" style={{ padding: "0 2px" }}>
                Avaria no transporte cobrada da transportadora, depois que o fornecedor recusou a <button type="button" className="erp-btn erp-btn-sm" onClick={() => abrirPorId(aberta.origem_recuperacao_id!)}>reclamação {aberta.origem_numero}</button>. Sem pedido de compra dela: o ressarcimento vira crédito a receber da transportadora.</div>}

              {aTratar(aberta) && <TratarRecusa r={aberta} busy={busy} onTratar={tratar} />}

              {(aberta.tratativas?.length ?? 0) > 0 && <div className="erp-fieldset" id="rec-tratativas"><div className="erp-fieldset-head">Tratamento da recusa</div><div className="erp-fieldset-body">
                <div className="erp-field erp-c12" style={{ overflowX: "auto" }}>
                  <table className="erp-grid"><thead><tr><th>Quando</th><th>Decisão</th><th>Justificativa</th><th>O fornecedor tinha respondido</th><th>Resultado</th></tr></thead>
                    <tbody>{aberta.tratativas!.map((t) => <tr key={t.id}>
                      <td>{dia(t.em)}</td>
                      <td>{ROTULO_TRATAMENTO[t.tipo] ?? t.tipo}{t.causa ? ` · ${CAUSAS_DA_RAZAO[t.causa] ?? t.causa}` : ""}</td>
                      <td>{t.texto}</td><td>{t.resposta_anterior || "—"}</td>
                      <td>{t.tipo === "CONTESTACAO" ? `novo prazo ${dia(t.prazo)}` : t.reclamacao_gerada ? <button type="button" className="erp-btn erp-btn-sm" onClick={() => abrirPorId(t.reclamacao_gerada!)}>Abrir a reclamação da transportadora</button>
                        : t.valor !== undefined && t.valor !== null ? `prejuízo ${brl(t.valor)}` : t.tipo === "FORNECEDOR_COM_RAZAO" ? "fora do IQF do fornecedor" : "—"}</td>
                    </tr>)}</tbody></table>
                </div>
              </div></div>}

              {(aberta.abatimentos?.length ?? 0) > 0 && <div className="erp-fieldset"><div className="erp-fieldset-head">No financeiro</div><div className="erp-fieldset-body">
                <div className="erp-field erp-c12" style={{ overflowX: "auto" }} id="rec-abatimentos">
                  <table className="erp-grid"><thead><tr><th>O que aconteceu</th><th>Documento</th><th>Vencimento</th><th className="num">Valor</th></tr></thead>
                    <tbody>{aberta.abatimentos!.map((a, k) => <tr key={k}>
                      <td>{a.tipo === "TITULO" ? (a.quitou_titulo ? "Abateu e quitou o título a pagar" : "Abateu do título a pagar") : a.tipo === "CREDITO" ? "Crédito a receber do fornecedor" : a.tipo === "DEVOLUCAO" ? "Devolução de compra cobriu o material" : "Devolução de compra sem novo abatimento (já ressarcido)"}</td>
                      <td>{a.documento || "—"}</td><td>{a.vencimento ? dia(a.vencimento) : "—"}</td><td className="num">{brl(a.valor)}</td></tr>)}</tbody></table>
                </div>
              </div></div>}

              <div className="erp-fieldset"><div className="erp-fieldset-head">Provas <span style={{ fontWeight: 400, opacity: 0.65 }}>— as fotos da conferência entram sozinhas; as fotos JPEG e PNG vão no PDF</span></div><div className="erp-fieldset-body">
                <div className="erp-field erp-c12" style={{ display: "flex", flexDirection: "row", gap: 10, flexWrap: "wrap" }}>
                  {(aberta.provas ?? []).length === 0 && <span className="erp-field-hint">Nenhuma prova ainda.</span>}
                  {(aberta.provas ?? []).map((p) => (
                    <div key={`${p.origem}-${p.arquivo_id}`} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 2, width: 136, fontSize: 11 }}>
                      <Miniatura id={aberta.id} prova={p} onAbrir={() => verProva(p)} />
                      <span style={{ textAlign: "center" }}>{p.legenda || p.nome}</span>
                      <span style={{ opacity: 0.6 }}>{p.origem === "CONFERENCIA" ? "da conferência" : "juntada aqui"}</span>
                      {!final && p.origem !== "CONFERENCIA" && p.id ? <button type="button" className="erp-btn erp-btn-sm" disabled={busy} onClick={() => tirar(p)}>Tirar</button> : null}
                    </div>))}
                </div>
                {!final && <>
                  <div className="erp-field erp-c5"><label className="erp-label" htmlFor="rec-prova">Juntar foto ou documento</label>
                    <input id="rec-prova" key={prova.chave} className="erp-input" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={(e) => setProva((x) => ({ ...x, arquivo: e.target.files?.[0] }))} /></div>
                  <div className="erp-field erp-c5"><label className="erp-label">Legenda</label><input className="erp-input" maxLength={200} value={prova.legenda} placeholder="ex.: caixa amassada na descarga" onChange={(e) => setProva((x) => ({ ...x, legenda: e.target.value }))} /></div>
                  <div className="erp-field erp-c2" style={{ justifyContent: "flex-end" }}><button className="erp-btn" disabled={busy || !prova.arquivo} onClick={juntar}>{prova.progresso || "Juntar"}</button></div>
                </>}
              </div></div>

              {!final && <div className="erp-fieldset"><div className="erp-fieldset-head">Resposta do fornecedor</div><div className="erp-fieldset-body">
                <div className="erp-field erp-c12"><label className="erp-label">O que o fornecedor respondeu</label><input className="erp-input" id="rec-resposta" value={acao.resposta} placeholder="Obrigatório para registrar a recusa" onChange={(e) => setAcao((a) => ({ ...a, resposta: e.target.value }))} /></div>
                <div className="erp-field erp-c3"><label className="erp-label">Forma do ressarcimento</label>
                  <select className="erp-input" id="rec-forma" value={acao.forma} onChange={(e) => setAcao((a) => ({ ...a, forma: e.target.value }))}>{FORMAS_DO_RESSARCIMENTO.map((k) => <option key={k} value={k}>{ROTULO_FORMA[k]}</option>)}</select></div>
                <div className="erp-field erp-c2"><label className="erp-label">{reposicao ? "Valor (opcional)" : "Valor recuperado"}</label><input className="erp-input" id="rec-valor" inputMode="decimal" value={acao.valor} onChange={(e) => setAcao((a) => ({ ...a, valor: e.target.value }))} /></div>
                <div className="erp-field erp-c4"><label className="erp-label">Documento</label><input className="erp-input" id="rec-documento" value={acao.documento} onChange={(e) => setAcao((a) => ({ ...a, documento: e.target.value }))} placeholder={reposicao ? "Ex.: NF de reposição 8812" : "Ex.: NC 5521"} /></div>
                <div className="erp-field erp-c3"><label className="erp-label">Data</label><input className="erp-input" type="date" value={acao.data} onChange={(e) => setAcao((a) => ({ ...a, data: e.target.value }))} /></div>
                {(acao.forma === "NOTA_CREDITO" || acao.forma === "DEBITO") && <div className="erp-field erp-c12 erp-field-hint">{aberta.purchase_order_code ? "O valor abate o título a pagar em aberto deste pedido; o que não couber (título já pago) vira crédito a receber do fornecedor." : "Sem pedido ligado, o valor vira crédito a receber do fornecedor."}</div>}
                {coberto > 0 && <div className="erp-field erp-c12 erp-field-hint">A devolução de compra já cobriu {brl(coberto)} desta reclamação: o ressarcimento vai até {brl(Math.max(Number(aberta.valor_reclamado) - coberto, 0))}. A devolução do restante quita a reclamação sozinha.</div>}
                {acao.forma === "DESCONTO" && <div className="erp-field erp-c12 erp-field-hint">Desconto em compra futura: negocie no próximo pedido — não mexe no contas a pagar.</div>}
                {reposicao && <div className="erp-field erp-c12 erp-field-hint">Na troca, o fornecedor repõe o material: o valor pode ficar em zero. Receba a reposição pelo pedido na conferência da chegada.</div>}
                <div className="erp-field erp-c12" style={{ display: "flex", flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
                  {aberta.situacao === "RECLAMADA" && <button className="erp-btn" disabled={busy} onClick={() => mudar("ACEITA", "Fornecedor aceitou a reclamação.")}>Fornecedor aceitou</button>}
                  <button className="erp-btn erp-btn-primary" id="rec-recuperar" disabled={busy || (!acao.valor && !reposicao)} onClick={() => mudar("RECUPERADA", "Ressarcimento registrado.")}>{reposicao ? "Registrar a troca" : "Registrar ressarcimento"}</button>
                  <button className="erp-btn erp-btn-danger" disabled={busy || !acao.resposta.trim()} onClick={() => mudar("RECUSADA", "Recusa do fornecedor registrada.")}>Fornecedor recusou</button>
                </div>
              </div></div>}
            </>}
          </div></section>
        </div>}
      </div>
      <footer className="erp-statusbar">
        <div className="erp-status-item">Reclamações: <strong>{todas.length}</strong></div>
        <div className="erp-status-item">Em aberto: <strong>{emAberto.length}</strong></div>
        <div className="erp-status-item">Reclamado em aberto: <strong>{brl(soma(emAberto, "valor_reclamado"))}</strong></div>
        <div className="erp-status-spacer" />
        <div className="erp-status-brand">VentureERP</div>
      </footer>
    </div>
  );
}

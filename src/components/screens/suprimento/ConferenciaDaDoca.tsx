import { useEffect, useMemo, useState } from "react";
import { LookupField } from "@/components/ui/LookupField";
import { type LookupLoader, loadItems, loadWarehouses } from "@/services/lookups";
import {
  ROTULO_CHEGADA, SITUACAO_DO_PEDIDO, conferirRecebimento, getOrderDetail, linhasParaConferir, listPedidosParaConferir,
  type ChegadaDoPedido, type OrigemDoAlmoxarifado, type PedidoParaConferir,
  type ArquivoDaConferencia, type ConferenciaDaLinha, type LinhaParaConferir, type PurchaseOrderDTO, type PurchaseOrderItemDTO,
  type ResultadoDaConferencia, type TipoArquivoDaConferencia,
} from "@/services/purchaseOrderService";
import { ROTULO_AVISO, getExigeConferenciaAntesDaNota, getReceivingNotice, listReceivingNotices, setExigeConferenciaAntesDaNota, type NoticeStatus, type ReceivingNotice } from "@/services/procurementService";
import { ROTULO_EXIGENCIA, abrirReclamacaoDaDoca, pdfDaReclamacao, type Recuperacao } from "@/services/posVendaService";
import { enviarArquivo } from "@/services/arquivosService";
import { downloadBlob } from "@/services/fileDownload";
import { errMessage } from "@/services/fiscalShared";
import { enumLabel } from "@/utils/enumLabels";
import { useAuthStore } from "@/store/authStore";

/*
 * Conferência da doca (VAVR0200). O conferente escolhe o PEDIDO — o fornecedor
 * vem dele — e anota ao lado de cada linha o que chegou, o que veio avariado
 * ou errado, com fotos e o laudo do fornecedor. Ao confirmar, numa transação:
 *  - o que está bom entra no estoque pelo pedido (ou, se a nota de entrada
 *    chegou antes, confirma o que a nota já lançou);
 *  - falta, excesso, avaria e item errado viram divergências do IQF; o que a
 *    nota lançou e não chegou bom sai do estoque.
 * Das divergências nasce a reclamação ao fornecedor (VATC0320), com as fotos e
 * um PDF para enviar exigindo troca, devolução ou abatimento.
 */

type Arq = ArquivoDaConferencia & { nome: string };
type Linha = {
  esperado: string; chegou: string; avariado: string; errado: boolean; almox?: number; lote: string; validade: string;
  corrida: string; certificado: string; checklist: boolean; obs: string; arquivos: Arq[]; tipoArq: TipoArquivoDaConferencia;
};
type Feedback = { type: "success" | "error" | "info" | "warn"; message: string } | null;
type Sit = { saldo: number; pelaNota: number; almox?: number; origemAlmox?: OrigemDoAlmoxarifado; nomeAlmox?: string };
const ORIGEM_ALMOX: Record<OrigemDoAlmoxarifado, string> = {
  PEDIDO: "do pedido de compra", ITEM_RECEBIMENTO: "do cadastro do item (recebimento)", ITEM_ESTOQUE: "do cadastro do item (estoque)",
};
const COR_CHEGADA: Record<ChegadaDoPedido, string> = {
  PORTARIA: "erp-badge-green", NOTA_LANCADA: "erp-badge-amber", NFE_EMITIDA: "erp-badge-blue", ATRASADO: "erp-badge-red", PREVISTO: "",
};
const hora = (iso?: string) => (iso ? new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "");
const detalheChegada = (p: PedidoParaConferir) =>
  p.arrival === "PORTARIA" ? `chegou ${hora(p.arrived_at)}` : p.arrival === "NFE_EMITIDA" && p.supplier_nfe_number ? `NF-e ${p.supplier_nfe_number}` : "";
/** O esperado da linha pelo aviso: o que o fornecedor anunciou e ainda não chegou. */
function esperadoPeloAviso(n: ReceivingNotice | undefined, i: PurchaseOrderItemDTO, falta: number): number {
  if (!n) return falta;
  // Aviso sem linhas (só agenda a chegada): o esperado continua sendo o que falta do pedido.
  if (!n.items?.length) return falta;
  const it = n.items.find((x) => x.purchase_order_item_code === i.code);
  return it ? Math.min(falta, Math.max(0, it.expected_qty - (it.received_qty ?? 0))) : 0;
}

const num = (v?: number) => (v ?? 0).toLocaleString("pt-BR", { maximumFractionDigits: 4 });
const dia = (s?: string) => (s ? s.slice(0, 10).split("-").reverse().join("/") : "—");
const virgula = (v: number) => String(Number(v.toFixed(6))).replace(".", ",");
// "1.234,5" e "10,5" (vírgula decimal) ou "10.5" (ponto decimal, sem vírgula).
const lerQtd = (s: string): number | null => {
  const t = s.trim();
  if (!t) return null;
  const v = Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t);
  return Number.isFinite(v) ? v : NaN;
};
const novaChave = (): string => crypto.randomUUID();
const ACEITOS = "image/jpeg,image/png,image/webp,application/pdf";
const ROTULO_ARQ: Record<TipoArquivoDaConferencia, string> = { FOTO: "Foto", LAUDO: "Laudo do fornecedor", DOCUMENTO: "Documento" };
const NOVA = (i: PurchaseOrderItemDTO, esperado: number, almox?: number): Linha => ({
  esperado: virgula(esperado), chegou: "", avariado: "", errado: false, almox: almox ?? i.warehouse_id, lote: "", validade: "",
  corrida: "", certificado: "", checklist: false, obs: "", arquivos: [], tipoArq: "FOTO",
});

/** O mesmo cálculo do servidor, para o conferente ver o efeito antes de confirmar. */
function previa(l: Linha, s: Sit): { texto: string; alerta: boolean } {
  const chegou = lerQtd(l.chegou), avariado = lerQtd(l.avariado) ?? 0, esperado = lerQtd(l.esperado) ?? 0;
  if (chegou === null && !l.errado) return { texto: "não conferida", alerta: false };
  if (Number.isNaN(chegou) || Number.isNaN(avariado) || Number.isNaN(esperado)) return { texto: "quantidade inválida", alerta: true };
  if (esperado > s.saldo + s.pelaNota + 1e-9) return { texto: `esperado passa do que falta (${num(s.saldo + s.pelaNota)})`, alerta: true };
  const c = chegou ?? 0;
  if (avariado > c) return { texto: "avariado maior que o que chegou", alerta: true };
  const daNota = Math.min(s.pelaNota, esperado);
  const bom = l.errado ? 0 : c - avariado;
  const confirma = Math.min(bom, s.pelaNota), entra = Math.min(bom - confirma, s.saldo), sobra = bom - confirma - entra, retira = daNota - confirma;
  const partes: string[] = [];
  if (l.errado) partes.push("item errado: nada entra");
  if (confirma > 0) partes.push(`confirma ${num(confirma)} da nota`);
  if (entra > 0) partes.push(`entram ${num(entra)}`);
  if (!l.errado && confirma <= 0 && entra <= 0) partes.push("nada entra");
  if (avariado > 0 && !l.errado) partes.push(`avaria de ${num(avariado)}`);
  if (sobra > 1e-9) partes.push(`excesso de ${num(sobra)} volta`);
  if (!l.errado && c < esperado) partes.push(`falta de ${num(esperado - c)}`);
  if (retira > 1e-9) partes.push(`saem ${num(retira)} do estoque (a nota lançou)`);
  return { texto: partes.join("; "), alerta: l.errado || partes.length > 1 };
}

export function ConferenciaDaDoca({ aoConcluir }: { aoConcluir?: () => void }): JSX.Element {
  const isAdmin = useAuthStore((s) => s.user?.role?.toUpperCase() === "ADMIN");
  const [pedidoCode, setPedidoCode] = useState<number | undefined>();
  const [pedido, setPedido] = useState<PurchaseOrderDTO | null>(null);
  const [fornecedorNome, setFornecedorNome] = useState("");
  const [situacao, setSituacao] = useState<Record<number, Sit>>({});
  const [avisos, setAvisos] = useState<ReceivingNotice[]>([]);
  const [aviso, setAviso] = useState<number | undefined>();
  const [linhas, setLinhas] = useState<Record<number, Linha>>({});
  const [obs, setObs] = useState("");
  const [chave, setChave] = useState(novaChave);
  const [semFoto, setSemFoto] = useState<Set<number>>(new Set());
  const [nomeItem, setNomeItem] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [enviando, setEnviando] = useState("");
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [resultado, setResultado] = useState<ResultadoDaConferencia | null>(null);
  const [exigeDoca, setExigeDoca] = useState<boolean | null>(null);
  const [rec, setRec] = useState({ exigencia: "TROCA", prazo: "5", motivo: "" });
  const [reclamacao, setReclamacao] = useState<Recuperacao | null>(null);
  const [versaoLista, setVersaoLista] = useState(0);
  const [fila, setFila] = useState<PedidoParaConferir[]>([]);

  // A lista vem do servidor: pedidos aprovados com saldo a chegar OU com o que a nota lançou e ninguém conferiu.
  const loaderPedidos = useMemo<LookupLoader>(() => async () => (await listPedidosParaConferir()).map((p) => ({
    code: p.code,
    displayCode: p.order_number || p.code,
    label: `Pedido ${p.order_number || p.code} — ${p.supplier_name || `fornecedor ${p.supplier_code}`}`,
    search: `${p.supplier_code} ${p.supplier_name}`,
    sub: `${ROTULO_CHEGADA[p.arrival].toUpperCase()}${detalheChegada(p) ? ` (${detalheChegada(p)})` : ""} · ${SITUACAO_DO_PEDIDO[p.status] ?? enumLabel(p.status)} · emitido ${dia(p.emission_date)} · entrega ${dia(p.delivery_date)}`,
  })), [versaoLista]); // eslint-disable-line react-hooks/exhaustive-deps
  // A fila da doca: o que já chegou (ou foi faturado) primeiro.
  useEffect(() => { void listPedidosParaConferir().then(setFila).catch(() => setFila([])); }, [versaoLista]);
  const chegaram = fila.filter((p) => p.arrival !== "PREVISTO" && p.arrival !== "ATRASADO");
  const contagem = (c: ChegadaDoPedido) => fila.filter((p) => p.arrival === c).length;

  useEffect(() => { void loadItems().then((l) => setNomeItem(Object.fromEntries(l.map((o) => [String(o.code), o.label])))).catch(() => undefined); }, []);
  useEffect(() => { void getExigeConferenciaAntesDaNota().then(setExigeDoca).catch(() => setExigeDoca(null)); }, []);

  const sitDe = (i: PurchaseOrderItemDTO): Sit => situacao[i.code!] ?? { saldo: 0, pelaNota: 0 };
  const abertas = useMemo(() => (pedido?.items ?? []).filter((i) => i.code && situacao[i.code] && (situacao[i.code].saldo > 0 || situacao[i.code].pelaNota > 0)), [pedido, situacao]);

  async function carregarPedido(code: number) {
    const [p, sit, todos, lista] = await Promise.all([getOrderDetail(code), linhasParaConferir(code), listReceivingNotices(), listPedidosParaConferir()]);
    const s: Record<number, Sit> = Object.fromEntries(sit.map((x: LinhaParaConferir) => [x.linha, { saldo: x.saldo, pelaNota: x.pelaNota, almox: x.almox, origemAlmox: x.origemAlmox, nomeAlmox: x.nomeAlmox }]));
    setPedido(p); setSituacao(s);
    setFornecedorNome(lista.find((x) => x.code === code)?.supplier_name ?? "");
    setFila(lista);
    // A lista de avisos vem sem as linhas: o esperado de cada linha sai do detalhe do aviso.
    // Aviso da NF-e de mais de um pedido vem sem pedido no cabeçalho: vale se tiver linha deste pedido.
    const linhasDoPedido = new Set((p.items ?? []).map((i) => i.code));
    const candidatos = todos.filter((n) => n.status !== "RELEASED" && n.status !== "CANCELLED"
      && (n.purchase_order_code === code || (!n.purchase_order_code && n.supplier_code != null && n.supplier_code === p.supplier_code)));
    const abertos = (await Promise.all(candidatos.map((n) => (n.id ? getReceivingNotice(n.id).catch(() => n) : Promise.resolve(n)))))
      .filter((n) => n.purchase_order_code === code || (n.items ?? []).some((it) => linhasDoPedido.has(it.purchase_order_item_code)));
    setAvisos(abertos);
    // O aviso que a portaria marcou como "chegou" já vem escolhido: é esta entrega.
    const chegou = abertos.filter((n) => n.status === "ARRIVED" || n.status === "IN_CONFERENCE");
    const auto = chegou.length === 1 ? chegou[0] : undefined;
    setAviso(auto?.id);
    setLinhas(Object.fromEntries((p.items ?? []).filter((i) => i.code && s[i.code]).map((i) => [i.code!,
      NOVA(i, esperadoPeloAviso(auto, i, s[i.code!].saldo + s[i.code!].pelaNota), s[i.code!].almox)])));
    setSemFoto(new Set());
    setChave(novaChave());
  }
  async function abrirPedido(code?: number) {
    setPedidoCode(code); setPedido(null); setSituacao({}); setAvisos([]); setAviso(undefined); setLinhas({}); setResultado(null); setReclamacao(null); setFeedback(null); setFornecedorNome("");
    if (!code) return;
    setBusy(true);
    try { await carregarPedido(code); } catch (e) { setFeedback({ type: "error", message: errMessage(e) }); } finally { setBusy(false); }
  }

  function escolherAviso(id?: number) {
    setAviso(id);
    const n = avisos.find((a) => a.id === id);
    // Com aviso, o esperado de cada linha é o que o fornecedor anunciou (e ainda não chegou).
    setLinhas((atual) => {
      const novo = { ...atual };
      for (const i of abertas) {
        const s = sitDe(i);
        const esperado = esperadoPeloAviso(n, i, s.saldo + s.pelaNota);
        novo[i.code!] = { ...(novo[i.code!] ?? NOVA(i, esperado, s.almox)), esperado: virgula(esperado) };
      }
      return novo;
    });
  }

  const setL = (code: number, patch: Partial<Linha>) => setLinhas((p) => ({ ...p, [code]: { ...p[code], ...patch } }));
  const chegouTudo = () => setLinhas((p) => Object.fromEntries(Object.entries(p).map(([k, l]) => [k, { ...l, chegou: l.esperado }])));

  // As fotos sobem na hora (em partes, retomando se a rede cair); a conferência só leva o identificador.
  async function anexar(code: number, files: FileList | null) {
    if (!files?.length) return;
    const tipo = linhas[code]?.tipoArq ?? "FOTO";
    setFeedback(null);
    try {
      for (const f of Array.from(files)) {
        if (f.size > 25 * 1024 * 1024) throw new Error(`${f.name}: o arquivo passa de 25 MB.`);
        const a = await enviarArquivo(f, (p) => setEnviando(`Enviando ${f.name}… ${Math.round((p.enviado / Math.max(p.total, 1)) * 100)}%`));
        setLinhas((p) => ({ ...p, [code]: { ...p[code], arquivos: [...p[code].arquivos, { arquivo_id: a.id, tipo, nome: f.name }] } }));
      }
    } catch (e) { setFeedback({ type: "error", message: errMessage(e) }); } finally { setEnviando(""); }
  }
  const tirarArquivo = (code: number, id: string) => setLinhas((p) => ({ ...p, [code]: { ...p[code], arquivos: p[code].arquivos.filter((a) => a.arquivo_id !== id) } }));

  async function confirmar() {
    if (!pedido?.code || enviando) return;
    const enviar: ConferenciaDaLinha[] = [];
    for (const i of abertas) {
      const l = linhas[i.code!];
      if (!l) continue;
      const nome = nomeItem[i.item_code] ?? i.item_code;
      const chegou = lerQtd(l.chegou);
      if (chegou === null && !l.errado) {
        if (l.arquivos.length) { setFeedback({ type: "error", message: `O item ${nome} tem arquivo anexado mas não foi conferido: anote o que chegou.` }); return; }
        continue;
      }
      const esperado = lerQtd(l.esperado) ?? 0, avariado = lerQtd(l.avariado) ?? 0;
      if ([chegou ?? 0, esperado, avariado].some((v) => Number.isNaN(v) || v < 0)) { setFeedback({ type: "error", message: `Quantidade inválida no item ${nome}.` }); return; }
      const s = sitDe(i);
      if (esperado > s.saldo + s.pelaNota + 1e-9) { setFeedback({ type: "error", message: `Item ${nome}: o esperado passa do que falta chegar e conferir (${num(s.saldo + s.pelaNota)}).` }); return; }
      if (avariado > (chegou ?? 0)) { setFeedback({ type: "error", message: `Item ${nome}: o avariado passa do que chegou.` }); return; }
      if (!l.almox && !l.errado) { setFeedback({ type: "error", message: `Escolha o almoxarifado do item ${nome}.` }); return; }
      // Avaria sem foto: avisa uma vez (a foto é a prova da reclamação); confirmar de novo segue sem ela.
      if ((avariado > 0 || l.errado) && !l.arquivos.some((a) => a.tipo === "FOTO") && !semFoto.has(i.code!)) {
        setSemFoto((p) => new Set(p).add(i.code!));
        setFeedback({ type: "warn", message: `Item ${nome}: ${l.errado ? "item errado" : "avaria"} sem foto. A foto é a prova na reclamação ao fornecedor — anexe antes de confirmar, ou confirme de novo para seguir sem ela.` });
        return;
      }
      enviar.push({
        purchase_order_item_code: i.code!, expected_qty: esperado, arrived_qty: chegou ?? 0, damaged_qty: avariado, wrong_item: l.errado || undefined,
        warehouse_id: l.almox ?? 0, lot: l.lote.trim() || undefined, expiration_date: l.validade || undefined,
        heat_number: l.corrida.trim() || undefined, certificate: l.certificado.trim() || undefined, checklist_confirmed: l.checklist || undefined, notes: l.obs.trim() || undefined,
        files: l.arquivos.length ? l.arquivos.map(({ arquivo_id, tipo, legenda }) => ({ arquivo_id, tipo, legenda })) : undefined,
      });
    }
    if (enviar.length === 0) { setFeedback({ type: "error", message: "Anote o que chegou em ao menos uma linha (0 quando não chegou nada do esperado)." }); return; }
    setBusy(true); setFeedback(null);
    try {
      const r = await conferirRecebimento(pedido.code, enviar, aviso, obs.trim() || undefined, chave);
      const partes = [
        r.entradas ? `${r.entradas} entrada(s) no estoque` : "",
        r.confirmadas.length ? `${r.confirmadas.length} linha(s) da nota confirmada(s)` : "",
        r.retiradas.length ? `${r.retiradas.length} linha(s) da nota com material retirado do estoque` : "",
        r.divergencias.length ? `${r.divergencias.length} divergência(s) registrada(s) para o IQF` : "sem divergências",
      ].filter(Boolean);
      setFeedback({ type: r.divergencias.length || r.avisos.length ? "warn" : "success", message: `Conferência ${r.conferencia} gravada: ${partes.join("; ")}.${r.avisos.length ? ` Atenção: ${r.avisos.join(" · ")}` : ""}` });
      setObs(""); setReclamacao(null);
      await carregarPedido(pedido.code);
      setResultado(r);
      setRec({ exigencia: r.divergencias.some((d) => d.tipo === "DAMAGE" || d.tipo === "WRONG_ITEM") ? "TROCA" : "ABATIMENTO", prazo: "5", motivo: "" });
      setVersaoLista((n) => n + 1);
      aoConcluir?.();
    } catch (e) {
      const m = errMessage(e);
      // A mesma chave já gravou (clique duplo, rede caiu depois de gravar): recarrega o pedido e não grava de novo.
      if (/já foi gravada/i.test(m)) await carregarPedido(pedido.code).catch(() => undefined);
      setFeedback({ type: "error", message: m });
    } finally { setBusy(false); }
  }

  const reclamaveis = (resultado?.divergencias ?? []).filter((d) => d.id);
  async function reclamar() {
    if (!reclamaveis.length) return;
    const prazo = Number(rec.prazo);
    if (!Number.isInteger(prazo) || prazo < 1 || prazo > 60) { setFeedback({ type: "error", message: "O prazo de resposta vai de 1 a 60 dias úteis." }); return; }
    setBusy(true); setFeedback(null);
    try {
      const r = await abrirReclamacaoDaDoca({ divergence_ids: reclamaveis.map((d) => d.id), exigencia: rec.exigencia, motivo: rec.motivo.trim() || undefined, prazo_dias: prazo });
      setReclamacao(r);
      setFeedback({ type: "success", message: `Reclamação ${r.numero} aberta para o fornecedor, com as fotos da conferência. Gere o PDF e envie; o acompanhamento fica na VATC0320.` });
    } catch (e) { setFeedback({ type: "error", message: errMessage(e) }); } finally { setBusy(false); }
  }
  async function baixarPdf() {
    if (!reclamacao) return;
    setBusy(true);
    try { downloadBlob(await pdfDaReclamacao(reclamacao.id), `reclamacao-${reclamacao.numero}.pdf`); }
    catch (e) { setFeedback({ type: "error", message: errMessage(e) }); } finally { setBusy(false); }
  }
  async function mudarRegra(v: boolean) {
    setBusy(true);
    try {
      await setExigeConferenciaAntesDaNota(v); setExigeDoca(v);
      setFeedback({ type: "success", message: v ? "Agora a nota de entrada de pedido só é aprovada depois da conferência da chegada." : "A nota de entrada pode ser aprovada antes da conferência; o recebimento confere depois." });
    } catch (e) { setFeedback({ type: "error", message: errMessage(e) }); } finally { setBusy(false); }
  }

  const un = (i: PurchaseOrderItemDTO) => i.purchase_uom || "";
  const temNota = abertas.some((i) => sitDe(i).pelaNota > 0);
  return (
    <>
      <div className="erp-feedback info" style={{ marginBottom: 8 }}>
        <strong>Conferir a chegada.</strong> Escolha o pedido — o fornecedor vem dele —, anote ao lado de cada linha o que chegou (e o que veio avariado ou errado), anexe as fotos e o laudo e confirme.
        O que está bom entra no estoque pelo pedido; se a nota de entrada chegou antes, a conferência confirma o que ela lançou, e o que não chegou bom sai do estoque.
        Falta, excesso, avaria e item errado ficam registrados como divergência, contam no IQF do fornecedor (VAVF0300) e podem virar uma reclamação ao fornecedor.
        {exigeDoca !== null && <><br /><span>Regra desta empresa: {exigeDoca ? <strong>a nota de entrada só é aprovada depois desta conferência.</strong> : "a nota de entrada pode vir antes; o recebimento confere depois."}</span>
          {isAdmin && <label className="erp-check" style={{ marginLeft: 12, display: "inline-flex" }}><input type="checkbox" checked={exigeDoca} disabled={busy} onChange={(e) => void mudarRegra(e.target.checked)} />Exigir a conferência antes de aprovar a nota</label>}</>}
      </div>
      {feedback && <div className={`erp-feedback ${feedback.type}`}>{feedback.message}</div>}

      {!pedido && <div className="erp-fieldset"><div className="erp-fieldset-head">Fila do recebimento <span style={{ fontWeight: 400, opacity: 0.65 }}>— como o sistema sabe que chegou</span></div><div className="erp-fieldset-body">
        <div className="erp-field erp-c12" style={{ display: "flex", flexDirection: "row", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          {(["PORTARIA", "NOTA_LANCADA", "NFE_EMITIDA", "ATRASADO", "PREVISTO"] as ChegadaDoPedido[]).map((c) => (
            <span key={c} className={`erp-badge ${COR_CHEGADA[c]}`} title={c === "PORTARIA" ? "A chegada foi registrada no aviso de recebimento" : c === "NOTA_LANCADA" ? "A nota de entrada lançou o material e o recebimento ainda não conferiu" : c === "NFE_EMITIDA" ? "O fornecedor emitiu a NF-e (recebida da SEFAZ) e ela ainda não foi lançada: o material está a caminho" : c === "ATRASADO" ? "A data prometida já passou" : "Aguardando a data prometida"}>{ROTULO_CHEGADA[c]}: {contagem(c)}</span>))}
        </div>
        {chegaram.length > 0 ? <div className="erp-field erp-c12"><div className="erp-grid-wrap"><table className="erp-grid">
          <thead><tr><th>Sinal</th><th>Pedido</th><th>Fornecedor</th><th>Detalhe</th><th>Entrega prevista</th><th /></tr></thead>
          <tbody>{chegaram.slice(0, 10).map((p) => <tr key={p.code}>
            <td><span className={`erp-badge ${COR_CHEGADA[p.arrival]}`}>{ROTULO_CHEGADA[p.arrival]}</span></td>
            <td>{p.order_number || p.code}</td><td>{p.supplier_name || p.supplier_code}</td><td>{detalheChegada(p) || "—"}</td><td>{dia(p.delivery_date)}</td>
            <td><button type="button" className="erp-btn erp-btn-sm erp-btn-primary" disabled={busy} onClick={() => void abrirPedido(p.code)}>Conferir</button></td>
          </tr>)}</tbody></table></div></div>
          : <div className="erp-field erp-c12"><span className="erp-field-hint">Nada marcado como chegado. A chegada é registrada no aviso (aba Avisos e divergências, “Registrar chegada”); a nota lançada e a NF-e emitida pelo fornecedor também aparecem aqui. Você ainda pode conferir qualquer pedido pela lista abaixo.</span></div>}
      </div></div>}

      <div className="erp-fieldset"><div className="erp-fieldset-head">Pedido que chegou</div><div className="erp-fieldset-body">
        <div className="erp-field erp-c5"><label className="erp-label erp-req">Pedido de compra</label>
          <LookupField value={pedidoCode} loader={loaderPedidos} entityLabel="pedido de compra" placeholder="Número do pedido ou nome do fornecedor" clearable allowManualCode={false}
            vazio="Nenhum pedido aprovado aguardando material ou conferência. Aprove o pedido na VPDC0200." onChange={(c) => void abrirPedido(c ? Number(c) : undefined)} /></div>
        <div className="erp-field erp-c4"><label className="erp-label">Fornecedor</label>
          <input className="erp-input" readOnly tabIndex={-1} value={pedido ? `${pedido.supplier_code ?? ""} — ${fornecedorNome}` : ""} placeholder="vem do pedido" title="O fornecedor é o do pedido; não se troca aqui." /></div>
        <div className="erp-field erp-c3"><label className="erp-label">Aviso de chegada (opcional)</label>
          <select className="erp-input" value={aviso ?? ""} disabled={!pedido || avisos.length === 0} onChange={(e) => escolherAviso(e.target.value ? Number(e.target.value) : undefined)}>
            <option value="">{avisos.length ? "Sem aviso" : "Nenhum aviso aberto"}</option>
            {avisos.map((n) => <option key={n.id} value={n.id}>Aviso {n.notice_number ?? n.id} — {ROTULO_AVISO[(n.status ?? "SCHEDULED") as NoticeStatus] ?? enumLabel(n.status ?? "")}{n.invoice_number ? ` · NF ${n.invoice_number}` : ""}</option>)}
          </select>
          <span className="erp-field-hint">{aviso && avisos.find((n) => n.id === aviso && (n.status === "ARRIVED" || n.status === "IN_CONFERENCE")) ? "A chegada deste aviso foi registrada: o esperado vem do que o fornecedor anunciou." : "Com aviso, o esperado vem do que o fornecedor anunciou e o aviso fica conferido."}</span></div>
        {pedido && <div className="erp-field erp-c12"><span className="erp-field-hint">
          Pedido {pedido.order_number ?? pedido.code} · {SITUACAO_DO_PEDIDO[pedido.status ?? ""] ?? enumLabel(pedido.status ?? "")} · emitido em {dia(pedido.emission_date)} · entrega prevista {dia(pedido.delivery_date)} · {abertas.length} linha(s) a conferir
        </span></div>}
      </div></div>

      {pedido && abertas.length === 0 && <div className="erp-feedback info">Este pedido não tem nada a conferir: tudo já chegou e foi conferido.</div>}
      {pedido && temNota && <div className="erp-feedback warn">A nota de entrada deste pedido já foi lançada e parte do material ainda não foi conferida (coluna “Pela nota”). Confira o que chegou de verdade: o que não chegou bom sai do estoque e vira divergência.</div>}
      {pedido && abertas.length > 0 && <div className="erp-fieldset"><div className="erp-fieldset-head">Pedido × o que chegou <span style={{ fontWeight: 400, opacity: 0.65 }}>— quantidades na unidade de compra</span></div><div className="erp-fieldset-body"><div className="erp-field erp-c12">
        <div className="erp-grid-wrap"><table className="erp-grid">
          <thead><tr><th>Item</th><th className="num">Pedido</th><th className="num">Já recebido</th><th className="num" title="O que ainda falta chegar do pedido">Saldo</th>
            <th className="num" title="O que a nota de entrada lançou no estoque e o recebimento ainda não conferiu">Pela nota</th><th>Prometida</th>
            <th className="num" title="O que devia chegar nesta entrega. Chegar menos que isso é falta.">Esperado agora</th><th className="num">Chegou</th><th className="num">Avariado</th>
            <th title="Veio outro item no lugar deste">Item errado</th><th>Almoxarifado</th><th>Lote</th><th>Validade</th><th>Resultado</th></tr></thead>
          <tbody>{abertas.map((i) => {
            const s = sitDe(i);
            const l = linhas[i.code!] ?? NOVA(i, s.saldo + s.pelaNota, s.almox);
            const p = previa(l, s);
            return [
              <tr key={i.code}>
                <td>{i.item_code} — {nomeItem[i.item_code] ?? ""}{i.mask ? ` (${i.mask})` : ""}</td>
                <td className="num">{num(i.requested_qty)} {un(i)}</td>
                <td className="num">{num(i.received_qty)}</td>
                <td className="num" style={{ fontWeight: 600 }}>{num(s.saldo)}</td>
                <td className="num" style={{ fontWeight: s.pelaNota > 0 ? 600 : undefined, color: s.pelaNota > 0 ? "var(--erp-warn, #b7791f)" : undefined }}>{num(s.pelaNota)}</td>
                <td>{dia(i.promised_date || i.delivery_date)}</td>
                <td><input className="erp-input num" style={{ width: 80 }} inputMode="decimal" value={l.esperado} onChange={(e) => setL(i.code!, { esperado: e.target.value })} /></td>
                <td><input className="erp-input num" style={{ width: 80 }} inputMode="decimal" placeholder="—" value={l.chegou} onChange={(e) => setL(i.code!, { chegou: e.target.value })} /></td>
                <td><input className="erp-input num" style={{ width: 70 }} inputMode="decimal" placeholder="0" value={l.avariado} disabled={l.errado} onChange={(e) => setL(i.code!, { avariado: e.target.value })} /></td>
                <td style={{ textAlign: "center" }}><input type="checkbox" checked={l.errado} onChange={(e) => setL(i.code!, { errado: e.target.checked })} /></td>
                <td style={{ minWidth: 190 }}><LookupField value={l.almox} loader={loadWarehouses} entityLabel="almoxarifado" placeholder="Almoxarifado" disabled={l.errado} onChange={(c) => setL(i.code!, { almox: c ? Number(c) : undefined })} />
                  <span className="erp-field-hint" style={{ display: "block", fontSize: 11 }}>{l.errado ? "" : !l.almox ? "o cadastro do item não tem almoxarifado: escolha" : s.almox && l.almox === s.almox && s.origemAlmox ? ORIGEM_ALMOX[s.origemAlmox] : s.almox ? "alterado na conferência" : ""}</span></td>
                <td><input className="erp-input" style={{ width: 90 }} value={l.lote} disabled={l.errado} onChange={(e) => setL(i.code!, { lote: e.target.value })} /></td>
                <td><input className="erp-input" type="date" value={l.validade} disabled={l.errado} onChange={(e) => setL(i.code!, { validade: e.target.value })} /></td>
                <td style={{ color: p.alerta ? "var(--erp-warn, #b7791f)" : undefined, minWidth: 180 }}>{p.texto}</td>
              </tr>,
              <tr key={`${i.code}-mais`} className="erp-row-sub">
                <td colSpan={14} style={{ paddingTop: 0 }}>
                  <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", fontSize: 12 }}>
                    <span style={{ opacity: 0.7 }}>Quando o cadastro do item exige:</span>
                    <input className="erp-input" style={{ width: 120 }} placeholder="Corrida" value={l.corrida} disabled={l.errado} onChange={(e) => setL(i.code!, { corrida: e.target.value })} />
                    <input className="erp-input" style={{ width: 140 }} placeholder="Certificado" value={l.certificado} disabled={l.errado} onChange={(e) => setL(i.code!, { certificado: e.target.value })} />
                    <label className="erp-check"><input type="checkbox" checked={l.checklist} disabled={l.errado} onChange={(e) => setL(i.code!, { checklist: e.target.checked })} />Check list conferido</label>
                    <input className="erp-input" style={{ flex: 1, minWidth: 200 }} placeholder="Observação da linha (vai para a divergência)" value={l.obs} onChange={(e) => setL(i.code!, { obs: e.target.value })} />
                  </div>
                  <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", fontSize: 12, marginTop: 4 }}>
                    <span style={{ opacity: 0.7 }}>Fotos e documentos:</span>
                    <select className="erp-input" style={{ width: 170 }} aria-label="Tipo do arquivo" value={l.tipoArq} onChange={(e) => setL(i.code!, { tipoArq: e.target.value as TipoArquivoDaConferencia })}>
                      {(Object.keys(ROTULO_ARQ) as TipoArquivoDaConferencia[]).map((t) => <option key={t} value={t}>{ROTULO_ARQ[t]}</option>)}
                    </select>
                    <label className="erp-btn erp-btn-sm" style={{ cursor: enviando ? "wait" : "pointer" }}>Anexar…
                      <input type="file" multiple accept={ACEITOS} style={{ display: "none" }} disabled={Boolean(enviando)} onChange={(e) => { void anexar(i.code!, e.target.files); e.target.value = ""; }} /></label>
                    {l.arquivos.map((a) => (
                      <span key={a.arquivo_id} className={`erp-badge ${a.tipo === "LAUDO" ? "erp-badge-blue" : "erp-badge-gray"}`} title={ROTULO_ARQ[a.tipo]}>
                        {ROTULO_ARQ[a.tipo]}: {a.nome} <button type="button" className="erp-btn erp-btn-sm" aria-label={`Tirar ${a.nome}`} onClick={() => tirarArquivo(i.code!, a.arquivo_id)}>×</button>
                      </span>
                    ))}
                  </div>
                </td>
              </tr>,
            ];
          })}</tbody>
        </table></div>
        <span className="erp-field-hint">
          "Chegou" em branco: a linha não foi conferida e não muda nada. Não chegou nada do esperado? Digite 0 — vira falta.
          Avariado e item errado não entram no estoque. O que passar do que falta chegar volta ao fornecedor como excesso.
          O laudo anexado fica registrado para o item com este fornecedor e aparece na consulta da VSUP0130 e na inspeção (VINS0300).
        </span>
        {enviando && <span className="erp-field-hint">{enviando}</span>}
      </div>
        <div className="erp-field erp-c8"><label className="erp-label">Observação da conferência</label><input className="erp-input" value={obs} onChange={(e) => setObs(e.target.value)} placeholder="ex.: motorista, placa, condição da carga" /></div>
        <div className="erp-field erp-c4" style={{ flexDirection: "row", gap: 8, alignItems: "flex-end", justifyContent: "flex-end" }}>
          <button className="erp-btn" onClick={chegouTudo} disabled={busy} title="Preenche 'Chegou' com o esperado de cada linha">Chegou tudo</button>
          <button className="erp-btn erp-btn-primary" onClick={() => void confirmar()} disabled={busy || Boolean(enviando)}>Confirmar conferência</button>
        </div>
      </div></div>}

      {resultado && (resultado.confirmadas.length > 0 || resultado.retiradas.length > 0) && <div className="erp-fieldset"><div className="erp-fieldset-head">O que a nota já tinha lançado</div><div className="erp-fieldset-body"><div className="erp-field erp-c12">
        <table className="erp-grid"><thead><tr><th>Item</th><th className="num">Confirmado no recebimento</th><th className="num">Saiu do estoque</th></tr></thead>
          <tbody>{[...new Set([...resultado.confirmadas, ...resultado.retiradas].map((q) => q.linha))].map((ln) => {
            const c = resultado.confirmadas.find((q) => q.linha === ln), r = resultado.retiradas.find((q) => q.linha === ln), it = c ?? r;
            return <tr key={ln}><td>{it?.item_code} — {nomeItem[String(it?.item_code)] ?? ""}</td><td className="num">{num(c?.quantidade)}</td><td className="num">{num(r?.quantidade)}</td></tr>;
          })}</tbody></table>
      </div></div></div>}

      {resultado && resultado.divergencias.length > 0 && <div className="erp-fieldset"><div className="erp-fieldset-head">Divergências registradas nesta conferência</div><div className="erp-fieldset-body"><div className="erp-field erp-c12">
        <table className="erp-grid"><thead><tr><th>Item</th><th>Tipo</th><th className="num">Esperado</th><th className="num">Encontrado</th><th>O que aconteceu</th></tr></thead>
          <tbody>{resultado.divergencias.map((d, k) => <tr key={d.id || k}><td>{d.item_code} — {nomeItem[String(d.item_code)] ?? ""}</td><td>{enumLabel(d.tipo)}</td><td className="num">{num(d.esperado)}</td><td className="num">{num(d.encontrado)}</td><td>{d.observacao}</td></tr>)}</tbody></table>
        <span className="erp-field-hint">Ficam pendentes na aba Avisos e divergências e contam no IQF. Para cobrar o fornecedor, abra a reclamação abaixo.</span>
      </div>
        {!reclamacao && reclamaveis.length > 0 && <>
          <div className="erp-field erp-c12"><strong>Reclamar ao fornecedor</strong> <span className="erp-field-hint">— uma reclamação com estas divergências, as fotos da conferência e um PDF para enviar.</span></div>
          <div className="erp-field erp-c3"><label className="erp-label erp-req">O que exigimos</label>
            <select className="erp-input" value={rec.exigencia} onChange={(e) => setRec((x) => ({ ...x, exigencia: e.target.value }))}>
              {Object.entries(ROTULO_EXIGENCIA).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select></div>
          <div className="erp-field erp-c2"><label className="erp-label">Prazo de resposta (dias úteis)</label>
            <input className="erp-input num" inputMode="numeric" value={rec.prazo} onChange={(e) => setRec((x) => ({ ...x, prazo: e.target.value }))} /></div>
          <div className="erp-field erp-c5"><label className="erp-label">Texto da reclamação</label>
            <input className="erp-input" value={rec.motivo} maxLength={2000} placeholder="Em branco, o sistema descreve as divergências" onChange={(e) => setRec((x) => ({ ...x, motivo: e.target.value }))} /></div>
          <div className="erp-field erp-c2" style={{ justifyContent: "flex-end" }}><button className="erp-btn erp-btn-primary" disabled={busy} onClick={() => void reclamar()}>Abrir reclamação</button></div>
        </>}
        {reclamacao && <div className="erp-field erp-c12" style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
          <span>Reclamação <strong>{reclamacao.numero}</strong> aberta · valor reclamado {Number(reclamacao.valor_reclamado).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })} · prazo {dia(reclamacao.prazo_resposta)}</span>
          <button className="erp-btn" disabled={busy} onClick={() => void baixarPdf()}>Gerar PDF para o fornecedor</button>
          <span className="erp-field-hint">Acompanhe a resposta na VATC0320.</span>
        </div>}
      </div></div>}
    </>
  );
}

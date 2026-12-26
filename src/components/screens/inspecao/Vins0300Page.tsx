import { useCallback, useEffect, useMemo, useState } from "react";
import { confirmar } from "@/components/ui/dialogos";
import {
  type AlmoxDestino, type DecisaoDTO, type LoteInspecao, type OrigemLote, type ResultadoDTO,
  abrirLote, almoxarifadosParaDecisao, cancelarLote, decidirLote, definirInspetor, desvincularLaudo, gravarResultados, novoLaudoDoLote, obterLote, vincularLaudo,
  type CaracteristicaLote, type ContextoDoLote, type LoteNaFila, type PrioridadeDoLote, contextoDoLote, filaDaInspecao, urlFotoDoLote,
} from "@/services/loteInspecaoService";
import { abrirReclamacaoDaDoca } from "@/services/posVendaService";
import { abrirCapa } from "@/services/capaService";
import { baixarConteudo } from "@/services/arquivosService";
import { downloadBlob } from "@/services/fileDownload";
import {
  type ItemSupplierQualityReport, downloadItemSupplierQualityReport, listItemSupplierQualityReports, listItemSuppliers,
} from "@/services/purchasingMasterService";
import { rotuloDaChave } from "@/services/amostragemService";
import { type Instrumento, listarInstrumentos, normalizarGrupo } from "@/services/metrologiaService";
import { errMessage } from "@/services/fiscalShared";
import { enviarArquivo } from "@/services/arquivosService";
import { ExportButton } from "@/components/ui/ExportButton";
import { LookupField } from "@/components/ui/LookupField";
import { loadInspectorsById, loadItems, loadSuppliers } from "@/services/lookups";
import { useAcessoStore } from "@/store/acessoStore";
import { useAuthStore } from "@/store/authStore";

type FeedbackState = { type: "success" | "error" | "info"; message: string } | null;

const ROTULO_ORIGEM: Record<OrigemLote, string> = {
  RECEBIMENTO: "Recebimento", PROCESSO: "Processo", FINAL: "Final", DEVOLUCAO: "Devolução", MANUAL: "Manual",
};
const ROTULO_DECISAO: Record<string, [string, string]> = {
  ACEITO: ["Aceito", "erp-badge-green"], ACEITO_COM_RESTRICAO: ["Aceito c/ restrição", "erp-badge-amber"],
  REJEITADO: ["Rejeitado", "erp-badge-red"], PARCIAL: ["Parcial", "erp-badge-amber"],
};
const TRATAMENTOS = [
  ["", "—"], ["SELECIONAR", "Selecionar (triagem)"], ["DEVOLVER", "Devolver ao fornecedor"], ["RETRABALHAR", "Retrabalhar"],
  ["SUCATEAR", "Sucatear"], ["CONCESSAO", "Concessão (aceitar com desvio)"],
];
const POR_PAGINA = 20;
const PRIORIDADE: Record<PrioridadeDoLote, [string, string]> = {
  PRODUCAO_PARADA: ["Produção parada", "erp-badge-red"], PRODUCAO_PRECISA: ["Produção precisa", "erp-badge-amber"], NORMAL: ["", ""],
};
const SEVERIDADE: Record<string, string> = { NORMAL: "normal", APERTADA: "apertada", ATENUADA: "atenuada" };
const dia = (s?: string) => (s ? s.slice(0, 10).split("-").reverse().join("/") : "—");
/** "NF 123" ou "123": mostra sempre "NF 123". */
const nf = (s?: string) => (s ? `NF ${s.replace(/^\s*nf[\s.:-]*/i, "")}` : "");
const espera = (h: number) => (h < 24 ? `${h} h` : `${Math.floor(h / 24)} d ${h % 24} h`);
const ehImagem = (t: string) => /^image\/(jpeg|png|webp)$/i.test(t);

/** Miniatura da foto da chegada (o conteúdo vem autenticado). */
function FotoDaChegada({ lote, foto, onAbrir }: { lote: number; foto: ContextoDoLote["fotos"][number]; onAbrir: () => void }): JSX.Element {
  const [src, setSrc] = useState("");
  useEffect(() => {
    if (!ehImagem(foto.tipo_conteudo)) return;
    const ctrl = new AbortController();
    let url = "";
    void baixarConteudo(urlFotoDoLote(lote, foto.arquivo_id), ctrl.signal).then((b) => { url = URL.createObjectURL(b); setSrc(url); }).catch(() => undefined);
    return () => { ctrl.abort(); if (url) URL.revokeObjectURL(url); };
  }, [lote, foto.arquivo_id, foto.tipo_conteudo]);
  return (
    <button type="button" className="erp-btn" title={foto.legenda || foto.nome} onClick={onAbrir}
      style={{ width: 120, height: 96, padding: 2, display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
      {src ? <img src={src} alt={foto.legenda || foto.nome} style={{ maxWidth: "100%", maxHeight: "100%", objectFit: "contain" }} /> : <span style={{ fontSize: 11, wordBreak: "break-all" }}>{foto.nome}</span>}
    </button>
  );
}
const num = (n?: number) => (n ?? 0).toLocaleString("pt-BR", { maximumFractionDigits: 6 });
const dataHora = (s?: string) => (s ? new Date(s).toLocaleString("pt-BR") : "—");
// "1.234,5" e "8,25" (pt-BR) ou "8.25": com vírgula, o ponto é milhar; sem
// vírgula, o ponto é o decimal — senão "8.25" virava 825.
const textoNum = (s: string) => {
  const t = s.trim();
  return t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t;
};
const zero = (s: string) => (s.trim() === "" ? "0" : textoNum(s));

type Celula = { valor: string; conforme: "" | "S" | "N" };
type FormDecisao = {
  aceita: string; restrita: string; retrabalho: string; rejeitada: string; sucata: string;
  dAceito: string; dRestrito: string; dRetrabalho: string; dRejeitado: string; dSucata: string;
  tratamento: string; motivo: string; afetaIQF: boolean; producaoIrregular: boolean;
};
const decisaoVazia = (): FormDecisao => ({
  aceita: "", restrita: "", retrabalho: "", rejeitada: "", sucata: "", dAceito: "", dRestrito: "", dRetrabalho: "", dRejeitado: "", dSucata: "",
  tratamento: "", motivo: "", afetaIQF: true, producaoIrregular: false,
});

// Característica variável sem limites: a conformidade é do inspetor.
const semLimites = (c: CaracteristicaLote) => c.tipo === "VARIAVEL" && c.minimo == null && c.maximo == null;

export function Vins0300Page(): JSX.Element {
  const isAdmin = useAuthStore((s) => s.user?.role?.toUpperCase() === "ADMIN");
  const acesso = useAcessoStore((s) => s.acesso);
  const pode = (acao: string) => !acesso?.restrito || isAdmin || acesso.permissoes.some((p) => p.modulo === "qualidade" && p.acao === acao);
  const podeDecidir = pode("APROVAR");

  const [feedback, setFeedback] = useState<FeedbackState>(null);
  const [busy, setBusy] = useState(false);
  const [filtro, setFiltro] = useState({ status: "ABERTO", origem: "", item: "", fornecedor: "" });
  const [lista, setLista] = useState<LoteNaFila[]>([]);
  const [busca, setBusca] = useState("");
  const [contexto, setContexto] = useState<ContextoDoLote | null>(null);
  const [versaoContexto, setVersaoContexto] = useState(0);
  const [aberto, setAberto] = useState<LoteInspecao | null>(null);
  const [almox, setAlmox] = useState<AlmoxDestino[]>([]);
  // Instrumento usado por característica (metrologia): vai em cada resultado gravado.
  const [instrumentos, setInstrumentos] = useState<Instrumento[]>([]);
  const [instrPorCarac, setInstrPorCarac] = useState<Record<number, string>>({});
  const [celulas, setCelulas] = useState<Record<string, Celula>>({});
  const [pagina, setPagina] = useState(0);
  const [dec, setDec] = useState<FormDecisao>(decisaoVazia());
  const [motivoCancel, setMotivoCancel] = useState("");
  const [novo, setNovo] = useState<{ mostrar: boolean; origem: OrigemLote; item: string; quantidade: string; almox: string; fornecedor: string; lote: string }>({
    mostrar: false, origem: "MANUAL", item: "", quantidade: "", almox: "", fornecedor: "", lote: "",
  });

  const recarregar = useCallback(async () => {
    setBusy(true);
    try {
      setLista(await filaDaInspecao({ status: filtro.status, origem: filtro.origem, item: filtro.item.trim() || undefined, fornecedor: Number(filtro.fornecedor) || undefined }));
    } catch (e) {
      setFeedback({ type: "error", message: errMessage(e, "Falha ao carregar os lotes de inspeção.") });
    } finally { setBusy(false); }
  }, [filtro]);
  // Mudou o filtro, a fila acompanha.
  useEffect(() => { void recarregar(); }, [recarregar]);
  // O contexto do lote (amostragem, histórico, OFs, fotos, reclamação e CAPA) acompanha o lote aberto e a decisão.
  const idAberto = aberto?.id;
  const situacaoAberta = `${aberto?.status ?? ""}:${aberto?.decisao?.decisao ?? ""}`;
  useEffect(() => {
    if (!idAberto) { setContexto(null); return; }
    let vivo = true;
    contextoDoLote(idAberto).then((c) => { if (vivo) setContexto(c); }).catch(() => { if (vivo) setContexto(null); });
    return () => { vivo = false; };
  }, [idAberto, situacaoAberta, versaoContexto]);
  useEffect(() => { almoxarifadosParaDecisao().then(setAlmox).catch(() => setAlmox([])); }, []);
  useEffect(() => { listarInstrumentos().then((l) => setInstrumentos(l.filter((i) => i.status === "ATIVO"))).catch(() => setInstrumentos([])); }, []);

  function carregarCelulas(l: LoteInspecao) {
    const m: Record<string, Celula> = {};
    for (const r of l.resultados) {
      m[`${r.characteristic_id}:${r.amostra_indice}`] = { valor: r.valor != null ? String(r.valor).replace(".", ",") : "", conforme: r.conforme ? "S" : "N" };
    }
    setCelulas(m);
    // Último instrumento usado em cada característica vira o padrão.
    const ins: Record<number, string> = {};
    for (const r of l.resultados) if (r.instrument_id) ins[r.characteristic_id] = String(r.instrument_id);
    setInstrPorCarac(ins);
  }

  async function abrir(id: number) {
    setBusy(true); setFeedback(null);
    try {
      const l = await obterLote(id);
      setAberto(l); carregarCelulas(l); setPagina(0); setDec(decisaoVazia()); setMotivoCancel("");
    } catch (e) { setFeedback({ type: "error", message: errMessage(e) }); } finally { setBusy(false); }
  }

  // Laudos do fornecedor do item (os que vieram na conferência da doca, os juntados na inspeção e os antigos do
  // cadastro): os do fornecedor do lote, ou de todos os fornecedores do item quando o lote não tem fornecedor.
  const [laudos, setLaudos] = useState<(ItemSupplierQualityReport & { fornecedor: number })[]>([]);
  const [recarregarLaudos, setRecarregarLaudos] = useState(0);
  const [novoLaudo, setNovoLaudo] = useState<{ arquivo?: File; obs: string; progresso: string }>({ obs: "", progresso: "" });
  const loteDosLaudos = aberto?.id;
  useEffect(() => {
    if (!aberto) { setLaudos([]); return; }
    let vivo = true;
    (async () => {
      const vinculos = (await listItemSuppliers(String(aberto.item_code))).filter((s) => s.id && (!aberto.supplier_code || s.supplier_code === aberto.supplier_code));
      const listas = await Promise.all(vinculos.map(async (s) => (await listItemSupplierQualityReports(s.id!)).map((q) => ({ ...q, fornecedor: s.supplier_code }))));
      // O mesmo laudo aparece por vínculo (uma máscara por vínculo): mostra uma vez.
      const vistos = new Set<number>();
      if (vivo) setLaudos(listas.flat().filter((q) => !vistos.has(q.id) && vistos.add(q.id)));
    })().catch(() => { if (vivo) setLaudos([]); });
    return () => { vivo = false; };
  }, [loteDosLaudos, recarregarLaudos]); // eslint-disable-line react-hooks/exhaustive-deps

  // O laudo que veio com o material: o inspetor envia o arquivo e ele fica ligado ao lote, pendente.
  async function juntarLaudo() {
    if (!aberto || !novoLaudo.arquivo) { setFeedback({ type: "error", message: "Escolha o arquivo do laudo (PDF ou foto)." }); return; }
    setBusy(true); setFeedback(null);
    try {
      const f = novoLaudo.arquivo;
      const a = await enviarArquivo(f, (p) => setNovoLaudo((x) => ({ ...x, progresso: `Enviando ${Math.round((p.enviado / Math.max(p.total, 1)) * 100)}%` })));
      setAberto(await novoLaudoDoLote(aberto.id, a.id, novoLaudo.obs.trim() || undefined));
      setNovoLaudo({ obs: "", progresso: "" });
      setRecarregarLaudos((n) => n + 1);
      setFeedback({ type: "success", message: "Laudo do fornecedor juntado ao lote. Ele aparece também na consulta do fornecedor do item (VSUP0130)." });
    } catch (e) { setNovoLaudo((x) => ({ ...x, progresso: "" })); setFeedback({ type: "error", message: errMessage(e) }); } finally { setBusy(false); }
  }

  async function alternarLaudo(q: ItemSupplierQualityReport, vinculado: boolean) {
    if (!aberto) return;
    setBusy(true); setFeedback(null);
    try {
      if (vinculado) {
        await desvincularLaudo(aberto.id, q.id);
        setAberto(await obterLote(aberto.id));
      } else {
        setAberto(await vincularLaudo(aberto.id, q.id));
      }
      setFeedback({ type: "success", message: vinculado ? `Laudo ${q.id} desvinculado do lote.` : `Laudo ${q.id} vinculado ao lote.` });
    } catch (e) { setFeedback({ type: "error", message: errMessage(e) }); } finally { setBusy(false); }
  }

  const unidades = aberto ? (aberto.plano?.n ?? Math.max(1, Math.ceil(aberto.quantidade))) : 0;
  const paginas = Math.max(1, Math.ceil(unidades / POR_PAGINA));
  const daPagina = useMemo(() => {
    const ini = pagina * POR_PAGINA + 1;
    return Array.from({ length: Math.max(0, Math.min(POR_PAGINA, unidades - ini + 1)) }, (_, i) => ini + i);
  }, [pagina, unidades]);
  const conformeGravado = (cid: number, u: number) => aberto?.resultados.find((r) => r.characteristic_id === cid && r.amostra_indice === u)?.conforme;

  async function salvarResultados() {
    if (!aberto) return;
    const envio: ResultadoDTO[] = [];
    for (const c of aberto.caracteristicas) {
      const instrumento = instrPorCarac[c.id] ? Number(instrPorCarac[c.id]) : undefined;
      for (let u = 1; u <= unidades; u++) {
        const cel = celulas[`${c.id}:${u}`];
        if (!cel) continue;
        const atual = aberto.resultados.find((r) => r.characteristic_id === c.id && r.amostra_indice === u);
        // Trocar só o instrumento também é alteração (antes era descartada).
        const mesmoInstrumento = !atual || (atual.instrument_id ?? undefined) === instrumento;
        if (c.tipo === "VARIAVEL") {
          if (cel.valor.trim() === "") continue;
          const v = textoNum(cel.valor);
          const mesmoConforme = !semLimites(c) || !atual || cel.conforme === "" || atual.conforme === (cel.conforme === "S");
          if (atual && atual.valor != null && Number(atual.valor) === Number(v) && mesmoInstrumento && mesmoConforme) continue;
          envio.push({ characteristic_id: c.id, amostra_indice: u, valor: v, conforme: cel.conforme === "" ? undefined : cel.conforme === "S", instrument_id: instrumento });
        } else {
          if (cel.conforme === "") continue;
          if (atual && atual.conforme === (cel.conforme === "S") && mesmoInstrumento) continue;
          envio.push({ characteristic_id: c.id, amostra_indice: u, conforme: cel.conforme === "S", instrument_id: instrumento });
        }
      }
    }
    if (envio.length === 0) { setFeedback({ type: "info", message: "Nenhum resultado novo ou alterado." }); return; }
    setBusy(true); setFeedback(null);
    try {
      const l = await gravarResultados(aberto.id, envio);
      setAberto(l); carregarCelulas(l);
      setFeedback({ type: "success", message: `${envio.length} resultado(s) gravado(s). A conformidade das medidas é a dos limites do plano.` });
    } catch (e) { setFeedback({ type: "error", message: errMessage(e) }); } finally { setBusy(false); }
  }

  function preencher(tipo: "aceitar" | "rejeitar") {
    if (!aberto) return;
    const q = String(aberto.quantidade).replace(".", ",");
    setDec((d) => ({ ...decisaoVazia(), afetaIQF: d.afetaIQF, motivo: d.motivo, ...(tipo === "aceitar" ? { aceita: q } : { rejeitada: q, tratamento: "DEVOLVER" }) }));
  }

  async function decidir() {
    if (!aberto) return;
    const id = (s: string) => (s ? Number(s) : undefined);
    const dto: DecisaoDTO = {
      qtd_aceita: zero(dec.aceita), qtd_restrita: zero(dec.restrita), qtd_retrabalho: zero(dec.retrabalho), qtd_rejeitada: zero(dec.rejeitada), qtd_sucata: zero(dec.sucata),
      destino_aceito: id(dec.dAceito), destino_restrito: id(dec.dRestrito), destino_retrabalho: id(dec.dRetrabalho), destino_rejeitado: id(dec.dRejeitado),
      destino_sucata: id(dec.dSucata), tratamento: dec.tratamento || undefined, motivo: dec.motivo.trim() || undefined,
      afeta_iqf: dec.afetaIQF, producao_irregular: dec.producaoIrregular,
    };
    setBusy(true); setFeedback(null);
    try {
      const l = await decidirLote(aberto.id, dto);
      setAberto(l); carregarCelulas(l);
      setFeedback({ type: "success", message: `Lote ${l.numero}: decisão ${ROTULO_DECISAO[l.decisao?.decisao ?? ""]?.[0] ?? ""} registrada${aberto.warehouse_id ? " e o estoque saiu da inspeção" : ""}.` });
      await recarregar();
    } catch (e) { setFeedback({ type: "error", message: errMessage(e) }); } finally { setBusy(false); }
  }

  async function cancelar() {
    if (!aberto) return;
    if (!(await confirmar({ titulo: "Cancelar lote", mensagem: `Cancelar o lote ${aberto.numero}? O cancelamento não se desfaz.`, rotulo: "Cancelar lote", tom: "perigo" }))) return;
    setBusy(true); setFeedback(null);
    try {
      const l = await cancelarLote(aberto.id, motivoCancel);
      setAberto(l);
      setFeedback({ type: "success", message: `Lote ${l.numero} cancelado.` });
      await recarregar();
    } catch (e) { setFeedback({ type: "error", message: errMessage(e) }); } finally { setBusy(false); }
  }

  async function criar() {
    setBusy(true); setFeedback(null);
    try {
      const l = await abrirLote({
        origem: novo.origem, item_code: novo.item.trim(), quantidade: textoNum(novo.quantidade),
        warehouse_id: novo.almox ? Number(novo.almox) : undefined, supplier_code: Number(novo.fornecedor) || undefined, lote: novo.lote.trim() || undefined,
      });
      setNovo((n) => ({ ...n, mostrar: false, item: "", quantidade: "", lote: "" }));
      await recarregar(); await abrir(l.id);
      // Depois de abrir: abrir() limpa o aviso anterior.
      setFeedback({ type: "success", message: `Lote de inspeção ${l.numero} aberto.` });
    } catch (e) { setFeedback({ type: "error", message: errMessage(e) }); } finally { setBusy(false); }
  }

  const disponiveis = almox.filter((a) => a.disponivel && a.localizacao !== "INSPECAO" && a.localizacao !== "REJEICAO");
  const rejeicao = almox.filter((a) => a.localizacao === "REJEICAO" || !a.disponivel).filter((a) => a.localizacao !== "INSPECAO");
  const naoInspecao = almox.filter((a) => a.localizacao !== "INSPECAO");
  const inspecao = almox.filter((a) => a.localizacao === "INSPECAO");
  const nomeAlmox = (id?: number) => { const a = almox.find((x) => x.id === id); return a ? `${a.codigo} — ${a.descricao}` : id ? `#${id}` : "—"; };
  const selAlmox = (valor: string, onChange: (v: string) => void, opcoes: AlmoxDestino[]) => (
    <select className="erp-input" value={valor} onChange={(e) => onChange(e.target.value)}>
      <option value="">—</option>
      {opcoes.map((a) => <option key={a.id} value={a.id}>{a.codigo} — {a.descricao}</option>)}
    </select>
  );
  const linhaDecisao = (rotulo: string, q: keyof FormDecisao, d: keyof FormDecisao, opcoes: AlmoxDestino[], semDestino?: string) => (
    <>
      <div className="erp-field erp-c2"><label className="erp-label">{rotulo}</label>
        <input className="erp-input" inputMode="decimal" value={dec[q] as string} onChange={(e) => setDec((x) => ({ ...x, [q]: e.target.value }))} /></div>
      <div className="erp-field erp-c4"><label className="erp-label">Destino {rotulo.toLowerCase()}{semDestino ? ` (${semDestino})` : ""}</label>
        {aberto?.warehouse_id ? selAlmox(dec[d] as string, (v) => setDec((x) => ({ ...x, [d]: v })), opcoes) : <input className="erp-input" disabled value="sem estoque retido" />}</div>
    </>
  );

  const av = aberto?.avaliacao;
  const daFila = lista.find((l) => l.id === aberto?.id);
  const abertos = lista.filter((l) => l.status === "ABERTO");
  const visiveis = lista.filter((l) => {
    const t = busca.trim().toLowerCase();
    return !t || `${l.numero} ${l.item_code} ${l.item_nome} ${l.fornecedor_nome ?? ""} ${l.purchase_order_number ?? ""} ${l.nota_fiscal ?? ""} ${l.lote ?? ""}`.toLowerCase().includes(t);
  });
  const reprovado = aberto?.decisao && (aberto.decisao.decisao === "REJEITADO" || aberto.decisao.decisao === "PARCIAL"
    || Number(aberto.decisao.qtd_rejeitada ?? 0) + Number(aberto.decisao.qtd_sucata ?? 0) > 0);

  async function reclamarDoFornecedor() {
    if (!contexto?.divergencia) return;
    setBusy(true); setFeedback(null);
    try {
      const r = await abrirReclamacaoDaDoca({ divergence_ids: [contexto.divergencia.id], exigencia: "DEVOLUCAO_CREDITO", prazo_dias: 5 });
      setVersaoContexto((v) => v + 1);
      setFeedback({ type: "success", message: `Reclamação ${r.numero} aberta ao fornecedor (origem Inspeção). Gere o PDF e envie na VATC0320.` });
    } catch (e) { setFeedback({ type: "error", message: errMessage(e) }); } finally { setBusy(false); }
  }
  async function abrirCapaDoLote() {
    if (!aberto || !contexto) return;
    setBusy(true); setFeedback(null);
    try {
      const nome = daFila?.item_nome || String(aberto.item_code);
      const c = await abrirCapa({
        metodo: "8D", origem: aberto.supplier_code ? "FORNECEDOR" : "NC", titulo: `Reprovação na inspeção — lote ${aberto.numero} · ${nome}`.slice(0, 200),
        item_code: Number(aberto.item_code), supplier_code: aberto.supplier_code, ncs: contexto.ncs, referencia: `Lote de inspeção ${aberto.numero}`,
      });
      setVersaoContexto((v) => v + 1);
      setFeedback({ type: "success", message: `CAPA ${c.numero} aberta com a não conformidade do lote. Conduza a análise na VINS0500.` });
    } catch (e) { setFeedback({ type: "error", message: errMessage(e) }); } finally { setBusy(false); }
  }
  async function verFoto(f: ContextoDoLote["fotos"][number]) {
    if (!aberto) return;
    try { downloadBlob(await baixarConteudo(urlFotoDoLote(aberto.id, f.arquivo_id)), f.nome); } catch (e) { setFeedback({ type: "error", message: errMessage(e) }); }
  }
  const Kpi = ({ rotulo, valor, sub, tom, onClick }: { rotulo: string; valor: string; sub?: string; tom?: string; onClick?: () => void }) => (
    <button type="button" className="erp-btn" onClick={onClick} style={{ height: "auto", minWidth: 150, padding: "6px 12px", display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 1, borderLeft: `4px solid ${tom ?? "var(--v-border-strong)"}` }}>
      <span style={{ fontSize: 10.5, fontWeight: 700, textTransform: "uppercase", opacity: 0.65 }}>{rotulo}</span>
      <span style={{ fontSize: 18, fontWeight: 700 }}>{valor}</span>{sub && <span style={{ fontSize: 11, opacity: 0.7 }}>{sub}</span>}
    </button>
  );
  return (
    <div className="erp-screen">
      <header className="erp-titlebar">
        <div className="erp-brand"><div className="erp-brand-logo">V</div></div>
        <nav className="erp-crumbs"><span className="erp-crumb-mut">Inspeção</span><span className="erp-crumb-sep">›</span><span className="erp-crumb-cur">Lotes de Inspeção</span><span className="erp-crumb-code">VINS0300</span></nav>
        <div className="erp-titlebar-spacer" />
      </header>

      <div className="erp-toolbar">
        <div className="erp-tgroup">
          <span className="erp-tgroup-label">Consulta</span>
          <button className="erp-btn" onClick={() => void recarregar()} disabled={busy}>Atualizar</button>
        </div>
        <div className="erp-tgroup">
          <span className="erp-tgroup-label">Lote</span>
          <button className="erp-btn erp-btn-new" onClick={() => setNovo((n) => ({ ...n, mostrar: !n.mostrar }))} disabled={busy}>Novo lote manual</button>
        </div>
        <div className="erp-tgroup">
          <span className="erp-tgroup-label">Relatório</span>
          <ExportButton title="VINS0300 — Lotes de Inspeção" filename="vins0300" />
        </div>
      </div>

      <div className="erp-content">
        {feedback && <div className={`erp-feedback ${feedback.type}`}>{feedback.message}</div>}
        <div id="ins-kpis" style={{ display: "flex", gap: 10, flexWrap: "wrap", padding: "10px 14px", flexShrink: 0, borderBottom: "1px solid var(--v-border-strong)" }}>
          <Kpi rotulo="Produção parada" valor={String(abertos.filter((l) => l.prioridade === "PRODUCAO_PARADA").length)} sub="OF já devia ter começado" tom="var(--v-red, #b42318)" onClick={() => setFiltro((f) => ({ ...f, status: "ABERTO" }))} />
          <Kpi rotulo="Produção precisa" valor={String(abertos.filter((l) => l.prioridade === "PRODUCAO_PRECISA").length)} sub="OF futura espera o item" tom="var(--v-amber, #b7791f)" onClick={() => setFiltro((f) => ({ ...f, status: "ABERTO" }))} />
          <Kpi rotulo="Em inspeção" valor={String(abertos.length)} sub="lotes abertos" tom="var(--v-blue, #2563eb)" onClick={() => setFiltro((f) => ({ ...f, status: "ABERTO" }))} />
          <Kpi rotulo="Esperando mais de 24 h" valor={String(abertos.filter((l) => l.horas_esperando >= 24).length)} sub="material parado sem decisão" tom="var(--v-red, #b42318)" />
        </div>
        <div className="erp-main" style={{ gridTemplateColumns: "minmax(0, 470px) minmax(0, 1fr)" }}>
          <aside className="erp-list-panel">
            <div className="erp-panel-head"><span className="erp-panel-title">Fila da inspeção</span><span className="erp-count">{visiveis.length}</span><span className="erp-panel-head-spacer" />
              <input className="erp-search" placeholder="Nº, item, fornecedor, pedido, NF" value={busca} onChange={(e) => setBusca(e.target.value)} /></div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6, padding: "8px 12px", borderBottom: "1px solid var(--v-border)" }}>
              <select className="erp-input" aria-label="Situação" value={filtro.status} onChange={(e) => setFiltro((f) => ({ ...f, status: e.target.value }))}>
                <option value="">Todas as situações</option><option value="ABERTO">Abertos</option><option value="DECIDIDO">Decididos</option><option value="CANCELADO">Cancelados</option>
              </select>
              <select className="erp-input" aria-label="Origem" value={filtro.origem} onChange={(e) => setFiltro((f) => ({ ...f, origem: e.target.value }))}>
                <option value="">Todas as origens</option>{Object.entries(ROTULO_ORIGEM).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
              <LookupField value={filtro.item || undefined} loader={loadItems} entityLabel="item" placeholder="Todos os itens" clearable onChange={(c) => setFiltro((f) => ({ ...f, item: c ? String(c) : "" }))} />
              <LookupField value={Number(filtro.fornecedor) || undefined} loader={loadSuppliers} entityLabel="fornecedor" placeholder="Todos os fornecedores" clearable onChange={(c) => setFiltro((f) => ({ ...f, fornecedor: c ? String(c) : "" }))} />
            </div>
            <div className="erp-list" id="ins-fila">
              {visiveis.length === 0 && <div className="erp-list-empty">Nenhum lote com esses filtros.</div>}
              {visiveis.map((l) => (
                <div key={l.id} className={`erp-list-row${aberto?.id === l.id ? " sel" : ""}`} onClick={() => void abrir(l.id)}>
                  <span className="erp-list-code">Nº {l.numero}</span>
                  <span style={{ fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{l.item_nome || l.item_code}</span>
                  <span className="erp-list-money">{num(l.quantidade)} {l.unidade}</span>
                  <div className="erp-list-meta">
                    {l.status === "ABERTO"
                      ? (l.prioridade !== "NORMAL" ? <span className={`erp-badge ${PRIORIDADE[l.prioridade][1]}`}>{PRIORIDADE[l.prioridade][0]}</span> : <span className="erp-badge erp-badge-amber">Aberto</span>)
                      : l.decisao ? <span className={`erp-badge ${ROTULO_DECISAO[l.decisao]?.[1] ?? ""}`}>{ROTULO_DECISAO[l.decisao]?.[0] ?? l.decisao}</span> : <span className="erp-badge erp-badge-gray">Cancelado</span>}
                    <span className="erp-badge">{ROTULO_ORIGEM[l.origem]}</span>
                    <span style={{ fontSize: 11.5, opacity: 0.75, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {[l.fornecedor_nome || (l.supplier_code ? `Fornecedor ${l.supplier_code}` : ""), l.purchase_order_number ? `pedido ${l.purchase_order_number}` : "", nf(l.nota_fiscal), l.production_order_number ? `OF ${l.production_order_number}` : ""].filter(Boolean).join(" · ")}
                    </span>
                    <span style={{ flex: 1 }} />
                    {l.status === "ABERTO" && <span style={{ fontSize: 11.5, fontWeight: l.horas_esperando >= 24 ? 700 : 400, color: l.horas_esperando >= 24 ? "var(--v-red, #b42318)" : undefined }}>há {espera(l.horas_esperando)}</span>}
                    {l.status === "ABERTO" && l.ofs_esperando > 0 && <span className="erp-badge erp-badge-amber" title={`Falta ${num(l.falta)} ${l.unidade} além do estoque livre`}>{l.ofs_esperando} OF</span>}
                    {l.pulado ? <span className="erp-badge erp-badge-blue">Skip-lot</span> : l.amostra_n ? <span style={{ fontSize: 11, opacity: 0.7 }}>n {l.amostra_n} · Ac {l.amostra_ac}</span> : null}
                  </div>
                </div>))}
            </div>
          </aside>
          <section className="erp-detail-panel"><div className="erp-detail-body" id="ins-detalhe">
            {!aberto && !novo.mostrar && <div className="erp-list-empty">Escolha um lote na fila. Os lotes que seguram produção vêm primeiro.<br />Os lotes do recebimento nascem na conferência da chegada (VAVR0200) e na entrada da nota.</div>}

            {novo.mostrar && (
              <div className="erp-fieldset"><div className="erp-fieldset-head">Novo lote manual</div><div className="erp-fieldset-body">
                <div className="erp-field erp-c2"><label className="erp-label">Origem</label>
                  <select className="erp-input" value={novo.origem} onChange={(e) => setNovo((n) => ({ ...n, origem: e.target.value as OrigemLote }))}>
                    <option value="MANUAL">Manual</option><option value="RECEBIMENTO">Recebimento</option><option value="DEVOLUCAO">Devolução</option><option value="FINAL">Final</option>
                  </select></div>
                <div className="erp-field erp-c2"><label className="erp-label erp-req">Item</label>
                  <LookupField value={novo.item || undefined} loader={loadItems} entityLabel="item" onChange={(c) => setNovo((n) => ({ ...n, item: c ? String(c) : "" }))} /></div>
                <div className="erp-field erp-c2"><label className="erp-label erp-req">Quantidade</label>
                  <input className="erp-input" inputMode="decimal" value={novo.quantidade} onChange={(e) => setNovo((n) => ({ ...n, quantidade: e.target.value }))} /></div>
                <div className="erp-field erp-c3"><label className="erp-label">Almoxarifado de inspeção</label>
                  {selAlmox(novo.almox, (v) => setNovo((n) => ({ ...n, almox: v })), inspecao)}</div>
                <div className="erp-field erp-c3"><label className="erp-label">Fornecedor</label>
                  <LookupField value={Number(novo.fornecedor) || undefined} loader={loadSuppliers} entityLabel="fornecedor" clearable onChange={(c) => setNovo((n) => ({ ...n, fornecedor: c ? String(c) : "" }))} /></div>
                <div className="erp-field erp-c2"><label className="erp-label">Lote / corrida</label>
                  <input className="erp-input" value={novo.lote} onChange={(e) => setNovo((n) => ({ ...n, lote: e.target.value }))} /></div>
                <div className="erp-field erp-c12" style={{ display: "flex", gap: 8 }}>
                  <button className="erp-btn erp-btn-primary" onClick={() => void criar()} disabled={busy || !novo.item || !novo.quantidade}>Abrir lote</button>
                  <small style={{ alignSelf: "center" }}>O lote copia o roteiro de inspeção do item e calcula a amostragem do procedimento. Com almoxarifado de inspeção, o material fica bloqueado até a decisão.</small>
                </div>
              </div></div>
            )}

            {aberto && (
              <>
                <div className="erp-fieldset"><div className="erp-fieldset-head" id="ins-cabecalho">Lote {aberto.numero} — {ROTULO_ORIGEM[aberto.origem]} · {daFila?.item_nome ? `${aberto.item_code} · ${daFila.item_nome}` : `item ${aberto.item_code}`}
                  {daFila && daFila.status === "ABERTO" && daFila.prioridade !== "NORMAL" && <span className={`erp-badge ${PRIORIDADE[daFila.prioridade][1]}`} style={{ marginLeft: 8 }}>{PRIORIDADE[daFila.prioridade][0]}</span>}
                  {daFila && daFila.status === "ABERTO" && <span style={{ fontWeight: 400, opacity: 0.75, marginLeft: 8 }}>esperando há {espera(daFila.horas_esperando)}</span>}
                  {daFila && (daFila.fornecedor_nome || daFila.purchase_order_number || daFila.nota_fiscal) && <span style={{ fontWeight: 400, opacity: 0.75, marginLeft: 8 }}>
                    {[daFila.fornecedor_nome, daFila.purchase_order_number ? `pedido ${daFila.purchase_order_number}` : "", nf(daFila.nota_fiscal)].filter(Boolean).join(" · ")}</span>}
                </div><div className="erp-fieldset-body"><div className="erp-field erp-c12">
                  <p style={{ margin: 0 }}>
                    Quantidade <b>{num(aberto.quantidade)}</b>{aberto.lote ? <> · lote/corrida <b>{aberto.lote}</b></> : null}
                    {aberto.warehouse_id ? <> · retido em <b>{nomeAlmox(aberto.warehouse_id)}</b></> : <> · sem estoque retido</>}
                    {aberto.chave_amostragem ? <> · {rotuloDaChave(aberto.chave_amostragem)}</> : null}
                  </p>
                  {aberto.status === "ABERTO" ? (
                    <div style={{ display: "flex", gap: 8, alignItems: "center", margin: "6px 0 0", maxWidth: 520 }}>
                      <span>Inspetor</span>
                      <div style={{ flex: 1 }}><LookupField value={aberto.inspector_employee_id} loader={loadInspectorsById} entityLabel="inspetor" clearable
                        placeholder="Quem grava os resultados, se tiver login ligado a um funcionário"
                        onChange={(c) => { definirInspetor(aberto.id, c ? Number(c) : undefined).then(setAberto).catch((e) => setFeedback({ type: "error", message: errMessage(e) })); }} /></div>
                    </div>
                  ) : <p style={{ margin: "6px 0 0" }}>Inspetor: <b>{aberto.inspector_name || "—"}</b></p>}
                  {av && aberto.caracteristicas.length > 0 && (
                    <p style={{ margin: "6px 0 0" }}>
                      Avaliação: <b>{av.nao_conformes}</b> unidade(s) não conforme(s){av.critica_reprovada ? ", característica crítica reprovada" : ""} —{" "}
                      {!av.completa ? <span className="erp-badge erp-badge-gray">inspeção incompleta</span>
                        : av.aceito_pela_amostragem ? <span className="erp-badge erp-badge-green">aceito pela amostragem</span> : <span className="erp-badge erp-badge-red">recusado pela amostragem</span>}
                      {!av.completa && av.faltantes?.length ? <small> faltam: {av.faltantes.join("; ")}</small> : null}
                    </p>
                  )}
                </div></div></div>

                {contexto && <div id="ins-contexto" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 10 }}>
                  <div className="erp-fieldset" id="ins-amostragem" style={{ margin: 0 }}><div className="erp-fieldset-head">Plano de amostragem</div><div className="erp-fieldset-body"><div className="erp-field erp-c12" style={{ fontSize: 12.5, gap: 3 }}>
                    {aberto.pulado ? <span><span className="erp-badge erp-badge-blue">Skip-lot</span> este lote é liberado sem amostra pelo histórico do fornecedor.</span>
                      : aberto.plano ? <>
                        <span>Inspecionar <b>{aberto.plano.n}</b>{aberto.plano.cem_por_cento ? " (100 % do lote)" : ""} · aceitar com até <b>Ac {aberto.plano.ac}</b> · rejeitar com <b>Re {aberto.plano.re ?? aberto.plano.ac + 1}</b> não conforme(s)</span>
                        <span>Letra {aberto.plano.letra || "—"} · NQA {aberto.plano.nqa || contexto.procedimento?.nqa || "—"} · severidade <b>{SEVERIDADE[aberto.plano.severidade ?? ""] ?? aberto.plano.severidade?.toLowerCase()}</b></span>
                      </> : <span>Sem procedimento de amostragem: informe as unidades que inspecionar.</span>}
                    {contexto.procedimento && <span style={{ opacity: 0.8 }}>Procedimento {contexto.procedimento.codigo} — {contexto.procedimento.descricao}{contexto.procedimento.nivel ? ` · nível ${contexto.procedimento.nivel}` : ""}{contexto.procedimento.skip_apos ? ` · skip-lot depois de ${contexto.procedimento.skip_apos} aceitos (1 a cada ${contexto.procedimento.skip_frequencia})` : ""}</span>}
                    {contexto.estado && <span style={{ opacity: 0.8 }}>Com este fornecedor: severidade {SEVERIDADE[contexto.estado.severidade] ?? contexto.estado.severidade}, {contexto.estado.aceitos_seguidos} aceito(s) seguido(s){contexto.estado.suspensa ? <> · <span className="erp-badge erp-badge-red">inspeção suspensa</span></> : null}</span>}
                  </div></div></div>

                  <div className="erp-fieldset" id="ins-producao" style={{ margin: 0 }}><div className="erp-fieldset-head">Produção que espera o item</div><div className="erp-fieldset-body"><div className="erp-field erp-c12" style={{ fontSize: 12.5 }}>
                    {contexto.ofs.length === 0 ? <span className="erp-field-hint">Nenhuma OF aberta precisa deste item agora.</span> : <>
                      {daFila && daFila.falta > 0 && <span style={{ marginBottom: 4 }}>Faltam <b>{num(daFila.falta)} {daFila.unidade}</b> além do estoque livre.</span>}
                      <table className="erp-grid"><thead><tr><th>OF</th><th>Início</th><th className="num">Pendente</th></tr></thead>
                        <tbody>{contexto.ofs.map((o) => <tr key={o.id}><td>{o.numero}</td><td>{dia(o.inicio)}</td><td className="num">{num(o.pendente)}</td></tr>)}</tbody></table></>}
                  </div></div></div>

                  <div className="erp-fieldset" id="ins-historico" style={{ margin: 0 }}><div className="erp-fieldset-head">Histórico do item {aberto.supplier_code ? "com o fornecedor" : ""} <span style={{ fontWeight: 400, opacity: 0.65 }}>— 12 meses: {contexto.resumo.lotes} lote(s), {contexto.resumo.aceitos} aceito(s), {contexto.resumo.rejeitados} com rejeição</span></div><div className="erp-fieldset-body"><div className="erp-field erp-c12" style={{ fontSize: 12.5 }}>
                    {contexto.historico.length === 0 ? <span className="erp-field-hint">Primeiro lote deste item{aberto.supplier_code ? " com este fornecedor" : ""}.</span> :
                      <div style={{ overflowX: "auto" }}><table className="erp-grid"><thead><tr><th>Lote</th><th>Decidido</th><th className="num">Qtd</th><th>Decisão</th><th className="num">Rejeitado</th></tr></thead>
                        <tbody>{contexto.historico.map((h) => <tr key={h.id} style={{ cursor: "pointer" }} onClick={() => void abrir(h.id)}><td>{h.numero}{h.pulado ? " (skip)" : ""}</td><td>{dia(h.em)}</td><td className="num">{num(h.quantidade)}</td>
                          <td><span className={`erp-badge ${ROTULO_DECISAO[h.decisao]?.[1] ?? ""}`}>{ROTULO_DECISAO[h.decisao]?.[0] ?? h.decisao}</span></td><td className="num">{h.rejeitada ? num(h.rejeitada) : "—"}</td></tr>)}</tbody></table></div>}
                  </div></div></div>

                  {contexto.fotos.length > 0 && <div className="erp-fieldset" id="ins-fotos" style={{ margin: 0 }}><div className="erp-fieldset-head">Fotos da chegada <span style={{ fontWeight: 400, opacity: 0.65 }}>— tiradas na conferência (VAVR0200)</span></div><div className="erp-fieldset-body">
                    <div className="erp-field erp-c12" style={{ display: "flex", flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
                      {contexto.fotos.map((f) => <div key={f.arquivo_id} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 2, width: 124, fontSize: 11 }}>
                        <FotoDaChegada lote={aberto.id} foto={f} onAbrir={() => void verFoto(f)} /><span style={{ textAlign: "center" }}>{f.legenda || f.nome}</span></div>)}
                    </div>
                  </div></div>}

                  {reprovado && <div className="erp-fieldset" id="ins-rejeicao" style={{ margin: 0, gridColumn: "1 / -1" }}><div className="erp-fieldset-head">Depois da rejeição</div><div className="erp-fieldset-body">
                    <div className="erp-field erp-c6" style={{ fontSize: 12.5 }}>
                      <label className="erp-label">Reclamação ao fornecedor</label>
                      {!contexto.divergencia ? <span className="erp-field-hint">{aberto.supplier_code && aberto.purchase_order_code ? "A divergência da reprovação ainda não foi registrada." : "Lote sem pedido de compra: não há fornecedor a cobrar por aqui."}</span>
                        : contexto.divergencia.reclamacao_numero ? <span>Reclamação nº <b>{contexto.divergencia.reclamacao_numero}</b> · {(contexto.divergencia.reclamacao_situacao ?? "").toLowerCase()} — acompanhe na VATC0320.</span>
                        : contexto.divergencia.situacao !== "PENDING" ? <span className="erp-field-hint">A divergência já foi decidida pelo comprador.</span>
                        : <><button type="button" className="erp-btn erp-btn-primary" id="ins-reclamar" disabled={busy} onClick={() => void reclamarDoFornecedor()}>Reclamar do fornecedor</button>
                          <span className="erp-field-hint">Se você não reclama ao fornecedor, a reprovação já aparece para o comprador em Divergências a reclamar (VATC0320).</span></>}
                    </div>
                    <div className="erp-field erp-c6" style={{ fontSize: 12.5 }}>
                      <label className="erp-label">Ação corretiva (CAPA)</label>
                      {contexto.capas.length > 0 ? <span>{contexto.capas.map((c) => `CAPA ${c.numero} · ${c.status.toLowerCase()}`).join("; ")} — conduza na VINS0500.</span>
                        : contexto.ncs.length === 0 ? <span className="erp-field-hint">A decisão não abriu não conformidade.</span>
                        : <button type="button" className="erp-btn" id="ins-capa" disabled={busy} onClick={() => void abrirCapaDoLote()}>Abrir CAPA com a não conformidade</button>}
                    </div>
                  </div></div>}
                </div>}

                {aberto.caracteristicas.length > 0 && !aberto.pulado && (
                  <div className="erp-fieldset"><div className="erp-fieldset-head">Resultados — unidades {daPagina[0] ?? 0} a {daPagina[daPagina.length - 1] ?? 0} de {unidades}</div><div className="erp-fieldset-body">
                    <div className="erp-field erp-c12" style={{ overflowX: "auto" }}>
                      <table className="erp-grid">
                        <thead><tr><th>Unidade</th>{aberto.caracteristicas.map((c) => (
                          <th key={c.id} title={c.instrumento ? `Instrumento: ${c.instrumento}` : undefined}>
                            {c.nome}{c.critica ? " ⚠" : ""}<br /><small style={{ fontWeight: 400 }}>{c.tipo === "VARIAVEL" ? `${c.minimo ?? "—"} a ${c.maximo ?? "—"} ${c.unidade ?? ""}` : "conforme?"}</small>
                            {c.instrumento && aberto.status === "ABERTO" && (
                              <select className="erp-input" aria-label={`Instrumento de ${c.nome}`} style={{ marginTop: 4, fontWeight: 400 }} value={instrPorCarac[c.id] ?? ""}
                                onChange={(e) => setInstrPorCarac((m) => ({ ...m, [c.id]: e.target.value }))}>
                                <option value="">instrumento ({normalizarGrupo(c.instrumento)})</option>
                                {instrumentos.filter((i) => i.grupo === normalizarGrupo(c.instrumento)).map((i) => <option key={i.id} value={i.id}>{i.codigo}</option>)}
                              </select>
                            )}
                          </th>))}</tr></thead>
                        <tbody>
                          {daPagina.map((u) => (
                            <tr key={u}>
                              <td style={{ fontWeight: 600 }}>{u}</td>
                              {aberto.caracteristicas.map((c) => {
                                const k = `${c.id}:${u}`;
                                const cel = celulas[k] ?? { valor: "", conforme: "" };
                                const gravado = conformeGravado(c.id, u);
                                const estilo = gravado === false ? { background: "#fde8e8" } : undefined;
                                return (
                                  <td key={c.id} style={estilo}>
                                    {c.tipo === "VARIAVEL"
                                      ? <>
                                        <input className="erp-input" style={{ minWidth: 80 }} inputMode="decimal" disabled={aberto.status !== "ABERTO"} value={cel.valor}
                                          aria-label={`Valor de ${c.nome}, amostra ${u}`}
                                          onChange={(e) => setCelulas((m) => ({ ...m, [k]: { ...cel, valor: e.target.value } }))} />
                                        {/* Sem mínimo e máximo o servidor não decide: o inspetor diz se está conforme. */}
                                        {semLimites(c) && (
                                          <select className="erp-input" style={{ marginTop: 4 }} disabled={aberto.status !== "ABERTO"} value={cel.conforme}
                                            aria-label={`Conformidade de ${c.nome}, amostra ${u}`}
                                            onChange={(e) => setCelulas((m) => ({ ...m, [k]: { ...cel, conforme: e.target.value as Celula["conforme"] } }))}>
                                            <option value="">conforme?</option><option value="S">Conforme</option><option value="N">Não conforme</option>
                                          </select>
                                        )}
                                      </>
                                      : <select className="erp-input" disabled={aberto.status !== "ABERTO"} value={cel.conforme}
                                        onChange={(e) => setCelulas((m) => ({ ...m, [k]: { ...cel, conforme: e.target.value as Celula["conforme"] } }))}>
                                        <option value="">—</option><option value="S">Conforme</option><option value="N">Não conforme</option>
                                      </select>}
                                  </td>
                                );
                              })}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <div className="erp-field erp-c12" style={{ display: "flex", gap: 8, alignItems: "center" }}>
                      <button className="erp-btn" onClick={() => setPagina((p) => Math.max(0, p - 1))} disabled={pagina === 0}>‹ Anteriores</button>
                      <span>Página {pagina + 1} de {paginas}</span>
                      <button className="erp-btn" onClick={() => setPagina((p) => Math.min(paginas - 1, p + 1))} disabled={pagina >= paginas - 1}>Próximas ›</button>
                      {aberto.status === "ABERTO" && <button className="erp-btn erp-btn-primary" onClick={() => void salvarResultados()} disabled={busy}>Gravar resultados</button>}
                    </div>
                  </div></div>
                )}

                <div className="erp-fieldset"><div className="erp-fieldset-head">Laudos do fornecedor — <span style={{ fontWeight: 400, opacity: 0.65 }}>{aberto.relatorios_fornecedor?.length ?? 0} vinculado(s)</span></div><div className="erp-fieldset-body">
                  <div className="erp-field erp-c12" style={{ overflowX: "auto" }}>
                    {laudos.length === 0 ? <p style={{ margin: 0 }}>Nenhum laudo recebido {aberto.supplier_code ? `do fornecedor ${aberto.supplier_code} para este item` : "dos fornecedores deste item"}.</p> : (
                      <table className="erp-grid">
                        <thead><tr><th>Laudo</th><th>Fornecedor</th><th>Data</th><th>Situação</th><th>Arquivo</th><th>Observação</th><th /></tr></thead>
                        <tbody>
                          {laudos.map((q) => {
                            const vinculado = aberto.relatorios_fornecedor?.includes(q.id) ?? false;
                            return (
                              <tr key={q.id}>
                                <td>{q.id}{vinculado ? <span className="erp-badge erp-badge-green" style={{ marginLeft: 4 }}>vinculado</span> : null}</td>
                                <td>{q.fornecedor}</td>
                                <td>{q.registered_on ? new Date(`${q.registered_on.slice(0, 10)}T12:00:00`).toLocaleDateString("pt-BR") : "—"}</td>
                                <td>{q.status}</td>
                                <td>{q.has_attachment ? <button type="button" className="erp-btn" onClick={() => { void downloadItemSupplierQualityReport(q.id, q.file_name || `laudo-${q.id}`).catch((e) => setFeedback({ type: "error", message: errMessage(e) })); }}>{q.file_name || "baixar"}</button> : "—"}</td>
                                <td>{q.notes || "—"}</td>
                                <td>{aberto.status === "ABERTO" && <button type="button" className="erp-btn" disabled={busy} onClick={() => void alternarLaudo(q, vinculado)}>{vinculado ? "Desvincular" : "Vincular"}</button>}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    )}
                  </div>
                  {aberto.status === "ABERTO" && aberto.supplier_code ? (<>
                    <div className="erp-field erp-c5"><label className="erp-label" htmlFor="lote-laudo-arq">Juntar o laudo que veio com o material</label>
                      <input id="lote-laudo-arq" key={recarregarLaudos} className="erp-input" type="file" accept="application/pdf,image/png,image/jpeg" onChange={(e) => setNovoLaudo((x) => ({ ...x, arquivo: e.target.files?.[0] }))} /></div>
                    <div className="erp-field erp-c5"><label className="erp-label">Observação</label>
                      <input className="erp-input" value={novoLaudo.obs} maxLength={500} placeholder="ex.: certificado de corrida, nº do laudo" onChange={(e) => setNovoLaudo((x) => ({ ...x, obs: e.target.value }))} /></div>
                    <div className="erp-field erp-c2" style={{ justifyContent: "flex-end" }}><button type="button" className="erp-btn erp-btn-primary" disabled={busy || !novoLaudo.arquivo} onClick={() => void juntarLaudo()}>{novoLaudo.progresso || "Juntar laudo"}</button></div>
                  </>) : null}
                </div></div>

                {aberto.status === "ABERTO" && (
                  <div className="erp-fieldset"><div className="erp-fieldset-head">Decisão de uso</div><div className="erp-fieldset-body">
                    {!podeDecidir && <div className="erp-field erp-c12"><div className="erp-feedback info">A decisão de uso exige a permissão Aprovar do módulo Qualidade.</div></div>}
                    <div className="erp-field erp-c12" style={{ display: "flex", gap: 8 }}>
                      <button className="erp-btn" onClick={() => preencher("aceitar")}>Aceitar tudo</button>
                      <button className="erp-btn" onClick={() => preencher("rejeitar")}>Rejeitar tudo</button>
                      <small style={{ alignSelf: "center" }}>As partes precisam somar {num(aberto.quantidade)}.</small>
                    </div>
                    {linhaDecisao("Aceita", "aceita", "dAceito", disponiveis)}
                    {linhaDecisao("Restrita", "restrita", "dRestrito", disponiveis)}
                    {linhaDecisao("Retrabalho", "retrabalho", "dRetrabalho", naoInspecao)}
                    {linhaDecisao("Rejeitada", "rejeitada", "dRejeitado", rejeicao)}
                    {linhaDecisao("Sucata", "sucata", "dSucata", naoInspecao, "vazio = baixa")}
                    <div className="erp-field erp-c3"><label className="erp-label">Tratamento</label>
                      <select className="erp-input" value={dec.tratamento} onChange={(e) => setDec((x) => ({ ...x, tratamento: e.target.value }))}>
                        {TRATAMENTOS.map(([v, r]) => <option key={v} value={v}>{r}</option>)}
                      </select></div>
                    <div className="erp-field erp-c6"><label className="erp-label">Motivo</label>
                      <input className="erp-input" value={dec.motivo} onChange={(e) => setDec((x) => ({ ...x, motivo: e.target.value }))} placeholder="Obrigatório quando nem tudo é aceito sem restrição" /></div>
                    <div className="erp-field erp-c3"><label className="erp-label">&nbsp;</label>
                      <label className="erp-check"><input type="checkbox" checked={dec.afetaIQF} onChange={(e) => setDec((x) => ({ ...x, afetaIQF: e.target.checked }))} /> Conta no IQF do fornecedor</label></div>
                    <div className="erp-field erp-c12" style={{ display: "flex", gap: 8, alignItems: "center" }}>
                      <button className="erp-btn erp-btn-primary" onClick={() => void decidir()} disabled={busy || !podeDecidir}>Registrar decisão</button>
                      <label className="erp-check"><input type="checkbox" checked={dec.producaoIrregular} onChange={(e) => setDec((x) => ({ ...x, producaoIrregular: e.target.checked }))} /> Produção irregular (volta a atenuada para normal)</label>
                    </div>
                  </div></div>
                )}

                {aberto.status === "DECIDIDO" && aberto.decisao && (
                  <div className="erp-fieldset"><div className="erp-fieldset-head">Decisão de uso — <span className={`erp-badge ${ROTULO_DECISAO[aberto.decisao.decisao][1]}`}>{ROTULO_DECISAO[aberto.decisao.decisao][0]}</span></div><div className="erp-fieldset-body"><div className="erp-field erp-c12">
                    <table className="erp-grid">
                      <thead><tr><th>Parte</th><th className="num">Quantidade</th><th>Destino</th></tr></thead>
                      <tbody>
                        {([["Aceita", aberto.decisao.qtd_aceita, aberto.decisao.destino_aceito], ["Restrita", aberto.decisao.qtd_restrita, aberto.decisao.destino_restrito],
                          ["Retrabalho", aberto.decisao.qtd_retrabalho, aberto.decisao.destino_retrabalho], ["Rejeitada", aberto.decisao.qtd_rejeitada, aberto.decisao.destino_rejeitado],
                          ["Sucata", aberto.decisao.qtd_sucata, aberto.decisao.destino_sucata]] as [string, number, number | undefined][])
                          .filter(([, q]) => q > 0).map(([p, q, d]) => (
                            <tr key={p}><td>{p}</td><td className="num">{num(q)}</td><td>{aberto.warehouse_id ? (d ? nomeAlmox(d) : p === "Sucata" ? "baixada" : "—") : "—"}</td></tr>
                          ))}
                      </tbody>
                    </table>
                    <p style={{ margin: "8px 0 0" }}>
                      {aberto.decisao.tratamento ? <>Tratamento: <b>{aberto.decisao.tratamento.toLowerCase()}</b>. </> : null}
                      {aberto.decisao.motivo ? <>Motivo: {aberto.decisao.motivo}. </> : null}
                      Decidido em {dataHora(aberto.decisao.decided_at)}{aberto.decisao.afeta_iqf ? "" : " · fora do IQF"}.
                    </p>
                  </div></div></div>
                )}

                {aberto.status === "ABERTO" && (
                  <div className="erp-fieldset"><div className="erp-fieldset-head">Cancelar o lote</div><div className="erp-fieldset-body">
                    <div className="erp-field erp-c8"><label className="erp-label">Motivo</label>
                      <input className="erp-input" value={motivoCancel} onChange={(e) => setMotivoCancel(e.target.value)} placeholder="Só para lote cuja entrada foi estornada (ou sem estoque retido)" /></div>
                    <div className="erp-field erp-c2"><label className="erp-label">&nbsp;</label>
                      <button className="erp-btn erp-btn-danger" onClick={() => void cancelar()} disabled={busy || !motivoCancel.trim() || !pode("EXCLUIR")}>Cancelar lote</button></div>
                  </div></div>
                )}
              </>
            )}
          </div></section>
        </div>
      </div>
    </div>
  );
}

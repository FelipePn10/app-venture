import { EntityName } from "@/components/ui/EntityName";
import { usePode } from "@/store/acessoStore";
import { LaudosVinculoPanel } from "./LaudosVinculoPanel";
import { useRef, useState } from "react";
import {
  type ItemSupplierDTO, type ItemSupplierBlockEvent, type ItemSupplierSituacao,
  listItemSuppliers, listItemSuppliersBySupplier, upsertItemSupplier, deleteItemSupplier,
  blockItemSupplier, unblockItemSupplier, clearLearnedItemSupplier, listItemSupplierBlockHistory,
} from "@/services/purchasingMasterService";
import { errMessage } from "@/services/fiscalShared";
import { ExportButton } from "@/components/ui/ExportButton";
import { LookupField } from "@/components/ui/LookupField";
import { confirmar, pedirTexto } from "@/components/ui/dialogos";
import { loadItems, loadItemMasks, loadSuppliers } from "@/services/lookups";
import { iqfResumos, type IQFResumo } from "@/services/procurementService";
import { ClasseIqf } from "@/components/screens/inspecao/iqfClasse";

type FeedbackState = { type: "success" | "error" | "info" | "warn"; message: string } | null;
const EMPTY: ItemSupplierDTO = { item_code: "", supplier_code: 0, ranking: 1 };

const SITUACAO: Record<ItemSupplierSituacao, { rotulo: string; classe: string }> = {
  VIGENTE: { rotulo: "Vigente", classe: "ok" },
  BLOQUEADO: { rotulo: "Bloqueado", classe: "err" },
  VENCIDO: { rotulo: "Vencido", classe: "warn" },
  FUTURO: { rotulo: "Ainda não vigente", classe: "info" },
};

const numOuVazio = (v: string): number | undefined => (v.trim() === "" ? undefined : Number(v.replace(",", ".")));
const dataBR = (iso?: string): string => (iso ? new Date(iso).toLocaleString("pt-BR") : "");
const fmtIqf = (n?: number | null) => (n == null ? "—" : n.toLocaleString("pt-BR", { maximumFractionDigits: 1 }));
// IQF (VAVF0300): A aprovado, B com ressalva, C restrito, D reprovado.
function BadgeIqf({ r }: { r?: IQFResumo }): JSX.Element | null {
  if (!r) return null;
  return <ClasseIqf classe={r.classe} iqf={r.iqf} emAvaliacao={r.em_avaliacao} prefixo
    situacao={r.classe ? `${r.situacao}: IQF ${fmtIqf(r.iqf)} em ${r.recebimentos} recebimento(s)${r.rnc ? `, ${r.rnc} RNC` : ""}` : r.situacao} />;
}
type Modo = "item" | "fornecedor";

// Uma frase com o efeito da política no planejamento, para conferir o que foi digitado.
function resumoDaPolitica(f: ItemSupplierDTO): string {
  const partes: string[] = [];
  if (f.lead_time_days) partes.push(`o pedido é sugerido ${f.lead_time_days} dia(s) útil(eis) antes da necessidade`);
  if (f.min_order_qty) partes.push(`nunca abaixo de ${f.min_order_qty.toLocaleString("pt-BR")}`);
  if (f.order_multiple) partes.push(`arredondado para múltiplos de ${f.order_multiple.toLocaleString("pt-BR")}`);
  if (f.quota_percent) partes.push(`este fornecedor recebe cerca de ${f.quota_percent.toLocaleString("pt-BR")}% das compras do item`);
  return partes.length ? partes.join("; ") + "." : "";
}

export function Vsup0130Page(): JSX.Element {
  const [item, setItem] = useState<string | undefined>(undefined);
  const [list, setList] = useState<ItemSupplierDTO[]>([]);
  const [form, setForm] = useState<ItemSupplierDTO>(EMPTY);
  const [historico, setHistorico] = useState<ItemSupplierBlockEvent[]>([]);
  const [feedback, setFeedback] = useState<FeedbackState>(null);
  const [busy, setBusy] = useState(false);
  // Item cuja lista está na tela (null = ainda não carregou). Separa "item sem
  // fornecedor" de "não carregado"; o pedido conta para descartar resposta
  // atrasada de um item anterior.
  const [carregado, setCarregado] = useState<string | null>(null);
  const [iqf, setIqf] = useState<Map<number, IQFResumo>>(new Map());
  const pedido = useRef(0);
  // Consulta por fornecedor: os itens que ele fornece.
  const [modo, setModo] = useState<Modo>("item");
  const [fornecedor, setFornecedor] = useState<number | undefined>(undefined);
  const [itensDoFornecedor, setItensDoFornecedor] = useState<ItemSupplierDTO[] | null>(null);
  const [iqfDoFornecedor, setIqfDoFornecedor] = useState<IQFResumo | undefined>(undefined);

  async function carregarFornecedor(codigo: number | undefined) {
    setItensDoFornecedor(null); setIqfDoFornecedor(undefined);
    if (!codigo) return;
    const meu = ++pedido.current;
    setBusy(true); setFeedback(null);
    try {
      const l = await listItemSuppliersBySupplier(codigo);
      if (meu !== pedido.current) return;
      setItensDoFornecedor(l);
      iqfResumos([codigo]).then((m) => { if (meu === pedido.current) setIqfDoFornecedor(m.get(codigo)); }).catch(() => undefined);
    } catch (e) {
      if (meu === pedido.current) setFeedback({ type: "error", message: errMessage(e) });
    } finally { if (meu === pedido.current) setBusy(false); }
  }
  function abrirNoItem(v: ItemSupplierDTO) {
    setModo("item"); setItem(v.item_code); setForm(EMPTY); setHistorico([]); setCarregado(null); pedido.current++;
    void carregar(v.id, v.item_code);
  }

  async function carregar(manter?: number, codigo: string | undefined = item) {
    if (!codigo) { setFeedback({ type: "error", message: "Selecione o item." }); return; }
    const meu = ++pedido.current;
    setBusy(true);
    try {
      const l = await listItemSuppliers(codigo);
      if (meu !== pedido.current) return;
      setList(l);
      setCarregado(codigo);
      // O IQF é complementar: sem ele a tela continua (ex.: sem recebimento).
      iqfResumos(l.map((x) => x.supplier_code)).then((m) => { if (meu === pedido.current) setIqf(m); }).catch(() => setIqf(new Map()));
      const sel = manter ? l.find((x) => x.id === manter) : undefined;
      if (sel) await selecionar(sel);
      else {
        // Formulário de vínculo novo: no fim da fila (ranking 1 tomaria o preferencial).
        const proximo = l.length ? Math.max(...l.map((x) => x.ranking)) + 1 : 1;
        setForm((f) => (f.id && !manter ? f : { ...EMPTY, ranking: proximo, is_preferred: l.length === 0 }));
      }
    } catch (e) {
      if (meu === pedido.current) setFeedback({ type: "error", message: errMessage(e) });
    } finally { if (meu === pedido.current) setBusy(false); }
  }
  async function selecionar(s: ItemSupplierDTO) {
    setForm({ ...s });
    setHistorico([]);
    if (s.id) {
      try { setHistorico(await listItemSupplierBlockHistory(s.id)); } catch { /* histórico é complementar */ }
    }
  }
  // Vínculo novo entra no fim da fila: com ranking 1 ele viraria o preferencial
  // e tiraria o lugar do atual sem ninguém pedir.
  const novoVinculo = (): ItemSupplierDTO => ({ ...EMPTY, ranking: list.length ? Math.max(...list.map((x) => x.ranking)) + 1 : 1, is_preferred: list.length === 0 });
  const setF = <K extends keyof ItemSupplierDTO>(k: K, v: ItemSupplierDTO[K]) => { setForm((p) => ({ ...p, [k]: v })); setFeedback(null); };

  async function salvar() {
    if (!item || !form.supplier_code) { setFeedback({ type: "error", message: "Item e fornecedor são obrigatórios." }); return; }
    setBusy(true); setFeedback(null);
    try {
      const salvo = await upsertItemSupplier({ ...form, item_code: item });
      setFeedback({ type: "success", message: "Vínculo salvo." });
      await carregar(salvo.id);
    } catch (e) { setFeedback({ type: "error", message: errMessage(e) }); } finally { setBusy(false); }
  }
  async function remover(s: ItemSupplierDTO) {
    if (!s.id) return;
    const ok = await confirmar({
      titulo: "Excluir vínculo",
      mensagem: "O fornecedor deixa de ser fonte deste item. Se chegar nova nota fiscal dele com este item, o vínculo volta sozinho. Para impedir as compras deste fornecedor e manter o histórico, use Bloquear.",
      assunto: `Fornecedor ${s.supplier_code}`, rotulo: "Excluir", tom: "perigo",
    });
    if (!ok) return;
    setBusy(true); setFeedback(null);
    try { await deleteItemSupplier(s.id); if (form.id === s.id) setForm(EMPTY); await carregar(); } catch (e) { setFeedback({ type: "error", message: errMessage(e) }); } finally { setBusy(false); }
  }
  // Levantar o bloqueio do item×fornecedor é de quem aprova em Suprimentos.
  const podeDesbloquear = usePode("suprimentos", "APROVAR");
  async function alternarBloqueio() {
    if (!form.id) return;
    const bloquear = !form.blocked;
    const motivo = await pedirTexto({
      titulo: bloquear ? "Bloquear fornecedor deste item" : "Desbloquear fornecedor deste item",
      mensagem: bloquear
        ? "Bloqueado, o fornecedor não é sugerido pelo planejamento e não pode entrar em pedido de compra nem em remessa ao terceiro deste item. O histórico fica guardado."
        : "O fornecedor volta a ser fonte deste item.",
      assunto: `Fornecedor ${form.supplier_code}`,
      rotulo: "Motivo", multilinha: true, minimo: 3,
      rotuloConfirmar: bloquear ? "Bloquear" : "Desbloquear",
    });
    if (motivo === null) return;
    setBusy(true); setFeedback(null);
    try {
      await (bloquear ? blockItemSupplier(form.id, motivo) : unblockItemSupplier(form.id, motivo));
      setFeedback({ type: "success", message: bloquear ? "Fornecedor bloqueado para este item." : "Fornecedor desbloqueado." });
      await carregar(form.id);
    } catch (e) { setFeedback({ type: "error", message: errMessage(e) }); } finally { setBusy(false); }
  }
  async function limparAprendido() {
    if (!form.id) return;
    const ok = await confirmar({
      titulo: "Limpar identificação do fornecedor",
      mensagem: "Apaga o código e a descrição que a entrada de nota fiscal ligou a este item. A próxima nota deste fornecedor com esse código volta a pedir a escolha do item.",
      assunto: [form.supplier_item_code, form.supplier_item_desc].filter(Boolean).join(" — "),
      rotulo: "Limpar", tom: "aviso",
    });
    if (!ok) return;
    setBusy(true); setFeedback(null);
    try { await clearLearnedItemSupplier(form.id); setFeedback({ type: "success", message: "Identificação limpa." }); await carregar(form.id); }
    catch (e) { setFeedback({ type: "error", message: errMessage(e) }); } finally { setBusy(false); }
  }

  const cotaTotal = list.filter((s) => s.quota_percent).reduce((t, s) => t + (s.quota_percent ?? 0), 0);
  const vigentes = list.filter((s) => (s.situacao ?? "VIGENTE") === "VIGENTE").length;

  return (
    <div className="erp-screen">
      <header className="erp-titlebar">
        <div className="erp-brand"><div className="erp-brand-logo">V</div></div>
        <nav className="erp-crumbs">
          <span className="erp-crumb-mut">Suprimento</span>
          <span className="erp-crumb-sep">›</span>
          <span className="erp-crumb-cur">Fornecedor Preferencial por Item</span>
          <span className="erp-crumb-code">VSUP0130</span>
        </nav>
        <div className="erp-titlebar-spacer" />
        <span className="erp-titlebar-meta">Sem fornecedor vigente o item não pode ser comprado nem enviado ao terceiro</span>
      </header>

      <div className="erp-toolbar">
        <div className="erp-tgroup">
          <span className="erp-tgroup-label">Consultar por</span>
          <button className={`erp-btn erp-btn-sm${modo === "item" ? " erp-btn-primary" : ""}`} onClick={() => setModo("item")}>Item</button>
          <button className={`erp-btn erp-btn-sm${modo === "fornecedor" ? " erp-btn-primary" : ""}`} onClick={() => setModo("fornecedor")}>Fornecedor</button>
        </div>
        {modo === "fornecedor" && <div className="erp-tgroup">
          <span className="erp-tgroup-label">Fornecedor</span>
          <div className="erp-tlookup" style={{ minWidth: 300 }}><LookupField value={fornecedor} loader={loadSuppliers} entityLabel="fornecedor" placeholder="Selecionar fornecedor" onChange={(c) => { const n = c ? Number(c) : undefined; setFornecedor(n); void carregarFornecedor(n); }} /></div>
        </div>}
        {modo === "item" && <div className="erp-tgroup">
          <span className="erp-tgroup-label">Item</span>
          <div className="erp-tlookup"><LookupField value={item} loader={loadItems} entityLabel="item" placeholder="Selecionar item" onChange={(c) => { setItem(c); setList([]); setIqf(new Map()); setForm(EMPTY); setHistorico([]); setCarregado(null); setFeedback(null); pedido.current++; if (c) void carregar(undefined, c); }} /></div>
          <button className="erp-btn erp-btn-dark" onClick={() => void carregar()} disabled={busy || !item}>{busy && <span className="erp-spin" />}Carregar</button>
        </div>}
        <div className="erp-tspacer" />
        <div className="erp-tgroup"><ExportButton title="VSUP0130 — Fornecedor Preferencial por Item" filename="vsup0130" /></div>
      </div>

      <div className="erp-content">
        {feedback && <div className={`erp-feedback ${feedback.type}`}>{busy && <span className="erp-spin" />}{feedback.message}</div>}
        {modo === "fornecedor" && <section className="erp-detail-panel">
          <div className="erp-tabs"><button className="erp-tab active">Itens fornecidos{itensDoFornecedor ? ` (${itensDoFornecedor.length})` : ""}</button></div>
          <div className="erp-detail-body">
            {!fornecedor && <div className="erp-list-empty">Selecione o fornecedor na barra.</div>}
            {fornecedor && iqfDoFornecedor && <div className="erp-fieldset"><div className="erp-fieldset-head">Desempenho do fornecedor (IQF)</div><div className="erp-fieldset-body">
              <div className="erp-field erp-c3"><label className="erp-label">IQF</label><div style={{ display: "flex", gap: 8, alignItems: "baseline" }}><strong style={{ fontSize: 20 }}>{fmtIqf(iqfDoFornecedor.iqf)}</strong><BadgeIqf r={iqfDoFornecedor} /></div></div>
              <div className="erp-field erp-c9"><span className="erp-field-hint" style={{ marginTop: 22, display: "block" }}>{iqfDoFornecedor.recebimentos} recebimento(s) avaliado(s) na janela do IQF. {iqfDoFornecedor.classe === "C" || iqfDoFornecedor.classe === "D" ? "Classe restrita: reavalie o ranking e a cota dos itens abaixo." : ""}</span></div>
            </div></div>}
            {fornecedor && itensDoFornecedor && <table className="erp-table">
              <thead><tr><th>Item</th><th>Máscara</th><th>Situação</th><th className="num">Ranking</th><th className="num">Cota</th><th className="num">Entrega</th><th>Código no fornecedor</th></tr></thead>
              <tbody>
                {itensDoFornecedor.length === 0 && <tr><td colSpan={7} className="erp-grid-empty">O fornecedor não é fonte vigente de nenhum item.</td></tr>}
                {itensDoFornecedor.map((v) => <tr key={v.id} style={{ cursor: "pointer" }} title="Abrir o vínculo no item" onClick={() => abrirNoItem(v)}>
                  <td><EntityName code={v.item_code} loader={loadItems} /></td><td>{v.mask || "—"}</td>
                  <td>{SITUACAO[v.situacao ?? "VIGENTE"].rotulo}{v.is_preferred ? " · preferencial" : ""}</td>
                  <td className="num">{v.ranking}</td><td className="num">{v.quota_percent ? `${v.quota_percent}%` : "—"}</td>
                  <td className="num">{v.lead_time_days ? `${v.lead_time_days} d` : "—"}</td><td>{v.supplier_item_code || "—"}</td>
                </tr>)}
              </tbody>
            </table>}
            {fornecedor && itensDoFornecedor && <span className="erp-field-hint">Vínculos ativos e não vencidos. Clique no item para abrir o vínculo e mudar ranking, cota ou bloqueio.</span>}
          </div>
        </section>}
        {modo === "item" && carregado && carregado === item && vigentes === 0 && (
          <div className="erp-feedback warn">{list.length === 0 ? "Item sem fornecedor" : "Nenhum fornecedor vigente"}: o item não pode entrar em pedido de compra nem em remessa ao terceiro, e o planejamento não sabe de quem comprar. Vincule um fornecedor ao lado.</div>
        )}
        {modo === "item" && <div className="erp-main">
          <aside className="erp-list-panel">
            <div className="erp-panel-head">
              <span className="erp-panel-title">Fornecedores do item</span>
              <span className="erp-count">{list.length}</span>
            </div>
            <div className="erp-list">
              {list.length === 0 && (carregado
                ? <div className="erp-list-empty">Nenhum fornecedor vinculado a este item.</div>
                : <div className="erp-list-empty">Selecione um item.</div>)}
              {[...list].sort((a, b) => Number(!!b.is_preferred) - Number(!!a.is_preferred) || a.ranking - b.ranking).map((s) => {
                const sit = SITUACAO[s.situacao ?? "VIGENTE"];
                return (
                  <div key={s.id} className={`erp-list-row${form.id === s.id ? " sel" : ""}`} onClick={() => void selecionar(s)}>
                    <span className="erp-list-code"><EntityName code={s.supplier_code} loader={loadSuppliers} /></span>
                    <span className="erp-list-sub">{s.supplier_item_desc || s.supplier_item_code || "—"}</span>
                    <div className="erp-list-meta">
                      {s.is_preferred ? <span className="erp-badge ok">Preferencial</span> : <span className="erp-badge draft">Ranking {s.ranking}</span>}
                      {sit.rotulo !== "Vigente" && <span className={`erp-badge ${sit.classe}`}>{sit.rotulo}</span>}
                      {s.mask ? <span className="erp-badge info" title="Vale só para esta máscara do item">Máscara {s.mask}</span> : null}
                      {s.quota_percent ? <span className="erp-badge info">Cota {s.quota_percent}%</span> : null}
                      {s.lead_time_days ? <span className="erp-badge draft">{s.lead_time_days} dias</span> : null}
                      <BadgeIqf r={iqf.get(s.supplier_code)} />
                      <button className="erp-btn erp-btn-danger erp-btn-sm" style={{ marginLeft: "auto" }} onClick={(e) => { e.stopPropagation(); void remover(s); }} disabled={busy}>Excluir</button>
                    </div>
                  </div>
                );
              })}
            </div>
          </aside>

          <section className="erp-detail-panel">
            <div className="erp-tabs"><button className="erp-tab active">{form.id ? "Vínculo do fornecedor" : "Vincular fornecedor"}</button>{form.id ? <button className="erp-tab" onClick={() => { setForm(novoVinculo()); setHistorico([]); }}>+ Novo vínculo</button> : null}</div>
            <div className="erp-detail-body">
              {!form.id && list.length > 1 && (
                <div className="erp-fieldset">
                  <div className="erp-fieldset-head">Comparativo dos fornecedores do item</div>
                  <div className="erp-fieldset-body"><div className="erp-field erp-c12">
                    <table className="erp-table">
                      <thead><tr><th>Fornecedor</th><th>Situação</th><th className="num">Ranking</th><th className="num">Cota</th><th className="num">Entrega</th><th className="num">Pontualidade</th><th className="num">Qualidade</th><th className="num">IQF</th><th>Classe</th></tr></thead>
                      <tbody>{[...list].sort((a, b) => a.ranking - b.ranking).map((s) => { const r = iqf.get(s.supplier_code); return (
                        <tr key={s.id} style={{ cursor: "pointer" }} onClick={() => void selecionar(s)}>
                          <td><EntityName code={s.supplier_code} loader={loadSuppliers} /></td><td>{SITUACAO[s.situacao ?? "VIGENTE"].rotulo}{s.is_preferred ? " · preferencial" : ""}</td>
                          <td className="num">{s.ranking}</td><td className="num">{s.quota_percent ? `${s.quota_percent}%` : "—"}</td><td className="num">{s.lead_time_days ? `${s.lead_time_days} d` : "—"}</td>
                          <td className="num">{fmtIqf(r?.prazo)}</td><td className="num">{fmtIqf(r?.qualidade)}</td><td className="num"><strong>{fmtIqf(r?.iqf)}</strong></td><td><BadgeIqf r={r} /></td>
                        </tr>); })}</tbody>
                    </table>
                    <span className="erp-field-hint">IQF da janela configurada na VAVF0300 (prazo, quantidade, qualidade, preço, documentação e atendimento de cada recebimento). Use-o para decidir o ranking e a cota.</span>
                  </div></div>
                </div>
              )}
              {form.id && form.is_preferred && ["C", "D"].includes(iqf.get(form.supplier_code)?.classe ?? "") && (
                <div className="erp-feedback warn">O fornecedor preferencial está na classe {iqf.get(form.supplier_code)?.classe} do IQF ({iqf.get(form.supplier_code)?.situacao.toLowerCase()}): reavalie o ranking ou a homologação na VAVF0300.</div>
              )}
              {form.blocked && (
                <div className="erp-feedback error">Bloqueado{form.blocked_at ? ` em ${dataBR(form.blocked_at)}` : ""}: {form.blocked_reason}</div>
              )}
              <div className="erp-fieldset">
                <div className="erp-fieldset-head">Vínculo item × fornecedor</div>
                <div className="erp-fieldset-body">
                  <div className={`erp-field ${form.id ? "erp-c6" : "erp-c4"}`}>
                    <label className="erp-label erp-req">Fornecedor</label>
                    <LookupField value={form.supplier_code || undefined} loader={loadSuppliers} entityLabel="fornecedor" placeholder="Selecionar fornecedor" disabled={!!form.id} onChange={(c) => setF("supplier_code", c ?? 0)} />
                    {form.id ? <span className="erp-field-hint">Para outro fornecedor, use <strong>+ Novo vínculo</strong>.{form.mask ? ` Vale só para a máscara ${form.mask}.` : ""}</span> : null}
                  </div>
                  {!form.id && <div className="erp-field erp-c3"><label className="erp-label">Máscara (opcional)</label>
                    <LookupField value={form.mask || undefined} loader={loadItemMasks} entityLabel="máscara" placeholder="Todas as máscaras" clearable onChange={(c) => setF("mask", c ? String(c) : "")} />
                    <span className="erp-field-hint">Em branco: vale para o item com qualquer máscara.</span></div>}
                  <div className="erp-field erp-c2"><label className="erp-label" title="Ordem de preferência entre os fornecedores do item. 1 = o primeiro.">Ranking (1 = primeiro)</label><input className="erp-input num" type="number" min={1} step={1} value={form.ranking} onChange={(e) => { const r = Math.max(1, Math.trunc(Number(e.target.value) || 1)); setF("ranking", r); setF("is_preferred", r === 1); }} />
                    <span className="erp-field-hint">1 é o preferencial: só um fornecedor do item fica com 1.</span></div>
                  <div className={`erp-field ${form.id ? "erp-c4" : "erp-c3"}`}><label className="erp-check" style={{ marginTop: 22 }} title="O primeiro a ser sugerido pelo planejamento, antes do ranking"><input type="checkbox" checked={!!form.is_preferred} onChange={(e) => { setF("is_preferred", e.target.checked); setF("ranking", e.target.checked ? 1 : Math.max(2, form.ranking)); }} /> Fornecedor preferencial</label></div>
                </div>
              </div>

              <div className="erp-fieldset">
                <div className="erp-fieldset-head">Como o planejamento compra deste fornecedor</div>
                <div className="erp-fieldset-body">
                  <div className="erp-field erp-c12"><span className="erp-field-hint" style={{ display: "block" }}>
                    Estes campos são usados pelo <strong>planejamento (MRP)</strong> quando ele sugere uma compra deste item com este fornecedor.
                    Todos são opcionais: em branco, o planejamento usa o que está no cadastro do item. Não mudam o pedido digitado à mão.
                  </span></div>
                  <div className="erp-field erp-c3">
                    <label className="erp-label">Prazo de entrega (dias úteis)</label>
                    <input className="erp-input num" type="number" min={0} step={1} placeholder="o do item" value={form.lead_time_days ?? ""} onChange={(e) => { const v = numOuVazio(e.target.value); setF("lead_time_days", v === undefined ? undefined : Math.max(0, Math.trunc(v))); }} />
                    <span className="erp-field-hint">Quanto tempo ele leva para entregar. Ex.: 10 — o planejamento sugere o pedido 10 dias úteis (calendário industrial) antes da data em que o material é necessário.</span>
                  </div>
                  <div className="erp-field erp-c3">
                    <label className="erp-label">Quantidade mínima por pedido</label>
                    <input className="erp-input num" type="number" min={0} step="any" placeholder="sem mínimo" value={form.min_order_qty ?? ""} onChange={(e) => setF("min_order_qty", numOuVazio(e.target.value))} />
                    <span className="erp-field-hint">O menor pedido que ele aceita, na unidade de estoque. Ex.: 100 — se faltarem 30, a sugestão é de 100.</span>
                  </div>
                  <div className="erp-field erp-c3">
                    <label className="erp-label">Vende em múltiplos de</label>
                    <input className="erp-input num" type="number" min={0} step="any" placeholder="qualquer quantidade" value={form.order_multiple ?? ""} onChange={(e) => setF("order_multiple", numOuVazio(e.target.value))} />
                    <span className="erp-field-hint">Caixa, rolo ou fardo fechado. Ex.: 25 — uma necessidade de 110 vira sugestão de 125.</span>
                  </div>
                  <div className="erp-field erp-c3">
                    <label className="erp-label">Parte das compras (%)</label>
                    <input className="erp-input num" type="number" min={0} max={100} step="any" placeholder="fora da divisão" value={form.quota_percent ?? ""} onChange={(e) => setF("quota_percent", numOuVazio(e.target.value))} />
                    <span className="erp-field-hint">Para dividir o item entre fornecedores. Ex.: 70 aqui e 30 no outro — ao longo do tempo, 70% das compras vão para este. Em branco: a escolha segue o ranking.</span>
                  </div>
                  {resumoDaPolitica(form) && <div className="erp-field erp-c12"><div className="erp-feedback info" style={{ margin: 0 }}><strong>Na prática:</strong> {resumoDaPolitica(form)}</div></div>}
                  {cotaTotal > 0 && Math.abs(cotaTotal - 100) > 0.001 && <div className="erp-field erp-c12"><span className="erp-field-hint">As partes dos fornecedores deste item somam {cotaTotal}% (não pode passar de 100%). Abaixo de 100, o planejamento reparte na proporção: 60 e 30 viram 2/3 e 1/3.</span></div>}
                </div>
              </div>

              <div className="erp-fieldset">
                <div className="erp-fieldset-head">Vigência</div>
                <div className="erp-fieldset-body">
                  <div className="erp-field erp-c3"><label className="erp-label">Válido de</label><input className="erp-input" type="date" value={form.valid_from ?? ""} onChange={(e) => setF("valid_from", e.target.value || undefined)} /></div>
                  <div className="erp-field erp-c3"><label className="erp-label">Válido até</label><input className="erp-input" type="date" value={form.valid_until ?? ""} onChange={(e) => setF("valid_until", e.target.value || undefined)} /></div>
                  <div className="erp-field erp-c6"><span className="erp-field-hint" style={{ marginTop: 22, display: "block" }}>Fora da vigência o fornecedor não é fonte do item. Em branco: sem limite.</span></div>
                </div>
              </div>

              <div className="erp-fieldset">
                <div className="erp-fieldset-body">
                  <div className="erp-field erp-c12" style={{ display: "flex", gap: 8 }}>
                    <button className="erp-btn erp-btn-primary" onClick={() => void salvar()} disabled={busy}>{busy && <span className="erp-spin" />}Salvar vínculo</button>
                    {form.id ? <button className={`erp-btn ${form.blocked ? "" : "erp-btn-danger"}`} onClick={() => void alternarBloqueio()} disabled={busy || (form.blocked && !podeDesbloquear)} title={form.blocked && !podeDesbloquear ? "Desbloquear é de quem tem a permissão de aprovar em Suprimentos" : undefined}>{form.blocked ? "Desbloquear" : "Bloquear"}</button> : null}
                  </div>
                </div>
              </div>

              {form.id ? (
                <div className="erp-fieldset">
                  <div className="erp-fieldset-head">Identificação na nota do fornecedor</div>
                  <div className="erp-fieldset-body">
                    <div className="erp-field erp-c3"><label className="erp-label">Código no fornecedor</label><input className="erp-input" value={form.supplier_item_code ?? ""} readOnly /></div>
                    <div className="erp-field erp-c7"><label className="erp-label">Descrição no fornecedor</label><input className="erp-input" value={form.supplier_item_desc ?? ""} readOnly /></div>
                    <div className="erp-field erp-c2"><button className="erp-btn" style={{ marginTop: 22 }} onClick={() => void limparAprendido()} disabled={busy || (!form.supplier_item_code && !form.supplier_item_desc)}>Limpar</button></div>
                    <div className="erp-field erp-c12"><span className="erp-field-hint">Aprendidos pela entrada de nota fiscal: quando alguém liga o item da nota a este item (com "lembrar vínculo") ou quando a NF-e do fornecedor cita a linha do pedido de compra. As próximas notas deste fornecedor já chegam com o item certo, mesmo sem citar o pedido.</span></div>
                  </div>
                </div>
              ) : null}

              {form.id && historico.length > 0 ? (
                <div className="erp-fieldset">
                  <div className="erp-fieldset-head">Histórico de bloqueio</div>
                  <div className="erp-fieldset-body">
                    <table className="erp-table">
                      <thead><tr><th>Quando</th><th>Ação</th><th>Motivo</th></tr></thead>
                      <tbody>{historico.map((h) => <tr key={h.id}><td>{dataBR(h.created_at)}</td><td>{h.action === "BLOQUEIO" ? "Bloqueio" : "Desbloqueio"}</td><td>{h.reason}</td></tr>)}</tbody>
                    </table>
                  </div>
                </div>
              ) : null}

              {form.id && iqf.get(form.supplier_code) ? (() => { const r = iqf.get(form.supplier_code)!; return (
                <div className="erp-fieldset">
                  <div className="erp-fieldset-head">Desempenho do fornecedor (IQF)</div>
                  <div className="erp-fieldset-body">
                    <div className="erp-field erp-c3"><label className="erp-label">IQF</label><div style={{ display: "flex", gap: 8, alignItems: "baseline" }}><strong style={{ fontSize: 20 }}>{fmtIqf(r.iqf)}</strong><BadgeIqf r={r} /></div></div>
                    <div className="erp-field erp-c2"><label className="erp-label">Prazo</label><strong className="num">{fmtIqf(r.prazo)}</strong></div>
                    <div className="erp-field erp-c2"><label className="erp-label">Quantidade</label><strong className="num">{fmtIqf(r.quantidade)}</strong></div>
                    <div className="erp-field erp-c2"><label className="erp-label">Qualidade</label><strong className="num">{fmtIqf(r.qualidade)}</strong></div>
                    <div className="erp-field erp-c1"><label className="erp-label">Preço</label><strong className="num">{fmtIqf(r.preco)}</strong></div>
                    <div className="erp-field erp-c1"><label className="erp-label">Doc.</label><strong className="num">{fmtIqf(r.documentacao)}</strong></div>
                    <div className="erp-field erp-c1"><label className="erp-label">RNC</label><strong className="num">{r.rnc}</strong></div>
                    <div className="erp-field erp-c12"><span className="erp-field-hint">{r.recebimentos} recebimento(s) avaliado(s) — de todos os itens deste fornecedor. A avaliação de cada nota e as correções ficam na VAVF0300.</span></div>
                  </div>
                </div>); })() : null}

              {form.id ? <LaudosVinculoPanel vinculoId={form.id} /> : null}
            </div>
          </section>
        </div>}
      </div>

      <footer className="erp-statusbar">
        <div className="erp-status-item">Fornecedores: <strong>{list.length}</strong></div>
        <div className="erp-status-item">Vigentes: <strong>{vigentes}</strong></div>
        {cotaTotal > 0 ? <div className="erp-status-item">Cota distribuída: <strong>{cotaTotal}%</strong></div> : null}
        {item ? <div className="erp-status-item">Item: <strong>#{item}</strong></div> : null}
        <div className="erp-status-spacer" />
        <span className="erp-status-brand">GRUPO VENTURE LTDA — VentureERP</span>
      </footer>
    </div>
  );
}

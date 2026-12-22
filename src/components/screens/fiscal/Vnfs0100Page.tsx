import { cobrancaIniciada } from "@/utils/reforma2027";
import { useState, useEffect, useCallback } from "react";
import { pedirTexto } from "@/components/ui/dialogos";
import { type NfseDTO, type XmlDaNFSe, listNfse, createNfse, authorizeNfse, cancelNfse, getNfseXml } from "@/services/nfseService";
import { XmlDaNotaModal } from "./XmlDaNotaModal";
import { errMessage } from "@/services/fiscalShared";
import { validateCNPJOrCPF } from "@/utils/validation";
import { ExportButton } from "@/components/ui/ExportButton";
import { LookupField } from "@/components/ui/LookupField";
import { loadCustomers } from "@/services/lookups";
import { getDestinatarioDaNota } from "@/services/nfeService";

type Feedback = { type: "success" | "error" | "info"; message: string } | null;
type Mode = "list" | "create";
// Dia LOCAL: toISOString() dá o dia em UTC, que já é amanhã depois das 21h.
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const money = (n?: number) => (n ?? 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** Formulário vazio com a data de HOJE (a constante congelava a data em que o programa abriu). */
const emptyForm = (): NfseDTO => ({
  numero_rps: 0, serie_rps: "1", tipo_rps: 1, data_emissao: today(), natureza_operacao: 1, optante_simples: false,
  tomador_cnpj_cpf: "", tomador_razao_social: "", tomador_email: "", tomador_codigo_municipio: "", tomador_uf: "",
  tomador_logradouro: "", tomador_numero: "", tomador_complemento: "", tomador_bairro: "", tomador_cep: "",
  incentivador_cultural: false,
  item_lista_servico: "", codigo_tributario_municipio: "", discriminacao: "", codigo_municipio: "",
  codigo_tributacao_nacional: "", codigo_nbs: "", ibscbs_cst: "", ibscbs_cclass_trib: "", ibscbs_indicador_operacao: "", consumidor_final: false,
  valor_servicos: 0, valor_deducoes: 0, aliquota_iss: 0.05, iss_retido: false,
});

const dataBR = (iso: string) => { const [a, m, d] = iso.slice(0, 10).split("-"); return d && m && a ? `${d}/${m}/${a}` : iso; };
/** Rascunho e rejeitada vão para a prefeitura; em processamento, o mesmo botão
 *  consulta o retorno (o servidor não transmite de novo). A autorizada só se cancela. */
const podeAutorizar = (s?: string) => { const v = (s || "RASCUNHO").toUpperCase(); return v === "RASCUNHO" || v === "REJEITADA" || v === "PROCESSANDO"; };
const emProcessamento = (s?: string) => (s || "").toUpperCase() === "PROCESSANDO";

function statusPill(s?: string) {
  const v = (s || "").toUpperCase();
  if (v.includes("AUTORIZ")) return <span className="erp-badge ok">Autorizada</span>;
  if (v.includes("CANCEL")) return <span className="erp-badge err">Cancelada</span>;
  if (v.includes("REJEIT")) return <span className="erp-badge erp-badge-amber">Rejeitada</span>;
  if (v === "PROCESSANDO") return <span className="erp-badge erp-badge-amber">Em processamento</span>;
  return <span className="erp-badge erp-badge-gray">{s || "Rascunho"}</span>;
}

export function Vnfs0100Page(): JSX.Element {
  const [mode, setMode] = useState<Mode>("list");
  const [list, setList] = useState<NfseDTO[]>([]);
  const [form, setForm] = useState<NfseDTO>(emptyForm);
  const [tomadorCode, setTomadorCode] = useState<number | undefined>();
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [busy, setBusy] = useState(false);
  const [xmlView, setXmlView] = useState<XmlDaNFSe | null>(null);

  const reload = useCallback(async () => {
    setBusy(true);
    try { setList(await listNfse()); }
    catch (e) { setFeedback({ type: "error", message: errMessage(e, "Falha ao listar NFS-e.") }); }
    finally { setBusy(false); }
  }, []);
  useEffect(() => { void reload(); }, [reload]);

  /** Formulário limpo: o cliente da nota anterior não pode ir junto. */
  function novaNota() { setForm(emptyForm()); setTomadorCode(undefined); }

  function setF<K extends keyof NfseDTO>(k: K, v: NfseDTO[K]) { setForm((p) => ({ ...p, [k]: v })); setFeedback(null); }

  /** O tomador vem do cadastro; o que for específico desta nota continua editável. */
  async function escolherTomador(code?: number) {
    setTomadorCode(code);
    if (!code) return;
    setBusy(true); setFeedback(null);
    try {
      const d = await getDestinatarioDaNota(code);
      const e = d.enderecos.find((x) => x.sugerido) ?? d.enderecos[0];
      setForm((p) => ({
        ...p, tomador_cnpj_cpf: d.documento, tomador_razao_social: d.nome, tomador_email: d.email,
        tomador_uf: e?.uf ?? "", tomador_logradouro: e?.logradouro ?? "", tomador_numero: e?.numero ?? "", tomador_complemento: e?.complemento ?? "",
        tomador_bairro: e?.bairro ?? "", tomador_cep: e?.cep ?? "",
      }));
      if (!e) setFeedback({ type: "info", message: "Este cliente não tem endereço cadastrado: preencha abaixo. A prefeitura recusa o RPS sem o endereço do tomador." });
    } catch (e) { setFeedback({ type: "error", message: errMessage(e, "Não foi possível ler o cadastro do cliente.") }); }
    finally { setBusy(false); }
  }

  async function salvar() {
    if (!form.numero_rps || !form.tomador_razao_social.trim() || !form.valor_servicos) { setFeedback({ type: "error", message: "RPS, tomador e valor dos serviços são obrigatórios." }); return; }
    if (form.tomador_cnpj_cpf.trim() && !validateCNPJOrCPF(form.tomador_cnpj_cpf)) { setFeedback({ type: "error", message: "CNPJ/CPF do tomador inválido." }); return; }
    if (form.data_vencimento && form.data_vencimento < form.data_emissao) { setFeedback({ type: "error", message: "O vencimento não pode ser antes da emissão." }); return; }
    setBusy(true); setFeedback(null);
    try {
      const r = await createNfse({ ...form, customer_code: tomadorCode, data_vencimento: form.data_vencimento || undefined });
      // Com a cobrança iniciada (01/03/2027) o IBS/CBS (por fora) soma no título (QA-095).
      const de2027 = cobrancaIniciada(form.data_emissao);
      const titulo = tomadorCode
        ? ` Ao autorizar, o título a receber é gerado pelo valor líquido${de2027 ? " mais o IBS/CBS cobrado por fora" : ""}.`
        : " Sem cliente do cadastro, a nota não gera título a receber.";
      setFeedback({ type: "success", message: `NFS-e (RPS ${form.numero_rps}) criada. ISS: ${money(r.valor_iss)} · Líquido: ${money(r.valor_liquido)}.${titulo}` });
      novaNota(); setMode("list"); await reload();
    }
    catch (e) { setFeedback({ type: "error", message: errMessage(e) }); } finally { setBusy(false); }
  }
  async function verXml(id: number) {
    setBusy(true); setFeedback(null);
    try { setXmlView(await getNfseXml(id)); }
    catch (e) { setFeedback({ type: "error", message: errMessage(e) }); } finally { setBusy(false); }
  }

  async function autorizar(id: number) {
    setBusy(true); setFeedback(null);
    try {
      const r = await authorizeNfse(id);
      setFeedback({ type: "success", message: r.numero_nfse ? `NFS-e nº ${r.numero_nfse} autorizada pela prefeitura.${r.customer_code ? " Título a receber gerado." : ""}` : `NFS-e ${id} enviada para autorização.` });
      await reload();
    }
    catch (e) { setFeedback({ type: "error", message: errMessage(e) }); } finally { setBusy(false); }
  }
  async function cancelar(id: number) {
    const j = await pedirTexto({
      titulo: "Cancelar NFS-e", mensagem: "A justificativa vai para a prefeitura e fica registrada na nota.",
      rotulo: "Justificativa do cancelamento", multilinha: true, minimo: 15, maximo: 255,
      rotuloConfirmar: "Cancelar nota", rotuloVoltar: "Voltar", tom: "perigo",
    });
    if (j === null) return;
    setBusy(true); setFeedback(null);
    try { await cancelNfse(id, j.trim()); setFeedback({ type: "success", message: `NFS-e ${id} cancelada.` }); await reload(); }
    catch (e) { setFeedback({ type: "error", message: errMessage(e) }); } finally { setBusy(false); }
  }

  return (
    <div className="erp-screen">
      <header className="erp-titlebar">
        <div className="erp-brand"><div className="erp-brand-logo">V</div></div>
        <nav className="erp-crumbs"><span className="erp-crumb-mut">Fiscal</span><span className="erp-crumb-sep">›</span><span className="erp-crumb-cur">NFS-e (Nota Fiscal de Serviço)</span><span className="erp-crumb-code">VNFS0100</span></nav>
        <div className="erp-titlebar-spacer" />
      </header>

      <div className="erp-toolbar">
        <div className="erp-tgroup"><span className="erp-tgroup-label">NFS-e</span>
          <button className="erp-btn erp-btn-new" onClick={() => { setMode("create"); novaNota(); }} disabled={busy}>+ Nova</button>
          <button className="erp-btn" onClick={() => { setMode("list"); void reload(); }} disabled={busy}>Listagem</button>
          {mode === "create" && <button className="erp-btn erp-btn-primary" onClick={() => void salvar()} disabled={busy}>{busy ? "..." : "Emitir (rascunho)"}</button>}</div>
        <div className="erp-tgroup"><span className="erp-tgroup-label">Relatório</span>
          <ExportButton title="VNFS0100 — NFS-e" filename="vnfs0100" /></div>
      </div>

      <div className="erp-content">
        <section className="erp-detail-panel">
          <div className="erp-tabs"><button className="erp-tab active">NFS-e</button></div>
          <div className="erp-detail-body">
        {feedback && <div className={`erp-feedback ${feedback.type}`}>{feedback.message}</div>}

        {mode === "list" && (
          <div className="erp-fieldset"><div className="erp-fieldset-head"></div><div className="erp-fieldset-body"><div className="erp-field erp-c12">
            <table className="erp-grid">
              <thead><tr><th>RPS</th><th>Nº NFS-e</th><th>Tomador</th><th>Serviços</th><th>ISS</th><th>IBS/CBS</th><th>Líquido</th><th>Vencimento</th><th>Status</th><th style={{ width: 160 }}>Ações</th></tr></thead>
              <tbody>
                {list.length === 0 && <tr><td colSpan={10} className="erp-grid-empty">Nenhuma NFS-e.</td></tr>}
                {list.map((n) => (
                  <tr key={n.id}><td style={{ fontWeight: 600 }}>{n.numero_rps}</td><td>{n.numero_nfse || "—"}</td><td>{n.tomador_razao_social}</td>
                    <td>{money(n.valor_servicos)}</td><td>{money(n.valor_iss)}</td><td>{money((n.valor_ibs ?? 0) + (n.valor_cbs ?? 0))}</td><td>{money(n.valor_liquido)}</td>
                    <td title={n.customer_code ? "Vencimento do título a receber" : "Sem cliente do cadastro: não gera título"}>{n.customer_code && n.data_vencimento ? dataBR(n.data_vencimento) : "—"}</td>
                    <td>{statusPill(n.status)}</td>
                    <td>{n.id && <>
                      {podeAutorizar(n.status) && <button className="erp-btn erp-btn-sm" disabled={busy} title={emProcessamento(n.status) ? "Consulta na prefeitura o retorno da transmissão já feita" : undefined} onClick={() => void autorizar(n.id!)}>{emProcessamento(n.status) ? "Consultar retorno" : "Autorizar"}</button>}
                      {["AUTORIZADA", "CANCELADA"].includes((n.status || "").toUpperCase()) && <button className="erp-btn erp-btn-sm" disabled={busy} title="XML autorizado da NFS-e, para conferir o ISS e enviar" onClick={() => void verXml(n.id!)}>XML</button>}
                      {(n.status || "").toUpperCase() === "AUTORIZADA" && <button className="erp-btn erp-btn-sm erp-btn-danger" disabled={busy} onClick={() => void cancelar(n.id!)}>Cancelar</button>}</>}</td></tr>
                ))}
              </tbody>
            </table>
          </div></div></div>
        )}

        {mode === "create" && (
          <>
            <div className="erp-fieldset"><div className="erp-fieldset-head">RPS</div><div className="erp-fieldset-body">
              <div className="erp-field erp-c2"><label className="erp-label erp-req">Nº RPS</label><input className="erp-input num" type="number" value={form.numero_rps || ""} onChange={(e) => setF("numero_rps", Number(e.target.value))} /></div>
              <div className="erp-field erp-c2"><label className="erp-label">Série</label><input className="erp-input" value={form.serie_rps} onChange={(e) => setF("serie_rps", e.target.value)} /></div>
              <div className="erp-field erp-c2"><label className="erp-label">Emissão</label><input className="erp-input" type="date" value={form.data_emissao} onChange={(e) => setF("data_emissao", e.target.value)} /></div>
              <div className="erp-field erp-c3"><label className="erp-label">Optante Simples</label><div className="erp-toggle-row"><label className="erp-toggle"><input type="checkbox" checked={form.optante_simples} onChange={(e) => setF("optante_simples", e.target.checked)} /><div className="erp-toggle-track" /><div className="erp-toggle-thumb" /></label><span className="erp-toggle-label">{form.optante_simples ? "Sim" : "Não"}</span></div></div>
              <div className="erp-field erp-c3"><label className="erp-label">Cód. município (prestador)</label><input className="erp-input" value={form.codigo_municipio} placeholder="4106902" onChange={(e) => setF("codigo_municipio", e.target.value)} /></div>
            </div></div>

            <div className="erp-fieldset"><div className="erp-fieldset-head">Tomador</div><div className="erp-fieldset-body">
              <div className="erp-field erp-c6"><label className="erp-label">Cliente</label>
                <LookupField value={tomadorCode} loader={loadCustomers} entityLabel="cliente" placeholder="Buscar no cadastro para preencher o tomador" allowManualCode={false}
                  onChange={(c) => void escolherTomador(c ? Number(c) : undefined)} /></div>
              <div className="erp-field erp-c3"><label className="erp-label">CNPJ/CPF</label><input className="erp-input" value={form.tomador_cnpj_cpf} onChange={(e) => setF("tomador_cnpj_cpf", e.target.value)} /></div>
              <div className="erp-field erp-c5"><label className="erp-label erp-req">Razão social</label><input className="erp-input" value={form.tomador_razao_social} onChange={(e) => setF("tomador_razao_social", e.target.value)} /></div>
              <div className="erp-field erp-c2"><label className="erp-label">Cód. município</label><input className="erp-input" value={form.tomador_codigo_municipio} onChange={(e) => setF("tomador_codigo_municipio", e.target.value)} /></div>
              <div className="erp-field erp-c2"><label className="erp-label">UF</label><input className="erp-input" maxLength={2} value={form.tomador_uf} onChange={(e) => setF("tomador_uf", e.target.value.toUpperCase())} /></div>
              <div className="erp-field erp-c4"><label className="erp-label">Logradouro</label><input className="erp-input" value={form.tomador_logradouro ?? ""} onChange={(e) => setF("tomador_logradouro", e.target.value)} /></div>
              <div className="erp-field erp-c2"><label className="erp-label">Número</label><input className="erp-input" value={form.tomador_numero ?? ""} onChange={(e) => setF("tomador_numero", e.target.value)} /></div>
              <div className="erp-field erp-c3"><label className="erp-label">Complemento</label><input className="erp-input" value={form.tomador_complemento ?? ""} onChange={(e) => setF("tomador_complemento", e.target.value)} /></div>
              <div className="erp-field erp-c3"><label className="erp-label">Bairro</label><input className="erp-input" value={form.tomador_bairro ?? ""} onChange={(e) => setF("tomador_bairro", e.target.value)} /></div>
              <div className="erp-field erp-c2"><label className="erp-label">CEP</label><input className="erp-input" value={form.tomador_cep ?? ""} onChange={(e) => setF("tomador_cep", e.target.value)} /></div>
              <div className="erp-field erp-c3" style={{ alignSelf: "flex-end" }}><label className="erp-check"><input type="checkbox" checked={!!form.incentivador_cultural} onChange={(e) => setF("incentivador_cultural", e.target.checked)} /> Incentivador cultural</label></div>
              <div className="erp-field erp-c12"><span className="erp-field-hint">A prefeitura recusa o RPS sem o endereço completo do tomador.</span></div>
              <div className="erp-field erp-c6"><label className="erp-label">E-mail</label><input className="erp-input" value={form.tomador_email ?? ""} onChange={(e) => setF("tomador_email", e.target.value)} /></div>
            </div></div>

            <div className="erp-fieldset"><div className="erp-fieldset-head">Serviço</div><div className="erp-fieldset-body">
              <div className="erp-field erp-c2"><label className="erp-label">Item lista serviço</label><input className="erp-input" value={form.item_lista_servico} placeholder="14.01" onChange={(e) => setF("item_lista_servico", e.target.value)} /></div>
              <div className="erp-field erp-c2"><label className="erp-label">Cód. trib. município</label><input className="erp-input" value={form.codigo_tributario_municipio} onChange={(e) => setF("codigo_tributario_municipio", e.target.value)} /></div>
              <div className="erp-field erp-c8"><label className="erp-label">Discriminação</label><input className="erp-input" value={form.discriminacao} onChange={(e) => setF("discriminacao", e.target.value)} /></div>
              <div className="erp-field erp-c3"><label className="erp-label erp-req">Valor serviços</label><input className="erp-input num" type="number" step="0.01" value={form.valor_servicos || ""} onChange={(e) => setF("valor_servicos", Number(e.target.value))} /></div>
              <div className="erp-field erp-c3"><label className="erp-label">Deduções</label><input className="erp-input num" type="number" step="0.01" value={form.valor_deducoes || ""} onChange={(e) => setF("valor_deducoes", Number(e.target.value))} /></div>
              <div className="erp-field erp-c3"><label className="erp-label">Alíquota ISS (%)</label><input className="erp-input num" type="number" step="0.01" value={Number(((form.aliquota_iss || 0) * 100).toFixed(4))} onChange={(e) => setF("aliquota_iss", Number((Number(e.target.value) / 100).toFixed(6)))} /></div>
              <div className="erp-field erp-c3"><label className="erp-label">Vencimento do título</label><input className="erp-input" type="date" value={form.data_vencimento ?? ""} min={form.data_emissao} disabled={!tomadorCode}
                title={tomadorCode ? "Vazio = emissão + 30 dias" : "Escolha o cliente do cadastro para a nota gerar o título a receber"} onChange={(e) => setF("data_vencimento", e.target.value)} />
                <span className="erp-field-hint">{tomadorCode ? "Ao autorizar, gera o título a receber pelo valor líquido (vazio = emissão + 30 dias)." : "Sem cliente do cadastro, a nota não gera título a receber."}</span></div>
              <div className="erp-field erp-c3"><label className="erp-label">ISS retido</label><div className="erp-toggle-row"><label className="erp-toggle"><input type="checkbox" checked={form.iss_retido} onChange={(e) => setF("iss_retido", e.target.checked)} /><div className="erp-toggle-track" /><div className="erp-toggle-thumb" /></label><span className="erp-toggle-label">{form.iss_retido ? "Sim" : "Não"}</span></div></div>
              <div className="erp-field erp-c3"><label className="erp-label">Cód. tributação nacional</label><input className="erp-input" value={form.codigo_tributacao_nacional ?? ""} placeholder="140101" maxLength={8} onChange={(e) => setF("codigo_tributacao_nacional", e.target.value)} />
                <span className="erp-field-hint">Vazio = deduzido do item da lista (14.01 → 140101).</span></div>
              <div className="erp-field erp-c3"><label className={`erp-label${form.optante_simples ? "" : " erp-req"}`}>NBS do serviço</label><input className="erp-input" value={form.codigo_nbs ?? ""} placeholder="0.0000.00.00" maxLength={14} onChange={(e) => setF("codigo_nbs", e.target.value)} />
                <span className="erp-field-hint">Nomenclatura Brasileira de Serviços (9 dígitos), ligada ao item da lista de serviços. Obrigatória na nota nacional fora do Simples.</span></div>
              <div className="erp-field erp-c2"><label className="erp-label">CST IBS/CBS</label><input className="erp-input" value={form.ibscbs_cst ?? ""} placeholder="000" maxLength={3} onChange={(e) => setF("ibscbs_cst", e.target.value)} /></div>
              <div className="erp-field erp-c2"><label className="erp-label">Classificação IBS/CBS</label><input className="erp-input" value={form.ibscbs_cclass_trib ?? ""} placeholder="000001" maxLength={6} onChange={(e) => setF("ibscbs_cclass_trib", e.target.value)} /></div>
              <div className="erp-field erp-c2"><label className="erp-label">Indicador da operação</label><input className="erp-input" value={form.ibscbs_indicador_operacao ?? ""} placeholder="100301" maxLength={6} onChange={(e) => setF("ibscbs_indicador_operacao", e.target.value)} /></div>
              <div className="erp-field erp-c3"><label className="erp-label">Tomador consumidor final</label><div className="erp-toggle-row"><label className="erp-toggle"><input type="checkbox" checked={!!form.consumidor_final} onChange={(e) => setF("consumidor_final", e.target.checked)} /><div className="erp-toggle-track" /><div className="erp-toggle-thumb" /></label><span className="erp-toggle-label">{form.consumidor_final ? "Sim" : "Não"}</span></div></div>
              <div className="erp-field erp-c12"><span className="erp-field-hint">Na nota nacional o IBS/CBS é calculado pelo próprio emissor nacional a partir desses códigos. Vazios = tributação integral (CST 000, classificação 000001, indicador 100301 — demais serviços). No Simples Nacional esses campos não vão na nota.</span></div>
            </div></div>
          </>
        )}
      </div></section></div>

      {xmlView && (
        <XmlDaNotaModal titulo={`XML da NFS-e ${xmlView.numero_nfse}`}
          campos={[{ rotulo: "Número da NFS-e", valor: xmlView.numero_nfse, mono: true }, { rotulo: "Código de verificação", valor: xmlView.codigo_verificacao, mono: true }, { rotulo: "Link da nota na prefeitura", valor: xmlView.url }]}
          xml={xmlView.xml} arquivo={`nfse-${xmlView.numero_nfse}.xml`} onFechar={() => setXmlView(null)} />
      )}

      <footer className="erp-statusbar">
        <div style={{display:"contents"}}><div className="erp-status-item">NFS-e: <strong>{list.length}</strong></div></div>
        <div className="erp-status-spacer" /><span className="erp-status-brand">GRUPO VENTURE LTDA — VentureERP</span>
      </footer>
    </div>
  );
}

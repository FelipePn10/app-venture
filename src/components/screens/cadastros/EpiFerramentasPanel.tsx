import { documentoComMascara } from "@/utils/documentoFiscal";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  type EmployeeDTO, type EpiEntrega, type EpiItem, type PosseFerramenta, MOTIVOS_DEVOLUCAO_EPI,
  assinarEpi, devolverEpi, devolverFerramenta, entregarEpi, listEntregasEpi, listEpiItems, listFerramentasDisponiveis, listPosseFerramentas, retirarFerramenta,
} from "@/services/employeeService";
import { errMessage } from "@/services/fiscalShared";
import { getFiscalConfig } from "@/services/fiscalConfigService";
import { hojeLocal } from "@/utils/dataLocal";

const data = (d?: string) => (d ? new Date(`${d.slice(0, 10)}T12:00:00`).toLocaleDateString("pt-BR") : "—");
const MOTIVO = Object.fromEntries(MOTIVOS_DEVOLUCAO_EPI);

/** Situação da entrega hoje (a mesma regra do servidor). */
function situacao(d: EpiEntrega, hoje: string): JSX.Element {
  if (d.returned_on) return <span className="erp-badge">Devolvido</span>;
  if (d.replace_by && d.replace_by < hoje) return <span className="erp-badge erp-badge-red">Troca vencida</span>;
  return <span className="erp-badge ok">Em uso</span>;
}

/** Ficha de EPI (NR-6, 6.6.1): o que foi entregue, com CA, e o termo para assinar. */
function FichaNR6({ f, entregas, empresa, onFim }: { f: EmployeeDTO; entregas: EpiEntrega[]; empresa: string; onFim: () => void }): JSX.Element {
  // O pai pode renderizar de novo durante a impressão: o efeito roda uma vez só.
  const fimRef = useRef(onFim);
  fimRef.current = onFim;
  useEffect(() => {
    document.body.classList.add("imprimindo-ficha-epi");
    const fim = () => { document.body.classList.remove("imprimindo-ficha-epi"); fimRef.current(); };
    const t = window.setTimeout(() => window.print(), 150);
    window.addEventListener("afterprint", fim);
    return () => { window.clearTimeout(t); window.removeEventListener("afterprint", fim); document.body.classList.remove("imprimindo-ficha-epi"); };
  }, []);
  return createPortal(
    <div className="ficha-epi-impressao"><div className="ficha-epi">
      <h2>Ficha de controle de EPI — NR-6</h2>
      {empresa && <p><b>Empresa:</b> {empresa}</p>}
      <p><b>Funcionário:</b> {f.code} · {f.name}{f.job_position_name ? ` · ${f.job_position_name}` : ""}{f.department_name ? ` · ${f.department_name}` : ""}</p>
      <table>
        <thead><tr><th>Entrega</th><th>EPI</th><th>CA</th><th>Qtd.</th><th>Troca até</th><th>Devolução</th><th>Assinatura</th></tr></thead>
        <tbody>{entregas.map((d) => (
          <tr key={d.id}><td>{data(d.delivered_on)}</td><td>{d.item_name}{d.lot ? ` — lote ${d.lot}` : ""}</td><td>{d.ca_number}</td><td>{Number(d.quantity).toLocaleString("pt-BR")}</td>
            <td>{data(d.replace_by)}</td><td>{d.returned_on ? `${data(d.returned_on)} (${MOTIVO[d.return_reason ?? ""] ?? d.return_reason})` : ""}</td>
            <td>{d.signed_at ? <small>Assinado com PIN em {new Date(d.signed_at).toLocaleString("pt-BR")}<br />Código {d.signature_code?.slice(0, 16)}</small> : null}</td></tr>
        ))}</tbody>
      </table>
      <p className="termo">Declaro ter recebido gratuitamente os Equipamentos de Proteção Individual acima, com o Certificado de Aprovação indicado,
        e ter sido orientado sobre o uso correto. Comprometo-me a usá-los apenas para a finalidade a que se destinam, a responsabilizar-me
        pela guarda e conservação, a comunicar qualquer alteração que os torne impróprios para uso e a cumprir as determinações sobre o
        uso adequado (NR-6, item 6.6.1). Estou ciente de que a recusa injustificada ao uso constitui ato faltoso (CLT, art. 158).</p>
      {entregas.some((d) => d.signed_at) && <p className="termo">Entregas com "Assinado com PIN": o funcionário confirmou o recebimento no sistema com o PIN pessoal do crachá (NR-6, 6.6.1 "h" — registro eletrônico). O código confere a entrega e o momento da assinatura.</p>}
      <div className="assinaturas"><span>Local e data</span><span>Assinatura do funcionário</span></div>
    </div></div>, document.body);
}

/** EPIs entregues e ferramentas em posse do funcionário. */
export function EpiFerramentasPanel({ funcionario }: { funcionario: EmployeeDTO }): JSX.Element {
  const code = funcionario.code;
  const hoje = hojeLocal();
  const [entregas, setEntregas] = useState<EpiEntrega[]>([]);
  const [posses, setPosses] = useState<PosseFerramenta[]>([]);
  const [epis, setEpis] = useState<EpiItem[]>([]);
  const [livres, setLivres] = useState<PosseFerramenta[]>([]);
  const [nova, setNova] = useState({ epi_item_id: 0, quantity: "1", lot: "", delivered_on: hoje });
  const [devolucao, setDevolucao] = useState<{ id: number; returned_on: string; reason: string; to_stock: boolean } | null>(null);
  const [retirada, setRetirada] = useState({ tool_serial_id: 0, due_back_on: "" });
  const [imprimir, setImprimir] = useState(false);
  const [assinando, setAssinando] = useState<{ id: number; nome: string; pin: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; message: string } | null>(null);

  const reload = useCallback(async () => {
    try {
      const [e, p, l] = await Promise.all([listEntregasEpi(code), listPosseFerramentas(code), listFerramentasDisponiveis()]);
      setEntregas(e); setPosses(p); setLivres(l);
    } catch (e) { setFeedback({ type: "error", message: errMessage(e) }); }
  }, [code]);
  useEffect(() => { void reload(); listEpiItems().then(setEpis).catch(() => setEpis([])); }, [reload]);
  // A ficha identifica o empregador; sem acesso à configuração fiscal, sai sem a linha.
  const [empresa, setEmpresa] = useState("");
  useEffect(() => {
    getFiscalConfig().then((c) => setEmpresa([c.razao_social, c.cnpj_empresa && `CNPJ ${documentoComMascara(c.cnpj_empresa)}`].filter(Boolean).join(" · "))).catch(() => setEmpresa(""));
  }, []);

  const run = async (fn: () => Promise<string>) => {
    setBusy(true); setFeedback(null);
    try { const msg = await fn(); await reload(); setFeedback({ type: "success", message: msg }); }
    catch (e) { setFeedback({ type: "error", message: errMessage(e) }); } finally { setBusy(false); }
  };
  const entregar = () => {
    if (!nova.epi_item_id || !(Number(nova.quantity) > 0)) { setFeedback({ type: "error", message: "Escolha o EPI e a quantidade." }); return; }
    void run(async () => {
      const d = await entregarEpi(code, nova);
      setNova({ ...nova, epi_item_id: 0, quantity: "1", lot: "" });
      setAssinando({ id: d.id, nome: d.item_name, pin: "" });
      return `EPI entregue e baixado do estoque${d.warehouse_name ? ` (saiu de ${d.warehouse_name})` : ""}. Peça ao funcionário o PIN para assinar o recebimento.`;
    });
  };
  const assinar = () => {
    if (!assinando) return;
    void run(async () => { await assinarEpi(assinando.id, assinando.pin); setAssinando(null); return "Recebimento do EPI assinado pelo funcionário."; });
  };
  const retirar = () => {
    if (!retirada.tool_serial_id) { setFeedback({ type: "error", message: "Escolha a ferramenta." }); return; }
    void run(async () => { await retirarFerramenta(code, retirada); setRetirada({ tool_serial_id: 0, due_back_on: "" }); return "Ferramenta entregue ao funcionário."; });
  };
  const emUso = entregas.filter((d) => !d.returned_on);
  const epiEscolhido = epis.find((e) => e.id === nova.epi_item_id);
  const caVencido = !!epiEscolhido?.ca_valid_until && epiEscolhido.ca_valid_until < nova.delivered_on;

  return (<>
    {feedback && <div className={`erp-feedback ${feedback.type}`}>{feedback.message}</div>}
    {imprimir && <FichaNR6 f={funcionario} entregas={entregas} empresa={empresa} onFim={() => setImprimir(false)} />}

    <div className="erp-fieldset"><div className="erp-fieldset-head">Entregar EPI</div><div className="erp-fieldset-body">
      <div className="erp-field erp-c4"><label className="erp-label erp-req" htmlFor="epi-item">EPI</label>
        <select id="epi-item" className="erp-input" value={nova.epi_item_id || ""} onChange={(e) => setNova({ ...nova, epi_item_id: Number(e.target.value) })}>
          <option value="">—</option>
          {epis.filter((e) => e.active).map((e) => <option key={e.id} value={e.id}>{e.item_name} · CA {e.ca_number}</option>)}
        </select></div>
      <div className="erp-field erp-c1"><label className="erp-label erp-req" htmlFor="epi-qtd">Qtd.</label>
        <input id="epi-qtd" className="erp-input" inputMode="decimal" value={nova.quantity} onChange={(e) => setNova({ ...nova, quantity: e.target.value.replace(",", ".") })} /></div>
      <div className="erp-field erp-c2"><label className="erp-label" htmlFor="epi-lote">Lote</label>
        <input id="epi-lote" className="erp-input" maxLength={60} value={nova.lot} onChange={(e) => setNova({ ...nova, lot: e.target.value })} /></div>
      <div className="erp-field erp-c3"><label className="erp-label erp-req" htmlFor="epi-data">Entregue em</label>
        <input id="epi-data" className="erp-input" type="date" value={nova.delivered_on} onChange={(e) => setNova({ ...nova, delivered_on: e.target.value })} /></div>
      <div className="erp-field erp-c1" style={{ alignSelf: "end" }}><button className="erp-btn erp-btn-primary" disabled={busy || caVencido} onClick={entregar}>Entregar</button></div>
      {caVencido && <span className="erp-hint erp-c12" style={{ color: "var(--v-danger, #b91c1c)" }}>O CA {epiEscolhido?.ca_number} venceu em {data(epiEscolhido?.ca_valid_until)}: a NR-6 não permite entregar este EPI.</span>}
      <span className="erp-hint erp-c12">A entrega baixa o EPI do estoque sozinha: sai do almoxarifado de estoque do item ou, sem saldo nele, do que tiver mais saldo livre, e fica no extrato (kardex) do item com o nome do funcionário. A troca é calculada pelo prazo do cadastro do EPI (Cadastros de apoio › EPIs).</span>
    </div></div>

    <div className="erp-fieldset"><div className="erp-fieldset-head">EPIs de {funcionario.name} ({emUso.length} em uso)</div><div className="erp-fieldset-body">
      <div className="erp-field erp-c12" style={{ flexDirection: "row", justifyContent: "flex-end" }}>
        <button className="erp-btn" disabled={entregas.length === 0} onClick={() => setImprimir(true)}>Imprimir ficha NR-6</button></div>
      <div className="erp-field erp-c12">
        <table className="erp-grid">
          <thead><tr><th>Entrega</th><th>EPI</th><th>CA</th><th className="num">Qtd.</th><th>Saiu de</th><th>Troca até</th><th>Situação</th><th>Devolução</th><th style={{ width: 170 }} /></tr></thead>
          <tbody>
            {entregas.length === 0 && <tr><td colSpan={9} className="erp-grid-empty">Nenhum EPI entregue.</td></tr>}
            {entregas.map((d) => (
              <tr key={d.id}>
                <td>{data(d.delivered_on)}</td><td>{d.item_name}{d.lot && <span className="erp-hint"> · lote {d.lot}</span>}</td><td>{d.ca_number}</td><td className="num">{Number(d.quantity).toLocaleString("pt-BR")}</td>
                <td>{d.warehouse_name || "—"}</td><td>{data(d.replace_by)}</td><td>{situacao(d, hoje)}</td>
                <td>{d.returned_on ? `${data(d.returned_on)} · ${MOTIVO[d.return_reason ?? ""] ?? d.return_reason}${d.returned_to_stock ? " · voltou ao estoque" : ""}` : "—"}</td>
                <td>{d.signed_at ? <span className="erp-badge ok" title={`Assinado com PIN em ${new Date(d.signed_at).toLocaleString("pt-BR")} — código ${d.signature_code}`}>Assinado</span>
                  : !d.returned_on && <button className="erp-btn erp-btn-sm" disabled={busy} onClick={() => setAssinando({ id: d.id, nome: d.item_name, pin: "" })}>Assinar</button>}{" "}
                  {!d.returned_on && <button className="erp-btn erp-btn-sm" disabled={busy} onClick={() => setDevolucao({ id: d.id, returned_on: hoje, reason: "TROCA", to_stock: false })}>Devolver</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {assinando && (
        <div className="erp-field erp-c12" role="group" aria-label="Assinar recebimento do EPI" style={{ display: "flex", flexDirection: "row", gap: 8, alignItems: "end" }}>
          <div className="erp-field"><label className="erp-label" htmlFor="epi-pin">PIN do funcionário ({assinando.nome})</label>
            <input id="epi-pin" className="erp-input" type="password" inputMode="numeric" autoComplete="off" autoFocus value={assinando.pin}
              onChange={(e) => setAssinando({ ...assinando, pin: e.target.value })}
              onKeyDown={(e) => { if (e.key === "Enter" && assinando.pin && !busy) assinar(); }} /></div>
          <button className="erp-btn erp-btn-primary" disabled={busy || !assinando.pin} onClick={assinar}>Assinar recebimento</button>
          <button className="erp-btn" onClick={() => setAssinando(null)}>Depois</button>
          <span className="erp-hint">O próprio funcionário digita o PIN do crachá. Errar várias vezes trava o crachá por alguns minutos.</span>
        </div>
      )}
      {devolucao && (<>
        <div className="erp-field erp-c2"><label className="erp-label erp-req" htmlFor="dev-data">Devolvido em</label>
          <input id="dev-data" className="erp-input" type="date" value={devolucao.returned_on} onChange={(e) => setDevolucao({ ...devolucao, returned_on: e.target.value })} /></div>
        <div className="erp-field erp-c3"><label className="erp-label erp-req" htmlFor="dev-motivo">Motivo</label>
          <select id="dev-motivo" className="erp-input" value={devolucao.reason} onChange={(e) => setDevolucao({ ...devolucao, reason: e.target.value })}>
            {MOTIVOS_DEVOLUCAO_EPI.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
        <label className="erp-check erp-c4" style={{ alignSelf: "end" }}><input type="checkbox" checked={devolucao.to_stock} onChange={(e) => setDevolucao({ ...devolucao, to_stock: e.target.checked })} /> Voltar ao estoque (EPI em condição de uso)</label>
        <div className="erp-field erp-c3" style={{ alignSelf: "end", flexDirection: "row", gap: 8 }}>
          <button className="erp-btn erp-btn-primary" disabled={busy} onClick={() => void run(async () => { await devolverEpi(devolucao.id, devolucao); setDevolucao(null); return "Devolução registrada."; })}>Confirmar devolução</button>
          <button className="erp-btn" onClick={() => setDevolucao(null)}>Cancelar</button></div>
      </>)}
    </div></div>

    <div className="erp-fieldset"><div className="erp-fieldset-head">Ferramentas em posse</div><div className="erp-fieldset-body">
      <div className="erp-field erp-c5"><label className="erp-label erp-req" htmlFor="ferr-serie">Ferramenta (nº de série)</label>
        <select id="ferr-serie" className="erp-input" value={retirada.tool_serial_id || ""} onChange={(e) => setRetirada({ ...retirada, tool_serial_id: Number(e.target.value) })}>
          <option value="">—</option>
          {livres.map((l) => <option key={l.tool_serial_id} value={l.tool_serial_id}>{l.tool_name} · série {l.serial_number}</option>)}
        </select></div>
      <div className="erp-field erp-c2"><label className="erp-label" htmlFor="ferr-devolver">Devolver até</label>
        <input id="ferr-devolver" className="erp-input" type="date" value={retirada.due_back_on} onChange={(e) => setRetirada({ ...retirada, due_back_on: e.target.value })} /></div>
      <div className="erp-field erp-c2" style={{ alignSelf: "end" }}><button className="erp-btn erp-btn-primary" disabled={busy} onClick={retirar}>Entregar ferramenta</button></div>
      <span className="erp-hint erp-c12">Só aparecem números de série ativos que não estão com ninguém.</span>
      <div className="erp-field erp-c12">
        <table className="erp-grid">
          <thead><tr><th>Ferramenta</th><th>Série</th><th>Retirada</th><th>Devolver até</th><th>Devolvida</th><th style={{ width: 100 }} /></tr></thead>
          <tbody>
            {posses.length === 0 && <tr><td colSpan={6} className="erp-grid-empty">Nenhuma ferramenta.</td></tr>}
            {posses.map((c) => (
              <tr key={c.id}>
                <td>{c.tool_name}</td><td>{c.serial_number}</td><td>{c.checked_out_at ? new Date(c.checked_out_at).toLocaleDateString("pt-BR") : "—"}</td>
                <td>{data(c.due_back_on)}{!c.returned_at && c.due_back_on && c.due_back_on < hoje ? <> <span className="erp-badge erp-badge-red">Atrasada</span></> : null}</td>
                <td>{c.returned_at ? new Date(c.returned_at).toLocaleDateString("pt-BR") : "—"}</td>
                <td>{!c.returned_at && <button className="erp-btn erp-btn-sm" disabled={busy} onClick={() => void run(async () => { await devolverFerramenta(c.id); return "Ferramenta devolvida."; })}>Devolver</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div></div>
  </>);
}

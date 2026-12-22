import { useCallback, useEffect, useMemo, useState } from "react";
import {
  type AliquotasIBSCBS, type CFOPClassTrib, type ClassificacaoIBSCBS, type CobrancaIBSCBS, type ModoReforma, type ModoReformaInfo, type PendenciaProntidao,
  type CompraGovCadastro, type CreditoPresumido, ENTES_GOVERNAMENTAIS, obterCreditoPresumido, definirEnteDoCliente, obterCompraGov, salvarRedutorCompraGov,
  excluirAliquotas, excluirCFOP, listarAliquotas, listarCFOP, listarClassificacoes, listarProntidao, obterModo, salvarAliquotas, salvarCFOP, salvarModo,
} from "@/services/reformaTributariaService";
import { semPisCofins } from "@/utils/reforma2027";
import { abrirTela } from "@/components/screens/gestao/gestaoFmt";
import { errMessage } from "@/services/fiscalShared";
import { ExportButton } from "@/components/ui/ExportButton";
import { useAuthStore } from "@/store/authStore";
import { LookupField } from "@/components/ui/LookupField";
import { loadCfops, loadCustomers } from "@/services/lookups";

type FeedbackState = { type: "success" | "error" | "info"; message: string } | null;
type Aba = "aliquotas" | "cfop" | "governo" | "presumido" | "tabela";

const SO_ADMIN = "Somente o administrador altera a parametrização da reforma tributária.";
const pct = (n: number | null | undefined) => (n == null ? "—" : `${n.toLocaleString("pt-BR", { maximumFractionDigits: 4 })}%`);
const ROTULO_FONTE: Record<string, string> = { EMPRESA: "Cadastro da empresa", LEI: "Lei (LC 214/2025)", PENDENTE: "Pendente" };
const BADGE_FONTE: Record<string, string> = { EMPRESA: "erp-badge-blue", LEI: "erp-badge-green", PENDENTE: "erp-badge-red" };

const ALIQ_VAZIA = { ano: new Date().getFullYear() + 1, ibs_uf: "", ibs_mun: "", cbs: "", fundamento: "" };

export function Vfis0670Page(): JSX.Element {
  const isAdmin = useAuthStore((state) => state.user?.role?.toUpperCase() === "ADMIN");
  const [aba, setAba] = useState<Aba>("aliquotas");
  const [feedback, setFeedback] = useState<FeedbackState>(null);
  const [busy, setBusy] = useState(false);

  const [aliquotas, setAliquotas] = useState<AliquotasIBSCBS[]>([]);
  const [formAliq, setFormAliq] = useState(ALIQ_VAZIA);

  const [cfops, setCfops] = useState<CFOPClassTrib[]>([]);
  const [formCfop, setFormCfop] = useState({ cfop: "", cclass_trib: "", observacao: "" });

  const [tabela, setTabela] = useState<ClassificacaoIBSCBS[]>([]);
  const [filtroCst, setFiltroCst] = useState("");
  const [modo, setModo] = useState<ModoReformaInfo | null>(null);
  const [formModo, setFormModo] = useState<{ modo: ModoReforma; motivo: string; cobranca: CobrancaIBSCBS }>({ modo: "AUTOMATICO", motivo: "", cobranca: "POR_FORA" });
  const [formSimples, setFormSimples] = useState({ aliq_ibs: "", aliq_cbs: "", atividade: "01", regime_regular: false });
  const [busca, setBusca] = useState("");
  const [prontidao, setProntidao] = useState<PendenciaProntidao[] | null>(null);
  const [gov, setGov] = useState<CompraGovCadastro>({ clientes: [], redutores: [] });
  const [formRedutor, setFormRedutor] = useState({ ano: String(Math.max(2027, new Date().getFullYear())), redutor: "", observacao: "" });
  const hoje = new Date();
  const [competencia, setCompetencia] = useState(`${String(hoje.getMonth() + 1).padStart(2, "0")}/${hoje.getFullYear()}`);
  const [presumido, setPresumido] = useState<CreditoPresumido | null>(null);
  const [formEnte, setFormEnte] = useState<{ code: number | null; ente: number }>({ code: null, ente: 4 });
  // "Só o modelo atual" vale só para notas até 28/02/2027: depois a opção some.
  const valvulaDisponivel = !semPisCofins();

  const recarregar = useCallback(async () => {
    setBusy(true);
    try {
      // Prontidão à parte: backend antigo (sem a rota) ou falha nela não derruba a tela; o painel só some.
      const [a, c, t, m, p, g] = await Promise.all([listarAliquotas(), listarCFOP(), listarClassificacoes(), obterModo(), listarProntidao().catch(() => null),
        obterCompraGov().catch(() => ({ clientes: [], redutores: [] }))]);
      setAliquotas(a); setCfops(c); setTabela(t); setModo(m); setProntidao(p); setGov(g);
      setFormModo({ modo: m.modo, motivo: m.motivo ?? "", cobranca: m.cobranca ?? "POR_FORA" });
      setFormSimples({ aliq_ibs: m.simples?.aliq_ibs?.toString() ?? "", aliq_cbs: m.simples?.aliq_cbs?.toString() ?? "", atividade: m.simples?.atividade || "01", regime_regular: !!m.simples?.regime_regular });
    } catch (e) {
      setFeedback({ type: "error", message: errMessage(e, "Falha ao carregar a parametrização da reforma tributária.") });
    } finally { setBusy(false); }
  }, []);
  useEffect(() => { void recarregar(); }, [recarregar]);

  const csts = useMemo(() => {
    const m = new Map<string, string>();
    tabela.forEach((c) => m.set(c.cst, c.cst_descricao));
    return [...m.entries()].sort();
  }, [tabela]);
  const tabelaFiltrada = useMemo(() => {
    const b = busca.trim().toLowerCase();
    return tabela.filter((c) => (!filtroCst || c.cst === filtroCst) &&
      (!b || c.cclass_trib.startsWith(b) || c.descricao.toLowerCase().includes(b)));
  }, [tabela, filtroCst, busca]);
  const descricaoDe = (codigo: string) => tabela.find((c) => c.cclass_trib === codigo)?.descricao;
  const pendentes = aliquotas.filter((a) => a.fonte === "PENDENTE" && a.ano <= new Date().getFullYear() + 1);

  function editarAno(a: AliquotasIBSCBS) {
    setFormAliq({ ano: a.ano, ibs_uf: a.ibs_uf == null ? "" : String(a.ibs_uf), ibs_mun: a.ibs_mun == null ? "" : String(a.ibs_mun),
      cbs: a.cbs == null ? "" : String(a.cbs), fundamento: a.fonte === "EMPRESA" ? a.fundamento : "" });
    setFeedback(null);
  }

  async function gravarAno() {
    const n = (v: string) => Number(v.replace(",", "."));
    if ([formAliq.ibs_uf, formAliq.ibs_mun, formAliq.cbs].some((v) => v.trim() === "" || Number.isNaN(n(v)))) {
      setFeedback({ type: "error", message: "Informe as três alíquotas (IBS estadual, IBS municipal e CBS), em %." }); return;
    }
    setBusy(true); setFeedback(null);
    try {
      await salvarAliquotas(formAliq.ano, { ibs_uf: n(formAliq.ibs_uf), ibs_mun: n(formAliq.ibs_mun), cbs: n(formAliq.cbs), fundamento: formAliq.fundamento.trim() });
      setFeedback({ type: "success", message: `Alíquotas de ${formAliq.ano} gravadas.` });
      setFormAliq(ALIQ_VAZIA); await recarregar();
    } catch (e) { setFeedback({ type: "error", message: errMessage(e) }); } finally { setBusy(false); }
  }

  async function voltarParaLei(ano: number) {
    setBusy(true); setFeedback(null);
    try {
      await excluirAliquotas(ano);
      setFeedback({ type: "success", message: `O cadastro de ${ano} foi removido; o ano volta a seguir a lei (ou fica pendente).` });
      await recarregar();
    } catch (e) { setFeedback({ type: "error", message: errMessage(e) }); } finally { setBusy(false); }
  }

  async function gravarModo() {
    setBusy(true); setFeedback(null);
    try {
      const aliq = (v: string) => (v.trim() === "" ? null : Number(v.replace(",", ".")));
      await salvarModo(formModo.modo, formModo.motivo.trim(), formModo.cobranca,
        { aliq_ibs: aliq(formSimples.aliq_ibs), aliq_cbs: aliq(formSimples.aliq_cbs), atividade: formSimples.atividade, regime_regular: formSimples.regime_regular });
      setFeedback({ type: "success", message: formModo.modo === "AUTOMATICO"
        ? "As notas voltam a sair com o modelo atual e o grupo IBS/CBS."
        : "As notas passam a sair só com o modelo atual (sem o grupo IBS/CBS)." });
      await recarregar();
    } catch (e) { setFeedback({ type: "error", message: errMessage(e) }); } finally { setBusy(false); }
  }

  async function gravarCfop() {
    setBusy(true); setFeedback(null);
    try {
      await salvarCFOP(formCfop.cfop.trim(), formCfop.cclass_trib.trim(), formCfop.observacao.trim());
      setFeedback({ type: "success", message: `CFOP ${formCfop.cfop} passa a usar o cClassTrib ${formCfop.cclass_trib}.` });
      setFormCfop({ cfop: "", cclass_trib: "", observacao: "" }); await recarregar();
    } catch (e) { setFeedback({ type: "error", message: errMessage(e) }); } finally { setBusy(false); }
  }

  async function gravarRedutor() {
    setBusy(true); setFeedback(null);
    try {
      await salvarRedutorCompraGov(Number(formRedutor.ano), formRedutor.redutor.trim(), formRedutor.observacao.trim());
      setFeedback({ type: "success", message: `Redutor das compras governamentais de ${formRedutor.ano} gravado.` });
      setFormRedutor((f) => ({ ...f, redutor: "", observacao: "" })); await recarregar();
    } catch (e) { setFeedback({ type: "error", message: errMessage(e) }); } finally { setBusy(false); }
  }

  async function marcarEnte(code: number, ente: number | null) {
    setBusy(true); setFeedback(null);
    try {
      await definirEnteDoCliente(code, ente);
      setFeedback({ type: "success", message: ente ? `Cliente ${code} marcado como ente governamental.` : `Cliente ${code} deixa de ser ente governamental.` });
      setFormEnte({ code: null, ente: 4 }); await recarregar();
    } catch (e) { setFeedback({ type: "error", message: errMessage(e) }); } finally { setBusy(false); }
  }

  async function consultarPresumido() {
    setBusy(true); setFeedback(null);
    try { setPresumido(await obterCreditoPresumido(competencia.trim())); }
    catch (e) { setFeedback({ type: "error", message: errMessage(e) }); } finally { setBusy(false); }
  }

  async function removerCfop(cfop: string) {
    setBusy(true); setFeedback(null);
    try {
      await excluirCFOP(cfop);
      setFeedback({ type: "success", message: `CFOP ${cfop} volta a usar a classificação fiscal do item.` });
      await recarregar();
    } catch (e) { setFeedback({ type: "error", message: errMessage(e) }); } finally { setBusy(false); }
  }

  return (
    <div className="erp-screen">
      <header className="erp-titlebar">
        <div className="erp-brand"><div className="erp-brand-logo">V</div></div>
        <nav className="erp-crumbs"><span className="erp-crumb-mut">Fiscal</span><span className="erp-crumb-sep">›</span><span className="erp-crumb-cur">Reforma Tributária (IBS/CBS)</span><span className="erp-crumb-code">VFIS0670</span></nav>
        <div className="erp-titlebar-spacer" />
      </header>

      <div className="erp-toolbar">
        <div className="erp-tgroup">
          <span className="erp-tgroup-label">Consulta</span>
          <button className="erp-btn" onClick={() => void recarregar()} disabled={busy}>{busy ? "Carregando..." : "Atualizar"}</button>
        </div>
        <div className="erp-tgroup">
          <span className="erp-tgroup-label">Relatório</span>
          <ExportButton title="VFIS0670 — Reforma Tributária (IBS/CBS)" filename="vfis0670" />
        </div>
      </div>

      <div className="erp-content">
        <section className="erp-detail-panel">
          <div className="erp-tabs">
            <button className={`erp-tab ${aba === "aliquotas" ? "active" : ""}`} onClick={() => setAba("aliquotas")}>Alíquotas por ano</button>
            <button className={`erp-tab ${aba === "cfop" ? "active" : ""}`} onClick={() => setAba("cfop")}>cClassTrib por CFOP</button>
            <button className={`erp-tab ${aba === "governo" ? "active" : ""}`} onClick={() => setAba("governo")}>Venda ao governo</button>
            <button className={`erp-tab ${aba === "presumido" ? "active" : ""}`} onClick={() => setAba("presumido")}>Crédito presumido</button>
            <button className={`erp-tab ${aba === "tabela" ? "active" : ""}`} onClick={() => setAba("tabela")}>Tabela oficial</button>
          </div>
          <div className="erp-detail-body">
            {feedback && <div className={`erp-feedback ${feedback.type}`}>{feedback.message}</div>}
            {!isAdmin && <div className="erp-feedback info">{SO_ADMIN} Você pode consultar normalmente.</div>}

            {aba === "aliquotas" && (<>
              {prontidao && (
                <div className="erp-fieldset"><div className="erp-fieldset-head">Prontidão para 2027 — <span style={{ fontWeight: 400, opacity: 0.65 }}>{prontidao.length === 0 ? "nada pendente" : `${prontidao.length} item(ns) para conferir`}</span></div><div className="erp-fieldset-body">
                  {prontidao.length === 0 && <div className="erp-field erp-c12"><div className="erp-feedback success">A empresa está pronta para emitir com as regras de 2027.</div></div>}
                  {prontidao.map((p) => (
                    <div key={p.assunto} className="erp-field erp-c12" style={{ display: "flex", gap: 8, alignItems: "center" }}>
                      <div className={`erp-feedback ${p.nivel === "ATENCAO" ? "error" : "info"}`} style={{ flex: 1, margin: 0 }}>{p.mensagem}</div>
                      {p.tela && p.tela !== "VFIS0670" && <button className="erp-btn erp-btn-sm" onClick={() => abrirTela(p.tela)}>Resolver em {p.tela}</button>}
                    </div>
                  ))}
                </div></div>
              )}
              <div className="erp-fieldset"><div className="erp-fieldset-head">Modelo de tributação na NF-e — <span style={{ fontWeight: 400, opacity: 0.65 }}>{modo?.modo === "SOMENTE_ATUAL" ? "só o modelo atual" : "automático"}</span></div><div className="erp-fieldset-body">
                <div className="erp-field erp-c12"><small>
                  Automático: a nota sai com o modelo atual (ICMS, IPI, PIS/COFINS) e, no regime normal, também com o grupo IBS/CBS — os dois juntos, como a legislação exige desde 2026.
                  Só o modelo atual: a nota sai sem o grupo IBS/CBS; use apenas se a SEFAZ ou a Focus recusarem o grupo novo, enquanto o motivo é resolvido.
                  Vale só para notas emitidas até 28/02/2027: a partir de 01/03/2027 a CBS é cobrada de verdade e toda nota sai com o IBS/CBS.
                </small></div>
                {modo?.modo === "SOMENTE_ATUAL" && valvulaDisponivel && <div className="erp-field erp-c12"><div className="erp-feedback error">As notas até 28/02/2027 estão saindo sem o grupo IBS/CBS. Motivo: {modo.motivo}</div></div>}
                {modo?.modo === "SOMENTE_ATUAL" && !valvulaDisponivel && <div className="erp-field erp-c12"><div className="erp-feedback info">"Só o modelo atual" está gravado, mas não vale para as notas de 2027: elas saem sempre com o IBS/CBS. Grave o modo automático.</div></div>}
                <div className="erp-field erp-c4"><label className="erp-label">Modo</label>
                  <select className="erp-input" value={formModo.modo} onChange={(e) => setFormModo((p) => ({ ...p, modo: e.target.value as ModoReforma }))} disabled={!isAdmin}>
                    <option value="AUTOMATICO">Automático (modelo atual + IBS/CBS)</option>
                    {(valvulaDisponivel || formModo.modo === "SOMENTE_ATUAL") && <option value="SOMENTE_ATUAL">Só o modelo atual (notas até 28/02/2027)</option>}
                  </select></div>
                <div className="erp-field erp-c6"><label className={`erp-label${formModo.modo === "SOMENTE_ATUAL" ? " erp-req" : ""}`}>Motivo</label>
                  <input className="erp-input" value={formModo.motivo} onChange={(e) => setFormModo((p) => ({ ...p, motivo: e.target.value }))} placeholder="Ex.: rejeição da SEFAZ no grupo IBS/CBS" disabled={!isAdmin} /></div>
                <div className="erp-field erp-c2"><label className="erp-label">&nbsp;</label>
                  <button className="erp-btn erp-btn-primary" onClick={() => void gravarModo()} disabled={busy || !isAdmin} title={isAdmin ? undefined : SO_ADMIN}>Gravar modo</button></div>
                <div className="erp-field erp-c6"><label className="erp-label">Preço de venda a partir de 01/03/2027</label>
                  <select className="erp-input" value={formModo.cobranca} onChange={(e) => setFormModo((p) => ({ ...p, cobranca: e.target.value as CobrancaIBSCBS }))} disabled={!isAdmin}>
                    <option value="POR_FORA">IBS/CBS por fora — o cliente paga o preço mais o IBS/CBS</option>
                    <option value="EMBUTIDO">Preço já com IBS/CBS — o cliente paga o preço combinado</option>
                  </select></div>
                <div className="erp-field erp-c12"><label className="erp-label">Simples Nacional — alíquotas efetivas do DAS (obrigatórias na NF-e a partir de 01/03/2027)</label></div>
                <div className="erp-field erp-c3"><label className="erp-label">IBS efetivo (%)</label>
                  <input className="erp-input" inputMode="decimal" value={formSimples.aliq_ibs} onChange={(e) => setFormSimples((p) => ({ ...p, aliq_ibs: e.target.value }))} disabled={!isAdmin} /></div>
                <div className="erp-field erp-c3"><label className="erp-label">CBS efetiva (%)</label>
                  <input className="erp-input" inputMode="decimal" value={formSimples.aliq_cbs} onChange={(e) => setFormSimples((p) => ({ ...p, aliq_cbs: e.target.value }))} disabled={!isAdmin} /></div>
                <div className="erp-field erp-c3"><label className="erp-label">Atividade no Simples</label>
                  <select className="erp-input" value={formSimples.atividade} onChange={(e) => setFormSimples((p) => ({ ...p, atividade: e.target.value }))} disabled={!isAdmin}>
                    <option value="01">01 — Revenda ou industrializados (Anexo I)</option><option value="02">02 — Demais bens, sem ICMS (Anexo I)</option><option value="03">03 — Industrializados na Zona Franca (Anexo II)</option><option value="04">04 — Demais bens na Zona Franca, sem ICMS (Anexo II)</option>
                  </select></div>
                <div className="erp-field erp-c3"><label className="erp-label"><input type="checkbox" checked={formSimples.regime_regular} onChange={(e) => setFormSimples((p) => ({ ...p, regime_regular: e.target.checked }))} disabled={!isAdmin} /> Recolhe IBS/CBS pelo regime regular</label></div>
                <div className="erp-field erp-c12"><small>Só para empresa do Simples Nacional. Grave junto com o modo (botão "Gravar modo"). Empresa do regime normal deixa em branco.</small></div>
                <div className="erp-field erp-c6"><small>
                  Vale para notas emitidas a partir de 01/03/2027; até 28/02/2027 o IBS/CBS é só informativo e o total não muda.
                  Com "preço já com IBS/CBS", a nota faturada do pedido separa o tributo do preço: o produto fica com o preço menos o IBS/CBS e o total pago continua igual ao combinado.
                </small></div>
              </div></div>
              {pendentes.length > 0 && (
                <div className="erp-feedback error">
                  {pendentes.map((p) => `${p.ano}: ${p.pendencia}`).join(" · ")}
                </div>
              )}
              <div className="erp-fieldset"><div className="erp-fieldset-head">Como funciona</div><div className="erp-fieldset-body"><div className="erp-field erp-c12">
                <small>
                  Sem cadastro, vale a lei: 2026, janeiro e fevereiro de 2027 com CBS 0,9% e IBS estadual 0,1% (STF, ADIs 8.053/8.071); a partir de 01/03/2027 com CBS 10,4% (referência de 10,5% fixada pelo Senado
                  menos 0,1 ponto — LC 214/2025, art. 347), IBS estadual 0,05% e municipal 0,05%; 2028 com IBS estadual 0,05% e municipal 0,05%.
                  A CBS de 2028 ainda não foi publicada: cadastre-a com o fundamento antes da primeira nota do ano — sem ela a NF-e é recusada antes de ir à SEFAZ.
                </small>
              </div></div></div>

              <div className="erp-fieldset"><div className="erp-fieldset-head">Cadastrar ou alterar um ano</div><div className="erp-fieldset-body">
                <div className="erp-field erp-c2"><label className="erp-label erp-req">Ano</label>
                  <input className="erp-input num" type="number" min={2026} step={1} value={formAliq.ano} onChange={(e) => setFormAliq((p) => ({ ...p, ano: Number(e.target.value) }))} /></div>
                <div className="erp-field erp-c2"><label className="erp-label erp-req">IBS estadual (%)</label>
                  <input className="erp-input num" inputMode="decimal" value={formAliq.ibs_uf} onChange={(e) => setFormAliq((p) => ({ ...p, ibs_uf: e.target.value }))} placeholder="0,05" /></div>
                <div className="erp-field erp-c2"><label className="erp-label erp-req">IBS municipal (%)</label>
                  <input className="erp-input num" inputMode="decimal" value={formAliq.ibs_mun} onChange={(e) => setFormAliq((p) => ({ ...p, ibs_mun: e.target.value }))} placeholder="0,05" /></div>
                <div className="erp-field erp-c2"><label className="erp-label erp-req">CBS (%)</label>
                  <input className="erp-input num" inputMode="decimal" value={formAliq.cbs} onChange={(e) => setFormAliq((p) => ({ ...p, cbs: e.target.value }))} /></div>
                <div className="erp-field erp-c4"><label className="erp-label erp-req">Fundamento</label>
                  <input className="erp-input" value={formAliq.fundamento} onChange={(e) => setFormAliq((p) => ({ ...p, fundamento: e.target.value }))} placeholder="Resolução / ato que fixou a alíquota" /></div>
                <div className="erp-field erp-c12">
                  <button className="erp-btn erp-btn-primary" onClick={() => void gravarAno()} disabled={busy || !isAdmin} title={isAdmin ? undefined : SO_ADMIN}>Gravar alíquotas</button>
                </div>
              </div></div>

              <div className="erp-fieldset"><div className="erp-fieldset-head">Transição — <span style={{ fontWeight: 400, opacity: 0.65 }}>{aliquotas.length} anos</span></div><div className="erp-fieldset-body"><div className="erp-field erp-c12">
                <table className="erp-grid">
                  <thead><tr><th>Ano</th><th>IBS estadual</th><th>IBS municipal</th><th>CBS</th><th>Origem</th><th>Fundamento</th><th style={{ width: 170 }}>Ações</th></tr></thead>
                  <tbody>
                    {aliquotas.map((a) => (
                      <tr key={a.ano}>
                        <td style={{ fontWeight: 600 }}>{a.ano}{a.ano === 2027 && <small style={{ display: "block", fontWeight: 400 }}>a partir de 01/03 (jan. e fev. como 2026)</small>}</td>
                        <td>{pct(a.ibs_uf)}</td><td>{pct(a.ibs_mun)}</td><td>{pct(a.cbs)}</td>
                        <td><span className={`erp-badge ${BADGE_FONTE[a.fonte] ?? "erp-badge-gray"}`}>{ROTULO_FONTE[a.fonte] ?? a.fonte}</span></td>
                        <td><small>{a.pendencia ?? a.fundamento}</small></td>
                        <td>
                          <button className="erp-btn erp-btn-sm" onClick={() => editarAno(a)} disabled={!isAdmin}>Editar</button>{" "}
                          {a.fonte === "EMPRESA" && <button className="erp-btn erp-btn-sm" onClick={() => void voltarParaLei(a.ano)} disabled={busy || !isAdmin}>Remover</button>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div></div></div>
            </>)}

            {aba === "cfop" && (<>
              <div className="erp-fieldset"><div className="erp-fieldset-head">Padrão da operação</div><div className="erp-fieldset-body"><div className="erp-field erp-c12">
                <small>
                  Ordem usada em cada linha da NF-e: o cClassTrib informado na linha › o do CFOP (aqui) › o da classificação fiscal do item ›
                  tributação integral (000001). Use o CFOP para operações que não são venda comum: bonificação, transferência, exportação, remessa.
                </small>
              </div></div></div>
              <div className="erp-fieldset"><div className="erp-fieldset-head">Vincular CFOP</div><div className="erp-fieldset-body">
                <div className="erp-field erp-c2"><label className="erp-label erp-req">CFOP de saída</label>
                  <LookupField<string> value={formCfop.cfop || undefined} loader={loadCfops} entityLabel="CFOP" placeholder="Buscar CFOP" clearable onChange={(c) => setFormCfop((p) => ({ ...p, cfop: c ? String(c) : "" }))} /></div>
                <div className="erp-field erp-c3"><label className="erp-label erp-req">cClassTrib</label>
                  <input className="erp-input num" list="vfis0670-classtrib" maxLength={6} value={formCfop.cclass_trib} onChange={(e) => setFormCfop((p) => ({ ...p, cclass_trib: e.target.value }))} placeholder="410001" />
                  <datalist id="vfis0670-classtrib">{tabela.filter((c) => c.aceita_nfe && c.suportado_emissao).map((c) => <option key={c.cclass_trib} value={c.cclass_trib}>{c.descricao.slice(0, 90)}</option>)}</datalist>
                </div>
                <div className="erp-field erp-c7"><label className="erp-label">Observação</label>
                  <input className="erp-input" value={formCfop.observacao} onChange={(e) => setFormCfop((p) => ({ ...p, observacao: e.target.value }))} /></div>
                {formCfop.cclass_trib.length === 6 && (
                  <div className="erp-field erp-c12"><small>{descricaoDe(formCfop.cclass_trib) ?? "Código fora da tabela oficial."}</small></div>
                )}
                <div className="erp-field erp-c12">
                  <button className="erp-btn erp-btn-primary" onClick={() => void gravarCfop()} disabled={busy || !isAdmin} title={isAdmin ? undefined : SO_ADMIN}>Gravar vínculo</button>
                </div>
              </div></div>
              <div className="erp-fieldset"><div className="erp-fieldset-head">Vínculos — <span style={{ fontWeight: 400, opacity: 0.65 }}>{cfops.length}</span></div><div className="erp-fieldset-body"><div className="erp-field erp-c12">
                <table className="erp-grid">
                  <thead><tr><th>CFOP</th><th>cClassTrib</th><th>Descrição</th><th>Observação</th><th style={{ width: 160 }}>Ações</th></tr></thead>
                  <tbody>
                    {cfops.length === 0 && <tr><td colSpan={5} className="erp-grid-empty">Nenhum CFOP vinculado: todas as linhas seguem a classificação fiscal do item.</td></tr>}
                    {cfops.map((c) => (
                      <tr key={c.cfop}>
                        <td style={{ fontWeight: 600 }}>{c.cfop}</td><td>{c.cclass_trib}</td><td><small>{c.descricao}</small></td><td><small>{c.observacao}</small></td>
                        <td>
                          <button className="erp-btn erp-btn-sm" onClick={() => setFormCfop({ cfop: c.cfop, cclass_trib: c.cclass_trib, observacao: c.observacao ?? "" })} disabled={!isAdmin}>Editar</button>{" "}
                          <button className="erp-btn erp-btn-sm" onClick={() => void removerCfop(c.cfop)} disabled={busy || !isAdmin}>Remover</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div></div></div>
            </>)}

            {aba === "governo" && (<>
              <div className="erp-fieldset"><div className="erp-fieldset-head">Como funciona</div><div className="erp-fieldset-body"><div className="erp-field erp-c12">
                <small>
                  Venda à administração direta, autarquia ou fundação da União, de um Estado, do Distrito Federal ou de um Município. Em 2027 e 2028 o IBS
                  e a CBS da nota vão todos para o ente comprador e as alíquotas levam o redutor do ano (LC 214/2025, art. 370 e 473). Marque aqui os
                  clientes que são entes governamentais e cadastre o redutor do ano: sem ele, a venda a esses clientes não é transmitida.
                  A partir de 2029 a distribuição muda e a venda ao governo é recusada até o sistema ser atualizado.
                </small>
              </div></div></div>
              <div className="erp-fieldset"><div className="erp-fieldset-head">Redutor das compras governamentais</div><div className="erp-fieldset-body">
                <div className="erp-field erp-c2"><label className="erp-label erp-req">Ano</label>
                  <input className="erp-input num" type="number" min={2027} value={formRedutor.ano} onChange={(e) => setFormRedutor((f) => ({ ...f, ano: e.target.value }))} /></div>
                <div className="erp-field erp-c2"><label className="erp-label erp-req">Redutor (%)</label>
                  <input className="erp-input num" value={formRedutor.redutor} onChange={(e) => setFormRedutor((f) => ({ ...f, redutor: e.target.value }))} placeholder="0,0000" /></div>
                <div className="erp-field erp-c6"><label className="erp-label">Fundamento</label>
                  <input className="erp-input" value={formRedutor.observacao} onChange={(e) => setFormRedutor((f) => ({ ...f, observacao: e.target.value }))} placeholder="Ato que fixou o redutor" /></div>
                <div className="erp-field erp-c2"><label className="erp-label">&nbsp;</label>
                  <button className="erp-btn erp-btn-primary" onClick={() => void gravarRedutor()} disabled={busy || !isAdmin || !formRedutor.redutor.trim()} title={isAdmin ? undefined : SO_ADMIN}>Gravar redutor</button></div>
                <div className="erp-field erp-c12">
                  <table className="erp-grid">
                    <thead><tr><th>Ano</th><th>Redutor</th><th>Fundamento</th><th>Alterado em</th></tr></thead>
                    <tbody>
                      {gov.redutores.length === 0 && <tr><td colSpan={4} className="erp-grid-empty">Nenhum redutor cadastrado.</td></tr>}
                      {gov.redutores.map((r) => <tr key={r.ano}><td style={{ fontWeight: 600 }}>{r.ano}</td><td>{pct(Number(r.redutor))}</td><td><small>{r.observacao}</small></td><td><small>{r.atualizado_em ? new Date(r.atualizado_em).toLocaleString("pt-BR") : "—"}</small></td></tr>)}
                    </tbody>
                  </table>
                </div>
              </div></div>
              <div className="erp-fieldset"><div className="erp-fieldset-head">Clientes que são entes governamentais — <span style={{ fontWeight: 400, opacity: 0.65 }}>{gov.clientes.length}</span></div><div className="erp-fieldset-body">
                <div className="erp-field erp-c6"><label className="erp-label erp-req">Cliente</label>
                  <LookupField<number> value={formEnte.code ?? undefined} loader={loadCustomers} entityLabel="cliente" placeholder="Buscar cliente" clearable onChange={(c) => setFormEnte((f) => ({ ...f, code: c ? Number(c) : null }))} /></div>
                <div className="erp-field erp-c4"><label className="erp-label erp-req">Ente</label>
                  <select className="erp-input" value={formEnte.ente} onChange={(e) => setFormEnte((f) => ({ ...f, ente: Number(e.target.value) }))}>
                    {ENTES_GOVERNAMENTAIS.map((o) => <option key={o.valor} value={o.valor}>{o.rotulo}</option>)}
                  </select></div>
                <div className="erp-field erp-c2"><label className="erp-label">&nbsp;</label>
                  <button className="erp-btn erp-btn-primary" onClick={() => formEnte.code && void marcarEnte(formEnte.code, formEnte.ente)} disabled={busy || !isAdmin || !formEnte.code} title={isAdmin ? undefined : SO_ADMIN}>Marcar</button></div>
                <div className="erp-field erp-c12">
                  <table className="erp-grid">
                    <thead><tr><th>Código</th><th>Cliente</th><th>Ente</th><th style={{ width: 120 }}>Ações</th></tr></thead>
                    <tbody>
                      {gov.clientes.length === 0 && <tr><td colSpan={4} className="erp-grid-empty">Nenhum cliente marcado: as vendas seguem a tributação comum.</td></tr>}
                      {gov.clientes.map((c) => (
                        <tr key={c.code}><td>{c.code}</td><td style={{ fontWeight: 600 }}>{c.nome}</td><td>{c.nome_ente}</td>
                          <td><button className="erp-btn erp-btn-sm" onClick={() => void marcarEnte(c.code, null)} disabled={busy || !isAdmin}>Retirar</button></td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div></div>
            </>)}

            {aba === "presumido" && (<>
              <div className="erp-fieldset"><div className="erp-fieldset-head">Compra de sucata e resíduos (coletor incentivado)</div><div className="erp-fieldset-body">
                <div className="erp-field erp-c12"><small>
                  Compras com o cClassTrib 410016 — de pessoa física que coleta ou faz triagem de resíduos, ou de cooperativa ou associação de catadores — dão
                  crédito presumido de CBS de 7% a partir de 01/03/2027 e de IBS a partir de 2029 (LC 214/2025, art. 170). Sucata de cobre não entra. Esse crédito
                  não vai na nota e não entra na apuração do sistema: ele é solicitado por evento no portal da Receita, depois de pagar o fornecedor.
                  Use esta lista para conferir o valor a solicitar em cada mês.
                </small></div>
                <div className="erp-field erp-c2"><label className="erp-label erp-req">Competência</label>
                  <input className="erp-input num" value={competencia} onChange={(e) => setCompetencia(e.target.value)} placeholder="MM/AAAA" /></div>
                <div className="erp-field erp-c2"><label className="erp-label">&nbsp;</label>
                  <button className="erp-btn erp-btn-primary" onClick={() => void consultarPresumido()} disabled={busy}>Consultar</button></div>
                {presumido && <div className="erp-field erp-c8"><label className="erp-label">&nbsp;</label>
                  <div>CBS a solicitar: <b>{((v: string) => Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }))(presumido.total_cbs)}</b> · IBS a solicitar: <b>{((v: string) => Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }))(presumido.total_ibs)}</b></div></div>}
              </div></div>
              {presumido && <div className="erp-fieldset"><div className="erp-fieldset-head">Compras de {presumido.competencia} — <span style={{ fontWeight: 400, opacity: 0.65 }}>{presumido.linhas.length}</span></div><div className="erp-fieldset-body"><div className="erp-field erp-c12">
                <table className="erp-grid">
                  <thead><tr><th>Data</th><th>Nota</th><th>Fornecedor</th><th>Item</th><th>NCM</th><th className="num">Valor</th><th className="num">CBS</th><th className="num">IBS</th></tr></thead>
                  <tbody>
                    {presumido.linhas.length === 0 && <tr><td colSpan={8} className="erp-grid-empty">Nenhuma compra com o cClassTrib 410016 na competência.</td></tr>}
                    {presumido.linhas.map((l, i) => (
                      <tr key={`${l.origem}-${l.nota_id}-${i}`}>
                        <td>{l.data.split("-").reverse().join("/")}</td>
                        <td>{l.numero} <small>{l.origem === "PROPRIA" ? "(entrada própria)" : "(recebida)"}</small></td>
                        <td>{l.fornecedor}</td><td><small>{l.descricao}</small></td><td>{l.ncm}</td>
                        <td className="num">{((v: string) => Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }))(l.valor)}</td>
                        <td className="num" title={l.excluida}>{l.excluida ? <span className="erp-badge erp-badge-amber">Sem crédito</span> : <>{((v: string) => Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }))(l.credito_cbs)} <small>({pct(Number(l.perc_cbs))})</small></>}</td>
                        <td className="num">{((v: string) => Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }))(l.credito_ibs)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div></div></div>}
            </>)}

            {aba === "tabela" && (<>
              <div className="erp-fieldset"><div className="erp-fieldset-head">Filtro — <span style={{ fontWeight: 400, opacity: 0.65 }}>{tabela[0]?.versao_tabela ?? ""}</span></div><div className="erp-fieldset-body">
                <div className="erp-field erp-c5"><label className="erp-label">CST</label>
                  <select className="erp-input" value={filtroCst} onChange={(e) => setFiltroCst(e.target.value)}>
                    <option value="">Todos</option>
                    {csts.map(([cst, nome]) => <option key={cst} value={cst}>{cst} — {nome}</option>)}
                  </select></div>
                <div className="erp-field erp-c7"><label className="erp-label">Código ou texto</label>
                  <input className="erp-input" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="ex.: exportação, 200030" /></div>
              </div></div>
              <div className="erp-fieldset"><div className="erp-fieldset-head">Classificações admitidas na NF-e — <span style={{ fontWeight: 400, opacity: 0.65 }}>{tabelaFiltrada.length}</span></div><div className="erp-fieldset-body"><div className="erp-field erp-c12">
                <table className="erp-grid">
                  <thead><tr><th>cClassTrib</th><th>CST</th><th>Descrição</th><th>Tributa</th><th>Redução IBS/CBS</th><th>Vigência</th><th>Emissão</th></tr></thead>
                  <tbody>
                    {tabelaFiltrada.map((c) => (
                      <tr key={c.cclass_trib}>
                        <td style={{ fontWeight: 600 }}>{c.cclass_trib}</td>
                        <td>{c.cst}</td>
                        <td><small>{c.descricao}</small>{c.url_legislacao && <> · <a href={c.url_legislacao} target="_blank" rel="noreferrer">lei</a></>}</td>
                        <td>{c.exige_tributacao ? <span className="erp-badge erp-badge-green">Sim</span> : <span className="erp-badge erp-badge-gray">Não</span>}</td>
                        <td>{c.reducao_aliquota ? `${pct(c.perc_reducao_ibs)} / ${pct(c.perc_reducao_cbs)}` : "—"}</td>
                        <td><small>{c.vigencia_inicio}{c.vigencia_fim ? ` a ${c.vigencia_fim}` : ""}</small>{!c.vigente_hoje && <> <span className="erp-badge erp-badge-red">fora</span></>}</td>
                        <td>{c.suportado_emissao ? <span className="erp-badge erp-badge-green">Suportado</span> : <span className="erp-badge erp-badge-gray" title="Exige grupos (diferimento, monofásico, crédito, ajuste, alíquota fixa ou tributação regular) que a emissão ainda não preenche">Ainda não</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div></div></div>
            </>)}
          </div>
        </section>
      </div>

      <footer className="erp-statusbar">
        <div style={{ display: "contents" }}>
          <div className="erp-status-item">CFOPs vinculados: <strong>{cfops.length}</strong></div>
          <div className="erp-status-item">Pendentes até {new Date().getFullYear() + 1}: <strong>{pendentes.length}</strong></div>
        </div>
        <div className="erp-status-spacer" /><span className="erp-status-brand">GRUPO VENTURE LTDA — VentureERP</span>
      </footer>
    </div>
  );
}

import { useState, useCallback, useEffect, useMemo } from "react";
import { usePode } from "@/store/acessoStore";
import {
  type SupplierDTO, type SupplierTypeDTO, type ContactTypeDTO, type PendenciaDTO,
  type PersonType, type DocumentType, type FreightType, type IcmsContributor, type ViticolaObligation, type TrackingPlatform,
  listSuppliers, getSupplier, createSupplier, updateSupplier, blockSupplier, unblockSupplier,
  listSupplierTypes, listContactTypes, listPendencias, atualizarDaReceita, addAddress, addPhone, addEmail,
} from "@/services/supplierService";
import { errMessage, type Obj, parseStr, parseNum } from "@/services/fiscalShared";
import { validateCNPJOrCPF, limparDocumento } from "@/utils/validation";
import { ExportButton } from "@/components/ui/ExportButton";
import { lookupCnpj, type CnpjLookup } from "@/services/customerService";
import { AbaDados } from "./fornecedor/AbaDados";
import { AbaFiscal } from "./fornecedor/AbaFiscal";
import { AbaCompras } from "./fornecedor/AbaCompras";
import { AbaFinanceiro } from "./fornecedor/AbaFinanceiro";
import { AbaEnderecos } from "./fornecedor/AbaEnderecos";
import { AbaContatos } from "./fornecedor/AbaContatos";
import { AbaDocumentos } from "./fornecedor/AbaDocumentos";
import { AbaHistorico } from "./fornecedor/AbaHistorico";
import { PendenciasDoCadastro } from "./fornecedor/PendenciasDoCadastro";
import { ConfiguracoesFornecedor } from "./fornecedor/ConfiguracoesFornecedor";
import { ABRANGENCIAS_BLOQUEIO, rotuloAbrangencia, abaDaPendencia, mascararDocumento, type AbaFornecedor } from "./fornecedor/formato";
import { dataHoraBr, type AbaProps, type Feedback } from "./fornecedor/contexto";
import { iqfResumos, type IQFResumo } from "@/services/procurementService";
import { ClasseIqf } from "@/components/screens/inspecao/iqfClasse";

const SYS_USER = "00000000-0000-0000-0000-000000000000";
const MA_RE = /^[A-Z]{2}-\d{5}-\d$/;
const NO_IE_KINDS = ["TRANSPORTADORA", "TRANSP_REDESP", "REDESPACHO"];

const EMPTY: SupplierDTO = {
  name: "", trade_name: "", person_type: "JURIDICA", document_type: "CNPJ", document_number: "",
  state_registration: "", supplier_type_code: undefined, freight_type: "CIF", icms_contributor: "CONTRIBUINTE",
  is_representative: false, is_customer: false, is_mei: false, viticola_obligation: "NUNCA", tracking_platform: "NENHUM",
  is_active: true,
};

const ABAS: { id: AbaFornecedor; rotulo: string; precisaCodigo: boolean }[] = [
  { id: "dados", rotulo: "Dados", precisaCodigo: false },
  { id: "fiscal", rotulo: "Fiscal", precisaCodigo: false },
  { id: "compras", rotulo: "Compras", precisaCodigo: true },
  { id: "financeiro", rotulo: "Financeiro", precisaCodigo: true },
  { id: "enderecos", rotulo: "Endereços", precisaCodigo: true },
  { id: "contatos", rotulo: "Contatos", precisaCodigo: true },
  { id: "documentos", rotulo: "Documentos", precisaCodigo: true },
  { id: "historico", rotulo: "Histórico", precisaCodigo: true },
];

/** O fornecedor como o formulário o edita, a partir do detalhe do servidor. */
function doDetalhe(code: number, o: Obj, types: SupplierTypeDTO[]): SupplierDTO {
  const s = (...k: string[]) => parseStr(o, ...k);
  // O servidor devolve o ID do tipo; o formulário e a gravação usam o CÓDIGO.
  const tipoId = parseNum(o, "supplier_type_id", "SupplierTypeID");
  return {
    ...EMPTY, code,
    name: s("name", "Name"), trade_name: s("trade_name", "TradeName"),
    person_type: (s("person_type", "PersonType") || "JURIDICA") as PersonType,
    document_type: (s("document_type", "DocumentType") || "CNPJ") as DocumentType,
    document_number: s("document_number", "DocumentNumber"),
    state_registration: s("state_registration", "StateRegistration"),
    municipal_registration: s("municipal_registration", "MunicipalRegistration"),
    supplier_type_code: tipoId ? types.find((t) => t.id === tipoId)?.code : undefined,
    freight_type: (s("freight_type", "FreightType") || "CIF") as FreightType,
    icms_contributor: (s("icms_contributor", "IcmsContributor") || "CONTRIBUINTE") as IcmsContributor,
    viticola_obligation: (s("viticola_obligation", "ViticolaObligation") || "NUNCA") as ViticolaObligation,
    tracking_platform: (s("tracking_platform", "TrackingPlatform") || "NENHUM") as TrackingPlatform,
    gln_code: s("gln_code", "GlnCode"),
    agriculture_ministry_registration: s("agriculture_ministry_registration", "AgricultureMinistryRegistration"),
    corporate_code: parseNum(o, "corporate_code", "CorporateCode") || undefined,
    payment_condition_id: parseNum(o, "payment_condition_id", "PaymentConditionID") || undefined,
    // Sem ler aqui, a gravação mandava vazio e apagava transportadora e região.
    carrier_id: parseNum(o, "carrier_id", "CarrierID") || undefined,
    region_id: parseNum(o, "region_id", "RegionID") || undefined,
    is_representative: o.is_representative === true, is_customer: o.is_customer === true, is_mei: o.is_mei === true,
    homologated: o.homologated === true,
    // Sem ler a situação aqui, a gravação mandava o fornecedor de volta como inativo.
    is_active: o.is_active !== false && o.IsActive !== false,
    billing_receipt_status: s("billing_receipt_status", "BillingReceiptStatus") || undefined,
    tax_regime: s("tax_regime") || undefined,
    default_payment_method: s("default_payment_method") || undefined,
    blocked: o.blocked === true, block_reason: s("block_reason") || undefined, block_scope: s("block_scope") || undefined,
    registration_status: s("registration_status") || undefined, registration_checked_at: s("registration_checked_at") || undefined,
  };
}

export function Vsup0500Page(): JSX.Element {
  const [editMode, setEditMode] = useState(false);
  const [aba, setAba] = useState<AbaFornecedor>("dados");
  const [onlyActive, setOnlyActive] = useState(true);
  const [search, setSearch] = useState("");
  const [list, setList] = useState<SupplierDTO[]>([]);
  const [types, setTypes] = useState<SupplierTypeDTO[]>([]);
  const [contactTypes, setContactTypes] = useState<ContactTypeDTO[]>([]);
  const [form, setForm] = useState<SupplierDTO>(EMPTY);
  // IQF do fornecedor aberto (VAVF0300): complementar, some se não houver.
  const [iqf, setIqf] = useState<IQFResumo | undefined>();
  useEffect(() => {
    let vivo = true;
    setIqf(undefined);
    if (form.code) iqfResumos([form.code]).then((m) => { if (vivo) setIqf(m.get(form.code!)); }).catch(() => undefined);
    return () => { vivo = false; };
  }, [form.code]);
  const [editing, setEditing] = useState(false);
  const [detail, setDetail] = useState<Obj | null>(null);
  const [pendencias, setPendencias] = useState<PendenciaDTO[]>([]);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [cnpjData, setCnpjData] = useState<CnpjLookup | null>(null);
  const [busy, setBusy] = useState(false);
  const [painel, setPainel] = useState<"pendencias" | "configuracoes" | null>(null);
  const [bloqueio, setBloqueio] = useState<{ scope: string; reason: string } | null>(null);
  // Sobe a cada leitura do fornecedor: o histórico recarrega depois de cada gravação.
  const [versao, setVersao] = useState(0);

  const carregarApoio = useCallback(async () => {
    const [t, c] = await Promise.all([listSupplierTypes().catch(() => [] as SupplierTypeDTO[]), listContactTypes().catch(() => [] as ContactTypeDTO[])]);
    setTypes(t); setContactTypes(c);
  }, []);
  const reload = useCallback(async () => {
    setBusy(true);
    try { setList(await listSuppliers(onlyActive)); }
    catch (e) { setFeedback({ type: "error", message: errMessage(e, "Falha ao listar fornecedores.") }); }
    finally { setBusy(false); }
  }, [onlyActive]);
  useEffect(() => { void reload(); }, [reload]);
  useEffect(() => { void carregarApoio(); }, [carregarApoio]);

  const setF: AbaProps["setF"] = (k, v) => { setForm((p) => ({ ...p, [k]: v })); setFeedback(null); };
  const kindOf = (code?: number) => types.find((t) => t.code === code)?.kind;
  // Mesma regra do backend: a inscrição é exigida quando o tipo pede (transportadora
  // e redespacho não pedem) e o fornecedor é contribuinte de ICMS.
  const ieRequired = !NO_IE_KINDS.includes(kindOf(form.supplier_type_code) ?? "") && form.icms_contributor === "CONTRIBUINTE";

  function novo() { setForm(EMPTY); setEditing(false); setDetail(null); setPendencias([]); setCnpjData(null); setAba("dados"); setEditMode(true); setFeedback(null); }

  /** Abre o fornecedor. Com `naAba`, vai direto para ela; sem, ao recarregar fica onde estava. */
  async function abrir(code: number, opcoes: { recarregar?: boolean; naAba?: AbaFornecedor } = {}) {
    setBusy(true); if (!opcoes.recarregar) setFeedback(null);
    setCnpjData(null);
    try {
      const [raw, tps] = await Promise.all([getSupplier(code), types.length ? types : listSupplierTypes().catch(() => [] as SupplierTypeDTO[])]);
      if (!types.length) setTypes(tps);
      setDetail(raw); setForm(doDetalhe(code, raw, tps)); setVersao((v) => v + 1);
      setEditing(true); setEditMode(true);
      if (opcoes.naAba) setAba(opcoes.naAba); else if (!opcoes.recarregar) setAba("dados");
      setPendencias(await listPendencias(code).catch(() => []));
    } catch (e) { setFeedback({ type: "error", message: errMessage(e) }); } finally { setBusy(false); }
  }

  function validar(): string | null {
    if (!form.name.trim()) return "Razão social é obrigatória.";
    if (!form.document_number.trim()) return "Documento é obrigatório.";
    if ((form.document_type === "CNPJ" || form.document_type === "CPF") && !validateCNPJOrCPF(form.document_number)) return "CNPJ/CPF inválido (dígito verificador não confere).";
    if (ieRequired && !form.state_registration?.trim()) return "Informe a inscrição estadual (aba Fiscal): fornecedor contribuinte de ICMS tem inscrição. Se não é contribuinte, mude \"Contribuinte de ICMS\".";
    if (form.tax_regime === "MEI" && form.person_type === "FISICA") return "MEI não é permitido para pessoa física.";
    if (form.agriculture_ministry_registration?.trim() && !MA_RE.test(form.agriculture_ministry_registration.trim())) return "Registro no M.A. deve seguir o formato AA-99999-9.";
    return null;
  }

  async function salvar() {
    const err = validar(); if (err) { setFeedback({ type: "error", message: err }); return; }
    setBusy(true); setFeedback(null);
    const dto: SupplierDTO = { ...form, is_active: form.is_active !== false, is_mei: form.tax_regime ? form.tax_regime === "MEI" : form.is_mei };
    try {
      if (editing) {
        const salvo = await updateSupplier(dto);
        setFeedback({ type: "success", message: salvo.avisos?.length ? `Fornecedor atualizado. Atenção: ${salvo.avisos.join("; ")}.` : "Fornecedor atualizado." });
        await abrir(form.code!, { recarregar: true });
      } else {
        const created = await createSupplier({ ...dto, created_by: SYS_USER });
        // O que veio da consulta do CNPJ entra junto: endereço, telefone e e-mail.
        if (created?.code && cnpjData) {
          const a = cnpjData.address;
          if (a?.street || a?.city) await addAddress({ supplier_code: created.code, address_type: "COMERCIAL", is_default: true, zip_code: a.zip_code, street: a.street, number: a.number, complement: a.complement, neighborhood: a.neighborhood, city: a.city, uf: a.uf, country: "Brasil" }).catch(() => undefined);
          if (cnpjData.phone) await addPhone({ supplier_code: created.code, number: cnpjData.phone, ranking: 1 }).catch(() => undefined);
          if (cnpjData.email) await addEmail({ supplier_code: created.code, email: cnpjData.email, ranking: 1 }).catch(() => undefined);
          // Grava a situação na Receita e o regime (com o endereço já criado, a
          // consulta não cria outro). Fora do ar, fica a pendência para consultar depois.
          await atualizarDaReceita(created.code).catch(() => undefined);
        }
        setFeedback({ type: "success", message: created?.code ? `Fornecedor ${created.code} criado.` : "Fornecedor criado." });
        if (created?.code) await abrir(created.code, { recarregar: true });
      }
      await reload();
    } catch (e) { setFeedback({ type: "error", message: errMessage(e) }); }
    finally { setBusy(false); }
  }

  async function consultarCnpj() {
    setBusy(true); setFeedback(null);
    try {
      const data = await lookupCnpj(form.document_number);
      setCnpjData(data);
      setForm((c) => ({
        ...c,
        name: data.legal_name || c.name,
        trade_name: data.trade_name || c.trade_name,
        state_registration: data.state_registration || c.state_registration,
        tax_regime: data.mei ? "MEI" : data.simples_optant ? "SIMPLES" : c.tax_regime ?? "NORMAL",
        registration_status: data.registration_status || c.registration_status,
      }));
      const irregular = data.registration_status && data.registration_status.toUpperCase() !== "ATIVA";
      setFeedback({ type: irregular ? "error" : "info", message: irregular
        ? `Atenção: situação na Receita ${data.registration_status}. Comprar de CNPJ irregular pode tornar o crédito do imposto inidôneo.`
        : "Dados da Receita preenchidos. Endereço, telefone e e-mail entram junto ao salvar." });
    } catch (e) { setFeedback({ type: "error", message: errMessage(e) }); } finally { setBusy(false); }
  }

  async function consultarReceita() {
    if (!form.code) return;
    setBusy(true); setFeedback(null);
    try {
      const r = await atualizarDaReceita(form.code);
      await abrir(form.code, { recarregar: true });
      setFeedback(r.avisos.length ? { type: "error", message: r.avisos.join(" ") } : { type: "success", message: `Receita consultada: situação ${r.fornecedor.registration_status ?? "não informada"}.` });
    } catch (e) { setFeedback({ type: "error", message: errMessage(e) }); } finally { setBusy(false); }
  }

  async function confirmarBloqueio() {
    if (!form.code || !bloqueio) return;
    if (!bloqueio.reason.trim()) { setFeedback({ type: "error", message: "Informe o motivo do bloqueio: ele aparece para quem tentar usar o fornecedor." }); return; }
    setBusy(true); setFeedback(null);
    try {
      await blockSupplier(form.code, bloqueio.reason.trim(), bloqueio.scope);
      setBloqueio(null);
      setFeedback({ type: "success", message: `Fornecedor bloqueado: ${rotuloAbrangencia(bloqueio.scope).toLowerCase()}.` });
      await abrir(form.code, { recarregar: true }); await reload();
    } catch (e) { setFeedback({ type: "error", message: errMessage(e) }); } finally { setBusy(false); }
  }

  // Levantar o bloqueio destrava compra ou pagamento: é de quem aprova.
  const podeLiberar = usePode("suprimentos", "APROVAR");

  async function liberar() {
    if (!form.code) return;
    setBusy(true); setFeedback(null);
    try { await unblockSupplier(form.code); setFeedback({ type: "success", message: "Fornecedor liberado." }); await abrir(form.code, { recarregar: true }); await reload(); }
    catch (e) { setFeedback({ type: "error", message: errMessage(e) }); } finally { setBusy(false); }
  }

  async function run(fn: () => Promise<void>, ok: string) {
    if (!form.code) { setFeedback({ type: "error", message: "Salve o fornecedor antes de editar as pastas." }); return; }
    setBusy(true); setFeedback(null);
    try { await fn(); setFeedback({ type: "success", message: ok }); await abrir(form.code, { recarregar: true }); }
    catch (e) { setFeedback({ type: "error", message: errMessage(e) }); } finally { setBusy(false); }
  }

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return list;
    const doc = /\d/.test(q) ? limparDocumento(q) : ""; // CNPJ alfanumérico: compara com as letras
    return list.filter((s) => String(s.code ?? "").includes(q) || s.name.toLowerCase().includes(q) || (s.trade_name ?? "").toLowerCase().includes(q)
      || (doc.length > 0 && limparDocumento(s.document_number ?? "").includes(doc)));
  }, [list, search]);

  const props: AbaProps = { form, setF, detail, busy, editing, run, setFeedback };
  const situacaoReceita = form.registration_status;

  return (
    <div className="erp-screen">
      <header className="erp-titlebar">
        <div className="erp-brand"><div className="erp-brand-logo">V</div></div>
        <nav className="erp-crumbs">
          <span className="erp-crumb-mut">Suprimento</span>
          <span className="erp-crumb-sep">›</span>
          <span className="erp-crumb-cur">Cadastro de Fornecedor</span>
          <span className="erp-crumb-code">VSUP0500</span>
        </nav>
        <div className="erp-titlebar-spacer" />
        <span className="erp-titlebar-meta">Quem é, como compra, como recebe e como paga</span>
      </header>

      <div className="erp-toolbar">
        <div className="erp-tgroup">
          <button className="erp-btn erp-btn-primary" onClick={novo} disabled={busy}>
            <svg width="13" height="13" viewBox="0 0 14 14" fill="none"><path d="M7 2v10M2 7h10" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/></svg>
            Novo fornecedor
          </button>
        </div>
        {editMode && (
          <div className="erp-tgroup">
            <span className="erp-tgroup-label">Ações</span>
            <button className="erp-btn erp-btn-dark" onClick={() => void salvar()} disabled={busy}>{busy && <span className="erp-spin" />}{editing ? "Salvar alterações" : "Salvar"}</button>
            {form.code && (form.blocked
              ? <button className="erp-btn erp-btn-primary" onClick={() => void liberar()} disabled={busy || !podeLiberar} title={podeLiberar ? undefined : "Liberar o fornecedor bloqueado é de quem tem a permissão de aprovar em Suprimentos"}>Liberar</button>
              : <button className="erp-btn erp-btn-danger" onClick={() => setBloqueio({ scope: "TUDO", reason: "" })} disabled={busy}>Bloquear…</button>)}
          </div>
        )}
        <div className="erp-tgroup">
          <button className="erp-btn" onClick={() => setPainel("pendencias")} disabled={busy}>Pendências do cadastro</button>
          <button className="erp-btn" onClick={() => setPainel("configuracoes")} disabled={busy}>Configurações</button>
        </div>
        <div className="erp-tgroup">
          <label className="erp-check"><input type="checkbox" checked={!onlyActive} onChange={(e) => setOnlyActive(!e.target.checked)} /><span>Incluir inativos</span></label>
        </div>
        <div className="erp-tspacer" />
        <div className="erp-tgroup"><ExportButton title="VSUP0500 — Cadastro de Fornecedor" filename="vsup0500" /></div>
      </div>

      <div className="erp-content">
        {feedback && <div className={`erp-feedback ${feedback.type}`}>{busy && <span className="erp-spin" />}{feedback.message}</div>}

        <div className="erp-main">
          <aside className="erp-list-panel">
            <div className="erp-panel-head">
              <span className="erp-panel-title">Fornecedores</span><span className="erp-count">{visible.length}</span>
              <div className="erp-panel-head-spacer" />
              <input className="erp-search" placeholder="Nome, código ou CNPJ…" value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
            <div className="erp-list">
              {visible.length === 0 && <div className="erp-list-empty">Nenhum fornecedor.</div>}
              {visible.map((s) => (
                <div key={s.code} className={`erp-list-row${editMode && form.code === s.code ? " sel" : ""}`} onClick={() => s.code && void abrir(s.code)}>
                  <span className="erp-list-code">#{s.code}</span>
                  <span className="erp-list-sub">{s.name}</span>
                  <div className="erp-list-meta">
                    {s.blocked ? <span className="erp-badge err">Bloqueado</span> : s.is_active === false ? <span className="erp-badge draft">Inativo</span> : <span className="erp-badge ok">Liberado</span>}
                    <span style={{ marginLeft: "auto", fontSize: 11, color: "var(--v-text-3)" }}>{mascararDocumento(s.document_number, s.document_type)}</span>
                  </div>
                </div>
              ))}
            </div>
          </aside>

          <section className="erp-detail-panel">
            {!editMode ? (
              <div className="erp-detail-empty">
                <svg width="46" height="46" viewBox="0 0 24 24" fill="none"><path d="M4 20v-1a5 5 0 015-5h6a5 5 0 015 5v1" stroke="currentColor" strokeWidth="1.4"/><circle cx="12" cy="8" r="4" stroke="currentColor" strokeWidth="1.4"/></svg>
                <div className="erp-detail-empty-title">Nenhum fornecedor selecionado</div>
                <div className="erp-detail-empty-sub">Selecione um fornecedor à esquerda ou clique em <strong>Novo fornecedor</strong>.</div>
              </div>
            ) : (
              <>
                <div style={{ padding: "10px 14px", borderBottom: "1px solid var(--v-border)", display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
                  <strong style={{ fontSize: 15 }}>{editing ? `#${form.code} ${form.name}` : "Novo fornecedor"}</strong>
                  {editing && (form.is_active === false ? <span className="erp-badge draft">Inativo</span> : <span className="erp-badge ok">Ativo</span>)}
                  {editing && iqf && (iqf.classe || iqf.em_avaliacao) && <ClasseIqf classe={iqf.classe} iqf={iqf.iqf} emAvaliacao={iqf.em_avaliacao} prefixo
                    situacao={`${iqf.situacao} — IQF de ${iqf.recebimentos} recebimento(s)${iqf.rnc ? `, ${iqf.rnc} RNC` : ""}; detalhes na VAVF0300`} />}
                  {form.blocked && <span className="erp-badge err" title={form.block_reason}>Bloqueado: {rotuloAbrangencia(form.block_scope ?? "TUDO").toLowerCase()}{form.block_reason ? ` — ${form.block_reason}` : ""}</span>}
                  {editing && form.document_type === "CNPJ" && (situacaoReceita
                    ? <span className={`erp-badge ${situacaoReceita.toUpperCase() === "ATIVA" ? "info" : "err"}`} title={`Consultada em ${dataHoraBr(form.registration_checked_at)}`}>Receita: {situacaoReceita}</span>
                    : <span className="erp-badge draft">Receita não consultada</span>)}
                  {pendencias.map((p) => (
                    <button key={p.codigo + p.mensagem} className={`erp-badge ${p.nivel === "IMPEDE" ? "err" : "warn"}`} style={{ cursor: "pointer", border: 0 }} title={p.como_resolver} onClick={() => setAba(abaDaPendencia(p.codigo))}>{p.mensagem}</button>
                  ))}
                </div>
                <div className="erp-tabs">
                  {ABAS.map((a) => <button key={a.id} className={`erp-tab${aba === a.id ? " active" : ""}`} onClick={() => setAba(a.id)} disabled={a.precisaCodigo && !form.code} title={a.precisaCodigo && !form.code ? "Salve o fornecedor primeiro" : undefined}>{a.rotulo}</button>)}
                </div>
                <div className="erp-detail-body">
                  {aba === "dados" && <AbaDados {...props} types={types} onConsultarCnpj={() => void consultarCnpj()} />}
                  {aba === "fiscal" && <AbaFiscal key={form.code ?? "novo"} {...props} ieRequired={ieRequired} onConsultarReceita={() => void consultarReceita()} />}
                  {aba === "compras" && form.code && <AbaCompras {...props} />}
                  {aba === "financeiro" && form.code && <AbaFinanceiro {...props} />}
                  {aba === "enderecos" && form.code && <AbaEnderecos {...props} />}
                  {aba === "contatos" && form.code && <AbaContatos {...props} contactTypes={contactTypes} />}
                  {aba === "documentos" && form.code && <AbaDocumentos {...props} />}
                  {aba === "historico" && form.code && <AbaHistorico key={`${form.code}-${versao}`} code={form.code} />}
                </div>
              </>
            )}
          </section>
        </div>
      </div>

      {bloqueio && (
        <div className="erp-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="sup-bloq" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) setBloqueio(null); }}>
          <div className="erp-modal" style={{ width: "min(560px, 94vw)" }}>
            <div className="erp-modal-head"><div><strong id="sup-bloq">Bloquear #{form.code} {form.name}</strong>
              <div className="erp-field-hint">O bloqueio vale até alguém liberar, e fica no histórico com o motivo.</div></div>
              <button className="erp-btn erp-btn-sm" onClick={() => setBloqueio(null)} disabled={busy}>Fechar</button></div>
            <div className="erp-modal-body">
              <div className="erp-field erp-c12"><label className="erp-label">O que fica bloqueado</label>
                {ABRANGENCIAS_BLOQUEIO.map((a) => (
                  <label key={a.valor} className="erp-check" style={{ display: "flex", marginBottom: 4 }}>
                    <input type="radio" name="abrangencia" checked={bloqueio.scope === a.valor} onChange={() => setBloqueio((b) => b && { ...b, scope: a.valor })} />
                    <span><strong>{a.rotulo}</strong> — {a.explica}</span>
                  </label>
                ))}
              </div>
              <div className="erp-field erp-c12"><label className="erp-label erp-req">Motivo</label>
                <textarea className="erp-input" rows={3} value={bloqueio.reason} onChange={(e) => setBloqueio((b) => b && { ...b, reason: e.target.value })} placeholder="Ex.: CND federal vencida; entregas com defeito recorrente" />
              </div>
            </div>
            <div className="erp-modal-actions">
              <button className="erp-btn" onClick={() => setBloqueio(null)} disabled={busy}>Voltar</button>
              <button className="erp-btn erp-btn-danger" onClick={() => void confirmarBloqueio()} disabled={busy}>Bloquear</button>
            </div>
          </div>
        </div>
      )}
      {painel === "pendencias" && <PendenciasDoCadastro onFechar={() => setPainel(null)} onAbrir={(code, naAba) => { setPainel(null); void abrir(code, { naAba }); }} />}
      {painel === "configuracoes" && <ConfiguracoesFornecedor types={types} contactTypes={contactTypes} onMudou={carregarApoio} onFechar={() => setPainel(null)} />}

      <footer className="erp-statusbar">
        <div className="erp-status-item">Fornecedores: <strong>{list.length}</strong></div>
        {form.code ? <div className="erp-status-item">Editando: <strong>#{form.code}</strong></div> : null}
        <div className="erp-status-spacer" />
        <span className="erp-status-brand">GRUPO VENTURE LTDA — VentureERP</span>
      </footer>
    </div>
  );
}

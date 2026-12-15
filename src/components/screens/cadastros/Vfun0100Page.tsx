import { PerfilFuncionarioPanel } from "./PerfilFuncionarioPanel";
import { FuncionarioRhPanel } from "./FuncionarioRhPanel";
import { CargosPanel } from "./CargosPanel";
import { HabilitacoesPanel } from "./HabilitacoesPanel";
import { HabilitacoesFuncionarioPanel } from "./HabilitacoesFuncionarioPanel";
import { AusenciasAsoPanel } from "./AusenciasAsoPanel";
import { DesligamentoPanel } from "./DesligamentoPanel";
import { LgpdPanel } from "./LgpdPanel";
import { EpiFerramentasPanel } from "./EpiFerramentasPanel";
import { TreinamentosPanel } from "./TreinamentosPanel";
import { SegurancaPanel } from "./SegurancaPanel";
import { FotoFuncionario } from "./FotoFuncionario";
import { SetoresSecao } from "./SetoresSecao";
import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import {
  type EmployeeDTO, type EmployeeRole, type AssignmentChange, type CompanyUser, type JobPosition,
  PAPEIS, VINCULOS, TURNOS,
  listEmployees, createEmployee, updateEmployee, deactivateEmployee, getEmployeeHistory, listCompanyUsers, listJobPositions,
  setEmployeeBadge, setEmployeePin, listDesligadosComPendencias, type DesligadoComPendencia,
} from "@/services/employeeService";
import { listarSetores, type Setor } from "@/services/setorService";
import { errMessage } from "@/services/fiscalShared";
import { ExportButton } from "@/components/ui/ExportButton";
import { LookupField } from "@/components/ui/LookupField";
import { confirmar } from "@/components/ui/dialogos";
import { loadCostCentersById } from "@/services/lookups";
import { openErpScreenWindow } from "@/utils/windowManager";

type Feedback = { type: "success" | "error" | "info"; message: string } | null;
/** Lista de funcionários, ficha de um funcionário, ou os cadastros da empresa usados nas fichas. */
type Visao = "lista" | "ficha" | "apoio";
type Aba = "geral" | "acesso" | "habilitacoes" | "epi" | "rh" | "saude" | "historico" | "desligamento" | "lgpd";
type Apoio = "setores" | "cargos" | "habilitacoes" | "epis" | "cursos" | "matriz";
const EMPTY: EmployeeDTO = { code: 0, name: "", situation: "ACTIVE", contract_type: "CLT", participates_budget: false, roles: [] };
const rotuloPapel = (r: string) => PAPEIS.find((p) => p.value === r)?.label.split(" (")[0] ?? r;
const rotuloVinculo = (v?: string) => VINCULOS.find(([k]) => k === v)?.[1] ?? v ?? "";

const ABAS: [Aba, string][] = [
  ["geral", "Dados gerais"], ["acesso", "Acesso e funções"], ["habilitacoes", "Habilitações e treinamentos"],
  ["epi", "EPI e ferramentas"], ["rh", "Dados pessoais (RH)"], ["saude", "Ausências e ASO"], ["historico", "Histórico"], ["desligamento", "Desligamento"], ["lgpd", "LGPD"],
];
const APOIO: [Apoio, string][] = [
  ["setores", "Setores"], ["cargos", "Cargos"], ["habilitacoes", "Habilitações"], ["epis", "EPIs"], ["cursos", "Treinamentos"], ["matriz", "Exigências do setor"],
];

export function Vfun0100Page(): JSX.Element {
  const [list, setList] = useState<EmployeeDTO[]>([]);
  const [form, setForm] = useState<EmployeeDTO>(EMPTY);
  const [editing, setEditing] = useState(false);
  const [visao, setVisao] = useState<Visao>("lista");
  const [aba, setAba] = useState<Aba>("geral");
  const [habVersao, setHabVersao] = useState(0); // treinamento que concede habilitação recarrega a lista dela
  const [apoio, setApoio] = useState<Apoio>("setores");
  const [saidos, setSaidos] = useState<DesligadoComPendencia[]>([]);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [busy, setBusy] = useState(false);
  const [filtro, setFiltro] = useState("");
  const [soAtivos, setSoAtivos] = useState(true);
  const [cargos, setCargos] = useState<JobPosition[]>([]);
  const [setores, setSetores] = useState<Setor[]>([]);
  const [usuarios, setUsuarios] = useState<CompanyUser[]>([]);
  const [historico, setHistorico] = useState<AssignmentChange[]>([]);
  const [cracha, setCracha] = useState("");
  const [pin, setPin] = useState("");
  const corpo = useRef<HTMLDivElement>(null);

  const reload = useCallback(async () => {
    setBusy(true);
    try { setList(await listEmployees()); }
    catch (e) { setFeedback({ type: "error", message: errMessage(e, "Falha ao listar funcionários.") }); }
    finally { setBusy(false); }
  }, []);
  const reloadApoio = useCallback(() => {
    // Cada lista falha sozinha: setor e usuários dependem de outros módulos.
    listJobPositions().then(setCargos).catch(() => setCargos([]));
    listarSetores().then(setSetores).catch(() => setSetores([]));
    listCompanyUsers().then(setUsuarios).catch(() => setUsuarios([]));
  }, []);
  useEffect(() => { void reload(); reloadApoio(); }, [reload, reloadApoio]);
  // Quem saiu com pendências: relido sempre que a lista aparece (depois de passar, some dela).
  useEffect(() => {
    if (visao === "lista") listDesligadosComPendencias().then(setSaidos).catch(() => setSaidos([]));
  }, [visao, list]);

  useEffect(() => {
    if (visao !== "ficha" || aba !== "historico" || !editing || !form.code) return;
    getEmployeeHistory(form.code).then(setHistorico).catch((e) => setFeedback({ type: "error", message: errMessage(e) }));
  }, [visao, aba, editing, form.code]);

  const visiveis = useMemo(() => {
    const q = filtro.trim().toLowerCase();
    return list.filter((e) => (!soAtivos || e.situation === "ACTIVE")
      && (!q || `${e.code} ${e.name} ${e.social_name ?? ""} ${e.role ?? ""} ${e.department_name ?? ""}`.toLowerCase().includes(q)));
  }, [list, filtro, soAtivos]);
  const gestores = useMemo(() => list.filter((e) => e.situation === "ACTIVE" && e.code !== form.code), [list, form.code]);

  function setF<K extends keyof EmployeeDTO>(k: K, v: EmployeeDTO[K]) { setForm((p) => ({ ...p, [k]: v })); setFeedback(null); }
  function irPara(v: Visao) { setVisao(v); setFeedback(null); corpo.current?.scrollTo({ top: 0 }); }
  function novo() { setForm(EMPTY); setEditing(false); setAba("geral"); setCracha(""); setPin(""); irPara("ficha"); }
  function abrir(e: EmployeeDTO, naAba: Aba = "geral") {
    setForm({ ...EMPTY, ...e, roles: e.roles ?? [] }); setCracha(e.badge_code ?? ""); setPin(""); setEditing(true);
    setAba(naAba); irPara("ficha");
  }

  function temPapel(r: string) { return (form.roles ?? []).some((x) => x.role === r); }
  function alternaPapel(r: string, on: boolean) {
    setF("roles", on ? [...(form.roles ?? []), { role: r }] : (form.roles ?? []).filter((x) => x.role !== r));
  }
  function mudaPapel(r: string, patch: Partial<EmployeeRole>) {
    setF("roles", (form.roles ?? []).map((x) => (x.role === r ? { ...x, ...patch } : x)));
  }

  async function salvar() {
    if (!form.name.trim()) { setFeedback({ type: "error", message: "Nome é obrigatório." }); return; }
    setBusy(true); setFeedback(null);
    try {
      const salvo = editing ? await updateEmployee(form) : await createEmployee({ ...form, code: 0 });
      setFeedback({ type: "success", message: editing ? `Funcionário ${salvo.code} atualizado.` : `Funcionário ${salvo.code} incluído. As demais abas já estão liberadas.` });
      setForm({ ...EMPTY, ...salvo }); setEditing(true);
      await reload(); reloadApoio();
    } catch (e) { setFeedback({ type: "error", message: errMessage(e) }); } finally { setBusy(false); }
  }
  async function chaoDeFabrica(acao: "cracha" | "pin" | "apagarPin") {
    setBusy(true); setFeedback(null);
    try {
      if (acao === "cracha") await setEmployeeBadge(form.code, cracha.trim());
      else await setEmployeePin(form.code, acao === "pin" ? pin : "");
      setPin("");
      const lista = await listEmployees(); setList(lista);
      const atual = lista.find((x) => x.code === form.code);
      if (atual) setForm((f) => ({ ...f, badge_code: atual.badge_code, has_pin: atual.has_pin }));
      setFeedback({ type: "success", message: acao === "cracha" ? "Crachá gravado." : acao === "pin" ? "PIN gravado." : "PIN apagado." });
    } catch (e) { setFeedback({ type: "error", message: errMessage(e) }); } finally { setBusy(false); }
  }

  async function desativar(e: EmployeeDTO) {
    const ok = await confirmar({
      titulo: "Desativar funcionário", assunto: `${e.code} — ${e.name}`, rotulo: "Desativar", tom: "perigo",
      mensagem: "Ele sai das buscas e o login ligado a ele deixa de entrar nesta empresa. O que está com ele (pedidos, OS, EPI, ferramentas) não muda de dono: para passar as pendências antes, use a aba Desligamento da ficha.",
    });
    if (!ok) return;
    const code = e.code;
    setBusy(true); setFeedback(null);
    try { await deactivateEmployee(code); setFeedback({ type: "success", message: `Funcionário ${code} desativado.` }); await reload(); }
    catch (e) { setFeedback({ type: "error", message: errMessage(e) }); } finally { setBusy(false); }
  }

  const campo = (label: string, el: JSX.Element, c = "erp-c3", req = false) => (
    <div className={`erp-field ${c}`}><label className={`erp-label${req ? " erp-req" : ""}`}>{label}</label>{el}</div>
  );
  const texto = (k: keyof EmployeeDTO, extra: Record<string, unknown> = {}) => (
    <input className="erp-input" value={(form[k] as string) ?? ""} onChange={(e) => setF(k, e.target.value as never)} {...extra} />
  );
  const data = (k: keyof EmployeeDTO) => (
    <input className="erp-input" type="date" value={(form[k] as string) ?? ""} onChange={(e) => setF(k, (e.target.value || undefined) as never)} />
  );
  const usuarioLivre = (u: CompanyUser) => !u.employee_code || u.employee_code === form.code;
  // Abas que gravam com o botão Salvar da barra; as demais têm botão próprio.
  const salvaPelaBarra = visao === "ficha" && (aba === "geral" || aba === "acesso");
  const cargoAtual = cargos.find((c) => c.id === form.job_position_id)?.name ?? form.role;
  const setorAtual = setores.find((s) => s.code === form.department_code)?.name ?? form.department_name;
  const desligado = !!form.termination_date && form.situation !== "ACTIVE";

  return (
    <div className="erp-screen">
      <header className="erp-titlebar">
        <div className="erp-brand"><div className="erp-brand-logo">V</div></div>
        <nav className="erp-crumbs"><span className="erp-crumb-mut">Cadastros & Plataforma</span><span className="erp-crumb-sep">›</span><span className="erp-crumb-cur">Cadastro de Funcionário</span><span className="erp-crumb-code">VFUN0100</span></nav>
        <div className="erp-titlebar-spacer" />
      </header>

      <div className="erp-toolbar">
        <div className="erp-tgroup"><span className="erp-tgroup-label">Funcionário</span>
          <button className="erp-btn erp-btn-new" onClick={novo} disabled={busy}>+ Novo</button>
          {salvaPelaBarra && <button className="erp-btn erp-btn-primary" onClick={() => void salvar()} disabled={busy}>{busy ? "..." : editing ? "Salvar alterações" : "Incluir funcionário"}</button>}
          {visao === "ficha" && <button className="erp-btn" onClick={() => irPara("lista")}>← Lista</button>}
        </div>
        {visao === "lista" && (
          <div className="erp-tgroup"><span className="erp-tgroup-label">Pesquisa</span>
            <input className="erp-tinput" placeholder="Código, nome, cargo, setor" value={filtro} onChange={(e) => setFiltro(e.target.value)} aria-label="Pesquisar funcionário" />
            <label className="erp-tgroup-label"><input type="checkbox" checked={soAtivos} onChange={(e) => setSoAtivos(e.target.checked)} /> Só ativos</label>
          </div>
        )}
        <div className="erp-tgroup"><span className="erp-tgroup-label">Empresa</span>
          <button className={`erp-btn${visao === "apoio" ? " erp-btn-primary" : ""}`} onClick={() => irPara(visao === "apoio" ? "lista" : "apoio")}
            title="Cargos, habilitações, EPIs, cursos e matriz de competências: o que se escolhe na ficha de cada funcionário">
            {visao === "apoio" ? "← Funcionários" : "Cadastros de apoio"}</button>
          <button className="erp-btn" onClick={() => void openErpScreenWindow("VFUN0200")} title="Lançar a folha do mês no contas a pagar">Folha do mês</button>
          <button className="erp-btn" onClick={() => void openErpScreenWindow("VFUN0300")} title="Ponto do relógio e banco de horas">Ponto</button>
        </div>
        {visao === "lista" && <div className="erp-tgroup"><span className="erp-tgroup-label">Relatório</span>
          <ExportButton title="VFUN0100 — Funcionários" filename="vfun0100" /></div>}
      </div>

      <div className="erp-content">
        <section className="erp-detail-panel">
          {visao === "ficha" && (
            <div className="erp-tabs">
              {ABAS.map(([k, l]) => (
                <button key={k} className={`erp-tab ${aba === k ? "active" : ""}`} onClick={() => { setAba(k); setFeedback(null); }}
                  disabled={!editing && k !== "geral" && k !== "acesso"} title={!editing && k !== "geral" && k !== "acesso" ? "Inclua o funcionário primeiro" : undefined}>{l}</button>
              ))}
            </div>
          )}
          {visao === "apoio" && (
            <div className="erp-tabs">
              {APOIO.map(([k, l]) => <button key={k} className={`erp-tab ${apoio === k ? "active" : ""}`} onClick={() => setApoio(k)}>{l}</button>)}
            </div>
          )}
          <div className="erp-detail-body" ref={corpo}>
            {feedback && <div className={`erp-feedback ${feedback.type}`}>{feedback.message}</div>}

            {/* ── Quem saiu e ainda tem coisas com ele ── */}
            {visao === "lista" && saidos.length > 0 && (
              <div className="erp-fieldset func-saidos"><div className="erp-fieldset-head">Pendências de quem saiu ou vai sair ({saidos.length})</div><div className="erp-fieldset-body"><div className="erp-field erp-c12">
                <span className="erp-hint">O desligamento não espera as pendências (sair é direito da pessoa), mas o que está em aberto com ela precisa de um novo responsável. Abra e passe na aba Desligamento.</span>
                <table className="erp-grid">
                  <thead><tr><th>Funcionário</th><th>Saída</th><th>O que falta passar ou devolver</th><th style={{ width: 90 }} /></tr></thead>
                  <tbody>{saidos.map((s) => (
                    <tr key={s.code}>
                      <td><b>{s.code}</b> · {s.name}</td>
                      <td>{new Date(`${s.termination_date}T12:00:00`).toLocaleDateString("pt-BR")} {s.scheduled ? <span className="erp-badge erp-badge-amber">agendada</span> : <span className="erp-badge erp-badge-gray">saiu</span>}</td>
                      <td><small>{s.pendencies.map((p) => `${p.label.split(" (")[0]}: ${p.count}`).join(" · ")}</small></td>
                      <td><button className="erp-btn erp-btn-sm" onClick={() => { const e = list.find((x) => x.code === s.code); if (e) abrir(e, "desligamento"); }}>Resolver</button></td>
                    </tr>
                  ))}</tbody>
                </table>
              </div></div></div>
            )}

            {/* ── Lista ── */}
            {visao === "lista" && (
              <div className="erp-fieldset"><div className="erp-fieldset-head">Funcionários</div><div className="erp-fieldset-body"><div className="erp-field erp-c12">
                <span className="erp-hint">Clique no funcionário para abrir a ficha.</span>
                <table className="erp-grid func-lista">
                  <thead><tr><th>Código</th><th>Nome</th><th>Cargo</th><th>Setor</th><th>Papéis nas telas</th><th>Gestor</th><th>Situação</th><th style={{ width: 190 }}>Ações</th></tr></thead>
                  <tbody>
                    {visiveis.length === 0 && <tr><td colSpan={8} className="erp-grid-empty">Nenhum funcionário.</td></tr>}
                    {visiveis.map((e) => (
                      <tr key={e.code} onClick={() => abrir(e)}>
                        <td style={{ fontWeight: 600 }}>{e.code}</td><td>{e.social_name || e.name}</td><td>{e.role || "—"}</td>
                        <td>{e.department_name || "—"}</td>
                        <td>{(e.roles ?? []).filter((r) => r.active).map((r) => rotuloPapel(r.role)).join(", ") || "—"}</td>
                        <td>{e.manager_name || "—"}</td>
                        <td>{e.situation === "ACTIVE" ? <span className="erp-badge ok">Ativo</span> : <span className="erp-badge erp-badge-gray">Inativo</span>}</td>
                        <td style={{ whiteSpace: "nowrap" }} onClick={(ev) => ev.stopPropagation()}>
                          <button className="erp-btn erp-btn-sm" onClick={() => abrir(e)}>Abrir</button>
                          {e.situation === "ACTIVE" && <button className="erp-btn erp-btn-sm erp-btn-danger" onClick={() => void desativar(e)}>Desativar</button>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div></div></div>
            )}

            {/* ── Cadastros de apoio ── */}
            {visao === "apoio" && (<>
              {apoio === "setores" && (<>
                <div className="erp-feedback info">O setor do funcionário (Dados gerais) leva o login dele para o setor: os avisos mandados ao setor chegam a quem trabalha nele, e quem muda de setor ou sai deixa de recebê-los. Quem não é funcionário pode ser posto no setor à mão.</div>
                <SetoresSecao />
              </>)}
              {apoio === "cargos" && <CargosPanel onChange={() => listJobPositions().then(setCargos).catch(() => undefined)} />}
              {apoio === "habilitacoes" && <HabilitacoesPanel />}
              {apoio === "epis" && <SegurancaPanel secao="epis" />}
              {apoio === "cursos" && <SegurancaPanel secao="cursos" />}
              {apoio === "matriz" && <SegurancaPanel secao="matriz" />}
            </>)}

            {/* ── Ficha ── */}
            {visao === "ficha" && (<>
              <div className="func-ficha-head">
                {editing && form.code ? <FotoFuncionario key={form.code} code={form.code} nome={form.name} onErro={(m) => setFeedback({ type: "error", message: m })} /> : null}
                <div className="func-ficha-info">
                  <div className="func-ficha-nome">{editing ? `${form.code} · ${form.social_name || form.name}` : "Novo funcionário"}</div>
                  {editing && <div className="func-ficha-sub">{[cargoAtual, setorAtual, rotuloVinculo(form.contract_type), form.manager_name ? `gestor: ${form.manager_name}` : ""].filter(Boolean).join(" · ") || "Sem cargo nem setor"}</div>}
                  {editing && <div className="func-ficha-chips">
                    {desligado ? <span className="erp-badge erp-badge-gray">Desligado</span> : form.termination_date ? <span className="erp-badge erp-badge-amber">Desligamento agendado</span>
                      : form.situation === "ACTIVE" ? <span className="erp-badge ok">Ativo</span> : <span className="erp-badge erp-badge-gray">Inativo</span>}
                    {(form.roles ?? []).filter((r) => r.active !== false).map((r) => <span key={r.role} className="erp-badge">{rotuloPapel(r.role)}</span>)}
                    {form.user_id ? <span className="erp-badge">Com login</span> : null}
                  </div>}
                  {!editing && <div className="func-ficha-sub">Preencha os dados gerais e clique em "Incluir funcionário". Depois, as outras abas são liberadas.</div>}
                </div>
              </div>

              {aba === "geral" && (<>
                <div className="erp-fieldset"><div className="erp-fieldset-head">Identificação</div><div className="erp-fieldset-body">
                  {campo("Código", <input className="erp-input num" value={editing ? form.code : ""} placeholder="Automático" disabled readOnly />, "erp-c2")}
                  {campo("Nome", texto("name", { maxLength: 200 }), "erp-c5", true)}
                  {campo("Nome social", texto("social_name", { maxLength: 200 }), "erp-c3")}
                  {campo("Situação", <select className="erp-input" value={form.situation} onChange={(e) => setF("situation", e.target.value as EmployeeDTO["situation"])} disabled={!editing || !!form.termination_date}
                    title={!editing ? "A admissão entra como ativo; para inativar, altere depois de incluir" : form.termination_date ? "Com desligamento registrado, a situação é definida pela aba Desligamento" : undefined}>
                    <option value="ACTIVE">Ativo</option><option value="INACTIVE">Inativo</option></select>, "erp-c2")}
                  {campo("E-mail de trabalho", texto("work_email", { type: "email", maxLength: 254 }), "erp-c4")}
                  {campo("Telefone de trabalho", texto("work_phone", { maxLength: 30 }), "erp-c3")}
                </div></div>

                <div className="erp-fieldset"><div className="erp-fieldset-head">Contrato e lotação</div><div className="erp-fieldset-body">
                  {campo("Vínculo", <select className="erp-input" value={form.contract_type ?? "CLT"} onChange={(e) => setF("contract_type", e.target.value)}>
                    {VINCULOS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>, "erp-c2")}
                  {campo("Admissão", data("admission_date"), "erp-c2")}
                  {campo("Cargo", <select className="erp-input" value={form.job_position_id ?? ""} onChange={(e) => setF("job_position_id", Number(e.target.value) || undefined)}>
                    <option value="">—</option>
                    {cargos.filter((c) => c.active || c.id === form.job_position_id).map((c) => <option key={c.id} value={c.id}>{c.name}{c.cbo ? ` (CBO ${c.cbo})` : ""}</option>)}
                  </select>, "erp-c4")}
                  {campo("Setor", <select className="erp-input" value={form.department_code ?? ""} onChange={(e) => setF("department_code", e.target.value || undefined)}>
                    <option value="">—</option>
                    {setores.filter((s) => s.active || s.code === form.department_code).map((s) => <option key={s.code} value={s.code}>{s.name}</option>)}
                  </select>, "erp-c4")}
                  <span className="erp-hint erp-c12">Cargo é o nome do posto na empresa (ex.: "Encarregado de solda"), livre: cadastre quantos quiser em Cadastros de apoio › Cargos. O que a pessoa faz no sistema fica em Acesso e funções.</span>
                  {campo("Centro de custo", <LookupField value={form.cost_center_id} loader={loadCostCentersById} entityLabel="centro de custo" clearable onChange={(c) => setF("cost_center_id", c ? Number(c) : undefined)} />, "erp-c4")}
                  {campo("Gestor imediato", <select className="erp-input" value={form.manager_code ?? ""} onChange={(e) => setF("manager_code", Number(e.target.value) || undefined)}>
                    <option value="">—</option>
                    {gestores.map((g) => <option key={g.code} value={g.code}>{g.code} — {g.name}</option>)}
                    {form.manager_code && !gestores.some((g) => g.code === form.manager_code) && <option value={form.manager_code}>{form.manager_code} — {form.manager_name} (inativo)</option>}
                  </select>, "erp-c4")}
                  {campo("Turno", <select className="erp-input" value={form.work_shift ?? ""} onChange={(e) => setF("work_shift", e.target.value || undefined)}>
                    <option value="">—</option>{TURNOS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>, "erp-c2")}
                  {campo("Jornada semanal (h)", texto("weekly_hours", { className: "erp-input num", inputMode: "decimal", title: "Também calcula o custo-hora da pessoa (com o salário, nos dados do RH)" }), "erp-c2")}
                </div></div>

                <div className="erp-fieldset"><div className="erp-fieldset-head">Observações</div><div className="erp-fieldset-body">
                  <div className="erp-field erp-c12"><textarea className="erp-input" rows={2} value={form.notes ?? ""} onChange={(e) => setF("notes", e.target.value)} aria-label="Observações" /></div>
                </div></div>

                {editing && form.id ? <PerfilFuncionarioPanel key={form.id} employeeId={form.id} /> : null}
              </>)}

              {aba === "acesso" && (<>
                <div className="erp-fieldset"><div className="erp-fieldset-head">Login no sistema</div><div className="erp-fieldset-body">
                  {campo("Login vinculado", <select className="erp-input" value={form.user_id ?? ""} onChange={(e) => setF("user_id", e.target.value || undefined)}>
                    <option value="">Sem login (ex.: operador do chão de fábrica)</option>
                    {usuarios.filter(usuarioLivre).map((u) => <option key={u.user_id} value={u.user_id}>{u.name} — {u.email}{u.active ? "" : " (inativo)"}</option>)}
                  </select>, "erp-c6")}
                  <span className="erp-hint erp-c6">Com o login ligado, o sistema sabe qual pessoa fez cada lançamento e preenche "quem pediu", "quem apontou" e "quem inspecionou" sozinho. Cada login é de um funcionário só.</span>
                </div></div>
                <div className="erp-fieldset"><div className="erp-fieldset-head">Papéis nas telas (quem aparece para escolher)</div><div className="erp-fieldset-body">
                  <span className="erp-hint erp-c9">Cada papel faz o nome da pessoa aparecer na lista do campo indicado (ex.: só motoristas no campo Motorista do romaneio), tenha ela login ou não. <strong>Não é permissão</strong>: o que um login pode abrir e fazer fica em Acesso de Usuários. Também não é o cargo (livre, em Dados gerais). Os papéis contam no desligamento e nas ausências, para passar o que está em nome da pessoa.</span>
                  <div className="erp-field erp-c3" style={{ alignSelf: "center" }}><button type="button" className="erp-btn erp-btn-sm" onClick={() => void openErpScreenWindow("VADM0200")} title="O que cada login pode abrir e fazer">Abrir Acesso de Usuários</button></div>
                  <div className="erp-field erp-c12">
                    <table className="erp-grid">
                      <thead><tr><th style={{ width: 40 }} /><th style={{ width: 230 }}>Função</th><th>Onde aparece</th><th style={{ width: 150 }}>Desde</th><th style={{ width: 150 }}>Até</th></tr></thead>
                      <tbody>
                        {PAPEIS.map((p) => {
                          const r = (form.roles ?? []).find((x) => x.role === p.value);
                          return (
                            <tr key={p.value}>
                              <td style={{ textAlign: "center" }}><input type="checkbox" aria-label={p.label} checked={temPapel(p.value)} onChange={(e) => alternaPapel(p.value, e.target.checked)} /></td>
                              <td>{p.label}{r && r.active === false ? <span className="erp-badge erp-badge-gray" style={{ marginLeft: 8 }}>fora da vigência</span> : null}</td>
                              <td className="erp-hint">{p.onde}</td>
                              <td><input className="erp-input" type="date" aria-label={`${p.label}: desde`} disabled={!r} value={r?.valid_from ?? ""} onChange={(e) => mudaPapel(p.value, { valid_from: e.target.value || undefined })} /></td>
                              <td><input className="erp-input" type="date" aria-label={`${p.label}: até`} disabled={!r} value={r?.valid_until ?? ""} onChange={(e) => mudaPapel(p.value, { valid_until: e.target.value || undefined })} /></td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div></div>
                {editing && (
                  <div className="erp-fieldset"><div className="erp-fieldset-head">Crachá e PIN (chão de fábrica)</div><div className="erp-fieldset-body">
                    {campo("Crachá", <input className="erp-input" aria-label="Crachá" maxLength={30} value={cracha} onChange={(e) => setCracha(e.target.value)} placeholder="Número lido no posto" />, "erp-c3")}
                    <div className="erp-field erp-c2" style={{ alignSelf: "end" }}><button className="erp-btn" disabled={busy || cracha.trim() === (form.badge_code ?? "")} onClick={() => void chaoDeFabrica("cracha")}>Gravar crachá</button></div>
                    {campo(form.has_pin ? "Novo PIN (há PIN cadastrado)" : "PIN (sem PIN)", <input className="erp-input" aria-label="PIN" type="password" inputMode="numeric" autoComplete="new-password" maxLength={8} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} />, "erp-c3")}
                    <div className="erp-field erp-c4" style={{ alignSelf: "end", flexDirection: "row", gap: 8 }}>
                      <button className="erp-btn" disabled={busy || pin.length < 4} onClick={() => void chaoDeFabrica("pin")}>Gravar PIN</button>
                      {form.has_pin && <button className="erp-btn erp-btn-danger" disabled={busy} onClick={() => void chaoDeFabrica("apagarPin")}>Apagar PIN</button>}
                    </div>
                    <span className="erp-hint erp-c12">Crachá e PIN gravam na hora, sem o botão Salvar. O crachá identifica a pessoa no posto e no apontamento. O PIN tem de 4 a 8 dígitos, sem sequência nem número repetido; cinco erros seguidos travam o crachá por 15 minutos.</span>
                  </div></div>
                )}
              </>)}

              {editing && aba === "habilitacoes" && (<>
                <HabilitacoesFuncionarioPanel key={`h${form.code}-${habVersao}`} code={form.code} />
                <TreinamentosPanel key={`t${form.code}`} code={form.code} onConcedeu={() => setHabVersao((v) => v + 1)} />
                <span className="erp-hint">Os cursos e as habilitações são cadastrados em Cadastros de apoio. Registrar um curso que concede habilitação já atualiza a lista acima.</span>
              </>)}
              {editing && aba === "epi" && (<>
                <EpiFerramentasPanel key={form.code} funcionario={form} />
                <span className="erp-hint">O EPI precisa estar em Cadastros de apoio › EPIs (com o nº do CA) e ter saldo no almoxarifado. A ferramenta vem do cadastro de ferramentas, com nº de série.</span>
              </>)}
              {editing && aba === "rh" && <FuncionarioRhPanel key={form.code} code={form.code} />}
              {editing && aba === "saude" && <AusenciasAsoPanel key={form.code} code={form.code} />}
              {editing && aba === "historico" && (
                <div className="erp-fieldset"><div className="erp-fieldset-head">Histórico de lotação</div><div className="erp-fieldset-body"><div className="erp-field erp-c12">
                  <table className="erp-grid">
                    <thead><tr><th>Quando</th><th>Por</th><th>Vínculo</th><th>Cargo</th><th>Setor</th><th>Centro de custo</th><th>Gestor</th><th>Situação</th></tr></thead>
                    <tbody>
                      {historico.length === 0 && <tr><td colSpan={8} className="erp-grid-empty">Sem alterações.</td></tr>}
                      {historico.map((h, i) => (
                        <tr key={i}>
                          <td>{new Date(h.changed_at).toLocaleString("pt-BR")}</td><td>{h.changed_by_email || "—"}</td><td>{rotuloVinculo(h.contract_type) || "—"}</td>
                          <td>{h.job_position_name || "—"}</td><td>{h.department_name || "—"}</td><td>{h.cost_center_code || "—"}</td>
                          <td>{h.manager_name || "—"}</td><td>{h.situation === "INACTIVE" ? "Inativo" : "Ativo"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div></div></div>
              )}
              {editing && aba === "lgpd" && <LgpdPanel key={form.code} code={form.code} onAnonimizado={(msg) => { void reload(); setForm(EMPTY); setEditing(false); irPara("lista"); setFeedback({ type: "success", message: msg }); }} />}
              {editing && aba === "desligamento" && <DesligamentoPanel key={form.code} funcionario={form} onConcluido={(msg) => { void reload(); setForm(EMPTY); setEditing(false); irPara("lista"); setFeedback({ type: "success", message: msg }); }} />}
            </>)}
          </div>
        </section>
      </div>

      <footer className="erp-statusbar">
        <div style={{ display: "contents" }}><div className="erp-status-item">Funcionários: <strong>{visiveis.length}</strong> de {list.length}</div></div>
        <div className="erp-status-spacer" /><span className="erp-status-brand">GRUPO VENTURE LTDA — VentureERP</span>
      </footer>
    </div>
  );
}

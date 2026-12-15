import { useCallback, useEffect, useMemo, useState } from "react";
import {
  type Curso, type EpiEntrega, type EpiItem, type MatrizCompetencias, type Qualification, type SituacaoCompetencia,
  exigenciasDoSetor, listCursos, listEpiItems, listQualifications, listTrocasVencidas, matrizCompetencias, saveCurso, saveEpiItem,
} from "@/services/employeeService";
import { listarSetores, type Setor } from "@/services/setorService";
import { errMessage } from "@/services/fiscalShared";
import { LookupField } from "@/components/ui/LookupField";
import { loadItems } from "@/services/lookups";
import { hojeLocal } from "@/utils/dataLocal";

const data = (d?: string) => (d ? new Date(`${d.slice(0, 10)}T12:00:00`).toLocaleDateString("pt-BR") : "—");
const EPI_VAZIO: EpiItem = { item_code: "", ca_number: "", active: true };
const CURSO_VAZIO: Curso = { code: "", name: "", active: true };
const CELULA: Record<SituacaoCompetencia, [string, string]> = {
  VALIDA: ["ok", "Válida"], VENCENDO: ["erp-badge-amber", "Vence em 30 dias"], VENCIDA: ["erp-badge-red", "Vencida"], FALTA: ["erp-badge-red", "Falta"],
};

type Feedback = { type: "success" | "error"; message: string } | null;

export type SecaoSeguranca = "epis" | "cursos" | "matriz";

/** Cadastros de segurança do trabalho, uma seção por vez: EPIs (CA) e trocas vencidas, treinamentos, matriz de competências. */
export function SegurancaPanel({ secao }: { secao: SecaoSeguranca }): JSX.Element {
  const [epis, setEpis] = useState<EpiItem[]>([]);
  const [epi, setEpi] = useState<EpiItem>(EPI_VAZIO);
  const [cursos, setCursos] = useState<Curso[]>([]);
  const [curso, setCurso] = useState<Curso>(CURSO_VAZIO);
  const [habs, setHabs] = useState<Qualification[]>([]);
  const [vencidas, setVencidas] = useState<EpiEntrega[]>([]);
  const [setores, setSetores] = useState<Setor[]>([]);
  const [setor, setSetor] = useState("");
  const [matriz, setMatriz] = useState<MatrizCompetencias | null>(null);
  const [exigidas, setExigidas] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>(null);

  const reload = useCallback(async () => {
    try {
      const [e, c, v] = await Promise.all([listEpiItems(), listCursos(), listTrocasVencidas()]);
      setEpis(e); setCursos(c); setVencidas(v);
    } catch (e) { setFeedback({ type: "error", message: errMessage(e) }); }
  }, []);
  const carregarMatriz = useCallback(async () => {
    try { const m = await matrizCompetencias(setor); setMatriz(m); setExigidas(m.required); } catch (e) { setFeedback({ type: "error", message: errMessage(e) }); }
  }, [setor]);
  useEffect(() => {
    void reload();
    listQualifications().then(setHabs).catch(() => setHabs([]));
    listarSetores().then(setSetores).catch(() => setSetores([]));
  }, [reload]);
  useEffect(() => { void carregarMatriz(); }, [carregarMatriz]);

  // Resumo: só o exigido que falta, venceu ou vence em 30 dias; o mais grave primeiro.
  const irregulares = useMemo(() => {
    if (!matriz) return [];
    const nome = new Map(matriz.qualifications.map((q) => [q.id, `${q.code} · ${q.name}`]));
    const peso: Record<SituacaoCompetencia, number> = { FALTA: 0, VENCIDA: 1, VENCENDO: 2, VALIDA: 3 };
    return matriz.rows.flatMap((r) => r.cells.filter((c) => c.required && c.status !== "VALIDA")
      .map((c) => ({ pessoa: `${r.employee_code} · ${r.employee_name}`, hab: nome.get(c.qualification_id) ?? String(c.qualification_id), status: c.status, ate: c.valid_until })))
      .sort((x, y) => peso[x.status] - peso[y.status] || x.pessoa.localeCompare(y.pessoa));
  }, [matriz]);

  const run = async (fn: () => Promise<string>) => {
    setBusy(true); setFeedback(null);
    try { const msg = await fn(); await reload(); await carregarMatriz(); setFeedback({ type: "success", message: msg }); }
    catch (e) { setFeedback({ type: "error", message: errMessage(e) }); } finally { setBusy(false); }
  };

  return (<>
    {feedback && <div className={`erp-feedback ${feedback.type}`}>{feedback.message}</div>}

    {secao === "epis" && (<>
    <div className="erp-fieldset"><div className="erp-fieldset-head">EPIs (item do estoque com CA)</div><div className="erp-fieldset-body">
      <span className="erp-hint erp-c12">O EPI é um item do estoque: cadastre-o antes em Cadastro de Item e dê entrada no almoxarifado. Aqui ele ganha o nº do CA e o prazo de troca; a entrega é feita na ficha do funcionário, aba EPI e ferramentas.</span>
      <div className="erp-field erp-c4"><label className="erp-label erp-req">Item</label>
        <LookupField value={epi.item_code || undefined} loader={loadItems} entityLabel="item" onChange={(c) => setEpi({ ...epi, item_code: c ? String(c) : "" })} /></div>
      <div className="erp-field erp-c2"><label className="erp-label erp-req" htmlFor="epi-ca">Nº do CA</label>
        <input id="epi-ca" className="erp-input" inputMode="numeric" value={epi.ca_number} onChange={(e) => setEpi({ ...epi, ca_number: e.target.value.replace(/\D/g, "") })} /></div>
      <div className="erp-field erp-c2"><label className="erp-label" htmlFor="epi-validade">CA válido até</label>
        <input id="epi-validade" className="erp-input" type="date" value={epi.ca_valid_until ?? ""} onChange={(e) => setEpi({ ...epi, ca_valid_until: e.target.value || undefined })} /></div>
      <div className="erp-field erp-c2"><label className="erp-label" htmlFor="epi-troca">Troca a cada (dias)</label>
        <input id="epi-troca" className="erp-input" type="number" min={1} value={epi.replace_days ?? ""} onChange={(e) => setEpi({ ...epi, replace_days: e.target.value ? Number(e.target.value) : undefined })} /></div>
      <label className="erp-check erp-c1" style={{ alignSelf: "end" }}><input type="checkbox" checked={epi.active} onChange={(e) => setEpi({ ...epi, active: e.target.checked })} /> Ativo</label>
      <div className="erp-field erp-c1" style={{ alignSelf: "end" }}><button className="erp-btn erp-btn-primary" disabled={busy}
        onClick={() => void run(async () => { await saveEpiItem(epi); setEpi(EPI_VAZIO); return "EPI gravado."; })}>{epi.id ? "Atualizar" : "Incluir"}</button></div>
      {epi.id ? <div className="erp-field erp-c12"><button className="erp-btn erp-btn-sm" onClick={() => setEpi(EPI_VAZIO)}>Cancelar edição</button></div> : null}
      <div className="erp-field erp-c12">
        <table className="erp-grid">
          <thead><tr><th>Item</th><th>CA</th><th>CA válido até</th><th>Troca</th><th>Situação</th><th style={{ width: 80 }} /></tr></thead>
          <tbody>
            {epis.length === 0 && <tr><td colSpan={6} className="erp-grid-empty">Nenhum EPI cadastrado.</td></tr>}
            {epis.map((x) => (
              <tr key={x.id}>
                <td>{x.item_code} · {x.item_name}</td><td>{x.ca_number}</td><td>{data(x.ca_valid_until)}</td>
                <td>{x.replace_days ? `${x.replace_days} dias` : "—"}</td>
                <td>{!x.active ? <span className="erp-badge">Inativo</span> : x.ca_valid_until && x.ca_valid_until < hojeLocal() ? <span className="erp-badge erp-badge-red">CA vencido</span> : <span className="erp-badge ok">Ativo</span>}</td>
                <td><button className="erp-btn erp-btn-sm" onClick={() => setEpi(x)}>Editar</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div></div>

    <div className="erp-fieldset"><div className="erp-fieldset-head">Trocas de EPI vencidas ({vencidas.length})</div><div className="erp-fieldset-body">
      <div className="erp-field erp-c12">
        <table className="erp-grid">
          <thead><tr><th>Funcionário</th><th>EPI</th><th>CA</th><th>Entregue em</th><th>Trocar até</th></tr></thead>
          <tbody>
            {vencidas.length === 0 && <tr><td colSpan={5} className="erp-grid-empty">Nenhuma troca vencida.</td></tr>}
            {vencidas.map((d) => <tr key={d.id}><td>{d.employee_name}</td><td>{d.item_name}</td><td>{d.ca_number}</td><td>{data(d.delivered_on)}</td><td><span className="erp-badge erp-badge-red">{data(d.replace_by)}</span></td></tr>)}
          </tbody>
        </table>
      </div>
    </div></div>
    </>)}

    {secao === "cursos" && (
    <div className="erp-fieldset"><div className="erp-fieldset-head">Treinamentos (cursos)</div><div className="erp-fieldset-body">
      <span className="erp-hint erp-c12">O curso cadastrado aqui é registrado para cada pessoa na ficha do funcionário, aba Habilitações e treinamentos. Se ele concede uma habilitação, a habilitação vale pela validade do curso.</span>
      <div className="erp-field erp-c2"><label className="erp-label erp-req" htmlFor="cur-codigo">Código</label>
        <input id="cur-codigo" className="erp-input" value={curso.code} onChange={(e) => setCurso({ ...curso, code: e.target.value.toUpperCase() })} /></div>
      <div className="erp-field erp-c4"><label className="erp-label erp-req" htmlFor="cur-nome">Nome</label>
        <input id="cur-nome" className="erp-input" value={curso.name} onChange={(e) => setCurso({ ...curso, name: e.target.value })} /></div>
      <div className="erp-field erp-c1"><label className="erp-label" htmlFor="cur-horas">Horas</label>
        <input id="cur-horas" className="erp-input" inputMode="decimal" value={curso.workload_hours ?? ""} onChange={(e) => setCurso({ ...curso, workload_hours: e.target.value.replace(",", ".") || undefined })} /></div>
      <div className="erp-field erp-c1"><label className="erp-label" htmlFor="cur-validade">Meses</label>
        <input id="cur-validade" className="erp-input" type="number" min={1} value={curso.validity_months ?? ""} onChange={(e) => setCurso({ ...curso, validity_months: e.target.value ? Number(e.target.value) : undefined })} /></div>
      <div className="erp-field erp-c3"><label className="erp-label" htmlFor="cur-hab">Concede a habilitação</label>
        <select id="cur-hab" className="erp-input" value={curso.qualification_id ?? ""} onChange={(e) => setCurso({ ...curso, qualification_id: e.target.value ? Number(e.target.value) : undefined })}>
          <option value="">—</option>{habs.filter((h) => h.active).map((h) => <option key={h.id} value={h.id}>{h.code} · {h.name}</option>)}</select></div>
      <div className="erp-field erp-c1" style={{ alignSelf: "end" }}><button className="erp-btn erp-btn-primary" disabled={busy}
        onClick={() => void run(async () => { await saveCurso(curso); setCurso(CURSO_VAZIO); return "Treinamento gravado."; })}>{curso.id ? "Atualizar" : "Incluir"}</button></div>
      {curso.id ? <div className="erp-field erp-c12"><button className="erp-btn erp-btn-sm" onClick={() => setCurso(CURSO_VAZIO)}>Cancelar edição</button></div> : null}
      <div className="erp-field erp-c12">
        <table className="erp-grid">
          <thead><tr><th>Código</th><th>Nome</th><th className="num">Horas</th><th>Validade</th><th>Habilitação</th><th>Situação</th><th style={{ width: 80 }} /></tr></thead>
          <tbody>
            {cursos.length === 0 && <tr><td colSpan={7} className="erp-grid-empty">Nenhum treinamento cadastrado.</td></tr>}
            {cursos.map((c) => (
              <tr key={c.id}>
                <td>{c.code}</td><td>{c.name}</td><td className="num">{c.workload_hours ?? "—"}</td><td>{c.validity_months ? `${c.validity_months} meses` : "—"}</td>
                <td>{c.qualification_name || "—"}</td><td>{c.active ? <span className="erp-badge ok">Ativo</span> : <span className="erp-badge">Inativo</span>}</td>
                <td><button className="erp-btn erp-btn-sm" onClick={() => setCurso(c)}>Editar</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div></div>
    )}

    {secao === "matriz" && (<>
    <div className="erp-feedback info">
      <b>Para que serve:</b> diga quais habilitações (NRs, cursos obrigatórios) cada setor exige. O sistema confere todo dia quem trabalha
      no setor: quem não tem a habilitação, ou está com ela vencida ou vencendo em 30 dias, aparece em "O que está irregular" e vira alerta
      para o RH (assine "Habilitação exigida pelo setor em falta" na Central de Alertas). Use antes de uma fiscalização ou auditoria.
    </div>
    <div className="erp-fieldset"><div className="erp-fieldset-head">1. O que cada setor exige</div><div className="erp-fieldset-body">
      <div className="erp-field erp-c4"><label className="erp-label" htmlFor="mat-setor">Setor</label>
        <select id="mat-setor" className="erp-input" value={setor} onChange={(e) => setSetor(e.target.value)}>
          <option value="">Todos os setores</option>{setores.filter((s) => s.active).map((s) => <option key={s.code} value={s.code}>{s.name}</option>)}</select></div>
      {setor ? (
        <div className="erp-field erp-c8"><label className="erp-label">O setor exige</label>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "center" }}>
            {habs.filter((h) => h.active).length === 0 && <span className="erp-hint">Cadastre as habilitações em Cadastros de apoio › Habilitações.</span>}
            {habs.filter((h) => h.active).map((h) => (
              <label key={h.id} className="erp-check" title={h.name}><input type="checkbox" checked={exigidas.includes(h.id!)}
                onChange={(e) => setExigidas((x) => (e.target.checked ? [...x, h.id!] : x.filter((i) => i !== h.id)))} /> {h.code}</label>
            ))}
            <button className="erp-btn erp-btn-sm erp-btn-primary" disabled={busy} onClick={() => void run(async () => { await exigenciasDoSetor(setor, exigidas); return "Exigências do setor gravadas."; })}>Gravar exigências</button>
          </div></div>
      ) : <span className="erp-hint erp-c8" style={{ alignSelf: "end" }}>Escolha um setor para marcar o que ele exige. Em "Todos", cada pessoa é conferida pelo setor dela.</span>}
    </div></div>

    <div className="erp-fieldset"><div className="erp-fieldset-head">2. O que está irregular{irregulares.length ? ` (${irregulares.length})` : ""}</div><div className="erp-fieldset-body"><div className="erp-field erp-c12">
      {!matriz ? <span className="erp-hint">Carregando…</span> : irregulares.length === 0 ? (
        <span className="erp-badge ok">Todos em dia com o que o setor exige.</span>
      ) : (
        <table className="erp-grid" aria-label="Habilitações irregulares">
          <thead><tr><th>Funcionário</th><th>Habilitação exigida</th><th>Situação</th></tr></thead>
          <tbody>{irregulares.map((x) => (
            <tr key={`${x.pessoa}-${x.hab}`}>
              <td>{x.pessoa}</td><td>{x.hab}</td>
              <td><span className={`erp-badge ${CELULA[x.status][0]}`}>{x.status === "FALTA" ? "Não tem" : x.status === "VENCIDA" ? `Vencida em ${data(x.ate)}` : `Vence em ${data(x.ate)}`}</span></td>
            </tr>
          ))}</tbody>
        </table>
      )}
      <span className="erp-hint">Para regularizar: registre o treinamento (que concede a habilitação) ou conceda a habilitação na ficha do funcionário, aba Habilitações e treinamentos.</span>
    </div></div></div>

    <details className="erp-fieldset"><summary className="erp-fieldset-head" style={{ cursor: "pointer" }}>3. Grade completa (pessoa × habilitação)</summary><div className="erp-fieldset-body"><div className="erp-field erp-c12">
      {!matriz ? <span className="erp-hint">Carregando…</span> : matriz.rows.length === 0 ? <span className="erp-hint">Ninguém ativo neste setor.</span> : matriz.qualifications.length === 0 ? <span className="erp-hint">Nenhuma habilitação exigida ou concedida neste setor.</span> : (
        <table className="erp-grid" aria-label="Matriz de competências">
          <thead><tr><th>Funcionário</th>{matriz.qualifications.map((q) => <th key={q.id} title={q.name}>{q.code}{matriz.required.includes(q.id) ? " *" : ""}</th>)}</tr></thead>
          <tbody>{matriz.rows.map((r) => (
            <tr key={r.employee_id}><td>{r.employee_code} · {r.employee_name}</td>
              {r.cells.map((c) => {
                // Falta só é problema quando o setor exige.
                if (c.status === "FALTA" && !c.required) return <td key={c.qualification_id}>—</td>;
                const [cls, txt] = CELULA[c.status];
                return <td key={c.qualification_id}><span className={`erp-badge ${cls}`} title={c.valid_until ? `até ${data(c.valid_until)}` : undefined}>{txt}</span></td>;
              })}
            </tr>
          ))}</tbody>
        </table>
      )}
      <span className="erp-hint">* exigida pelo setor da pessoa.</span>
    </div></div></details>
    </>)}
  </>);
}

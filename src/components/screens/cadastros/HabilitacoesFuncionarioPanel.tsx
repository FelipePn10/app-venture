import { useCallback, useEffect, useState } from "react";
import {
  type EmployeeQualification, type Qualification,
  listEmployeeQualifications, grantQualification, revokeQualification, listQualifications,
} from "@/services/employeeService";
import { errMessage } from "@/services/fiscalShared";
import { confirmar } from "@/components/ui/dialogos";

const data = (d?: string) => (d ? new Date(`${d.slice(0, 10)}T12:00:00`).toLocaleDateString("pt-BR") : "—");

/** Habilitações do funcionário, com validade. Conceder de novo renova. */
export function HabilitacoesFuncionarioPanel({ code }: { code: number }): JSX.Element {
  const [list, setList] = useState<EmployeeQualification[]>([]);
  const [catalogo, setCatalogo] = useState<Qualification[]>([]);
  const [g, setG] = useState<EmployeeQualification>({ qualification_id: 0, obtained_on: "" });
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; message: string } | null>(null);

  const reload = useCallback(async () => {
    try { setList(await listEmployeeQualifications(code)); } catch (e) { setFeedback({ type: "error", message: errMessage(e) }); }
  }, [code]);
  useEffect(() => { void reload(); listQualifications().then(setCatalogo).catch(() => setCatalogo([])); }, [reload]);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setFeedback(null);
    try { await fn(); await reload(); } catch (e) { setFeedback({ type: "error", message: errMessage(e) }); } finally { setBusy(false); }
  };
  const conceder = () => {
    if (!g.qualification_id || !g.obtained_on) { setFeedback({ type: "error", message: "Escolha a habilitação e a data em que foi obtida." }); return; }
    void run(async () => { await grantQualification(code, g); setG({ qualification_id: 0, obtained_on: "" }); setFeedback({ type: "success", message: "Habilitação concedida." }); });
  };

  return (
    <div className="erp-fieldset"><div className="erp-fieldset-head">Habilitações do funcionário</div><div className="erp-fieldset-body">
      {feedback && <div className={`erp-field erp-c12 erp-feedback ${feedback.type}`}>{feedback.message}</div>}
      <div className="erp-field erp-c4"><label className="erp-label erp-req">Habilitação</label>
        <select className="erp-input" aria-label="Habilitação" value={g.qualification_id || ""} onChange={(e) => setG({ ...g, qualification_id: Number(e.target.value) })}>
          <option value="">—</option>
          {catalogo.filter((q) => q.active).map((q) => <option key={q.id} value={q.id}>{q.code} · {q.name}{q.validity_months ? ` (${q.validity_months} meses)` : ""}</option>)}
        </select></div>
      <div className="erp-field erp-c2"><label className="erp-label erp-req">Obtida em</label><input className="erp-input" type="date" aria-label="Obtida em" value={g.obtained_on} onChange={(e) => setG({ ...g, obtained_on: e.target.value })} /></div>
      <div className="erp-field erp-c2"><label className="erp-label">Válida até</label><input className="erp-input" type="date" aria-label="Válida até" value={g.valid_until ?? ""} onChange={(e) => setG({ ...g, valid_until: e.target.value || undefined })} /></div>
      <div className="erp-field erp-c3"><label className="erp-label">Observação</label><input className="erp-input" value={g.notes ?? ""} onChange={(e) => setG({ ...g, notes: e.target.value })} /></div>
      <div className="erp-field erp-c1" style={{ alignSelf: "end" }}><button className="erp-btn erp-btn-primary" disabled={busy} onClick={conceder}>Conceder</button></div>
      <span className="erp-hint erp-c12">Sem "válida até", vale a validade do catálogo. Conceder de novo a mesma habilitação renova as datas.</span>
      <div className="erp-field erp-c12">
        <table className="erp-grid">
          <thead><tr><th>Habilitação</th><th>Obtida em</th><th>Válida até</th><th>Situação</th><th>Observação</th><th style={{ width: 90 }} /></tr></thead>
          <tbody>
            {list.length === 0 && <tr><td colSpan={6} className="erp-grid-empty">Nenhuma habilitação.</td></tr>}
            {list.map((x) => (
              <tr key={x.id}>
                <td>{x.qualification_code} · {x.qualification_name}</td><td>{data(x.obtained_on)}</td><td>{data(x.valid_until)}</td>
                <td>{x.valid ? <span className="erp-badge ok">Válida</span> : <span className="erp-badge erp-badge-red">Vencida</span>}</td>
                <td>{x.notes || "—"}</td>
                <td><button className="erp-btn erp-btn-sm erp-btn-danger" disabled={busy} onClick={() => void confirmar({ titulo: "Retirar habilitação", assunto: x.qualification_name ?? "", mensagem: "O funcionário deixa de ter esta habilitação; o apontamento em operações que a exigem passa a avisar ou bloquear.", rotulo: "Retirar", tom: "perigo" }).then((ok) => { if (ok) void run(() => revokeQualification(code, x.id!)); })}>Retirar</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div></div>
  );
}

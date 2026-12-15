import { useCallback, useEffect, useState } from "react";
import { type JobPosition, listJobPositions, saveJobPosition, deleteJobPosition } from "@/services/employeeService";
import { errMessage } from "@/services/fiscalShared";
import { confirmar } from "@/components/ui/dialogos";

const NOVO: JobPosition = { code: "", name: "", cbo: "", description: "", active: true };

/** Catálogo de cargos da empresa (com o CBO), usado no cadastro de funcionário. */
export function CargosPanel({ onChange }: { onChange?: () => void }): JSX.Element {
  const [list, setList] = useState<JobPosition[]>([]);
  const [f, setF] = useState<JobPosition>(NOVO);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; message: string } | null>(null);

  const reload = useCallback(async () => {
    try { setList(await listJobPositions()); } catch (e) { setFeedback({ type: "error", message: errMessage(e) }); }
  }, []);
  useEffect(() => { void reload(); }, [reload]);

  const gravar = async () => {
    if (!f.code.trim() || !f.name.trim()) { setFeedback({ type: "error", message: "Informe o código e o nome do cargo." }); return; }
    setBusy(true); setFeedback(null);
    try { await saveJobPosition(f); setF(NOVO); await reload(); onChange?.(); setFeedback({ type: "success", message: "Cargo gravado." }); }
    catch (e) { setFeedback({ type: "error", message: errMessage(e) }); } finally { setBusy(false); }
  };
  const apagar = async (id: number) => {
    setBusy(true); setFeedback(null);
    try { await deleteJobPosition(id); await reload(); onChange?.(); }
    catch (e) { setFeedback({ type: "error", message: errMessage(e) }); } finally { setBusy(false); }
  };

  return (
    <div className="erp-fieldset"><div className="erp-fieldset-head">Cargos</div><div className="erp-fieldset-body">
      {feedback && <div className={`erp-field erp-c12 erp-feedback ${feedback.type}`}>{feedback.message}</div>}
      <div className="erp-field erp-c2"><label className="erp-label erp-req">Código</label><input className="erp-input" value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} /></div>
      <div className="erp-field erp-c4"><label className="erp-label erp-req">Nome</label><input className="erp-input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></div>
      <div className="erp-field erp-c2"><label className="erp-label">CBO</label><input className="erp-input" placeholder="000000" value={f.cbo ?? ""} onChange={(e) => setF({ ...f, cbo: e.target.value })} /></div>
      <div className="erp-field erp-c3"><label className="erp-label">Descrição</label><input className="erp-input" value={f.description ?? ""} onChange={(e) => setF({ ...f, description: e.target.value })} /></div>
      <div className="erp-field erp-c1"><label className="erp-label">Ativo</label><input type="checkbox" aria-label="Cargo ativo" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} /></div>
      <div className="erp-field erp-c12" style={{ justifyContent: "flex-end" }}>
        {f.id && <button className="erp-btn" onClick={() => setF(NOVO)}>Cancelar</button>}
        <button className="erp-btn erp-btn-primary" disabled={busy} onClick={() => void gravar()}>{f.id ? "Salvar cargo" : "+ Incluir cargo"}</button>
      </div>
      <div className="erp-field erp-c12">
        <table className="erp-grid">
          <thead><tr><th>Código</th><th>Nome</th><th>CBO</th><th>Descrição</th><th>Situação</th><th style={{ width: 130 }} /></tr></thead>
          <tbody>
            {list.length === 0 && <tr><td colSpan={6} className="erp-grid-empty">Nenhum cargo.</td></tr>}
            {list.map((j) => (
              <tr key={j.id}>
                <td>{j.code}</td><td>{j.name}</td><td>{j.cbo || "—"}</td><td>{j.description || "—"}</td>
                <td>{j.active ? <span className="erp-badge ok">Ativo</span> : <span className="erp-badge erp-badge-gray">Inativo</span>}</td>
                <td><button className="erp-btn erp-btn-sm" onClick={() => setF({ ...NOVO, ...j })}>Editar</button>
                  <button className="erp-btn erp-btn-sm erp-btn-danger" onClick={() => void confirmar({ titulo: "Excluir cargo", assunto: j.name, mensagem: "O cargo sai do cadastro. Em uso por funcionários, a exclusão é recusada: desative-o.", rotulo: "Excluir", tom: "perigo" }).then((ok) => { if (ok) void apagar(j.id!); })}>Excluir</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div></div>
  );
}

import { useCallback, useEffect, useState } from "react";
import {
  type Qualification, type ShopFloorSettings, type PoliticaHabilitacao,
  listQualifications, saveQualification, deleteQualification, getShopFloorSettings, saveShopFloorSettings,
} from "@/services/employeeService";
import { errMessage } from "@/services/fiscalShared";
import { confirmar } from "@/components/ui/dialogos";
import { LookupField } from "@/components/ui/LookupField";
import { loadOperations, loadMachinesById } from "@/services/lookups";
import { useAuthStore } from "@/store/authStore";

const NOVA: Qualification = { code: "", name: "", description: "", active: true, operations: [], machines: [] };
const POLITICAS: [PoliticaHabilitacao, string][] = [
  ["NONE", "Não conferir"], ["WARN", "Avisar e registrar"], ["BLOCK", "Bloquear o apontamento"],
];

/**
 * Catálogo de habilitações (NR-12, empilhadeira, soldador qualificado…) com as
 * operações e máquinas que as exigem, e as regras do chão de fábrica.
 */
export function HabilitacoesPanel(): JSX.Element {
  const isAdmin = useAuthStore((s) => s.user?.role?.toUpperCase() === "ADMIN");
  const [list, setList] = useState<Qualification[]>([]);
  const [f, setF] = useState<Qualification>(NOVA);
  const [regras, setRegras] = useState<ShopFloorSettings | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; message: string } | null>(null);

  const reload = useCallback(async () => {
    try { setList(await listQualifications()); setRegras(await getShopFloorSettings()); }
    catch (e) { setFeedback({ type: "error", message: errMessage(e) }); }
  }, []);
  useEffect(() => { void reload(); }, [reload]);

  const run = async (fn: () => Promise<void>, ok: string) => {
    setBusy(true); setFeedback(null);
    try { await fn(); setFeedback({ type: "success", message: ok }); }
    catch (e) { setFeedback({ type: "error", message: errMessage(e) }); } finally { setBusy(false); }
  };
  const gravar = () => {
    if (!f.code.trim() || !f.name.trim()) { setFeedback({ type: "error", message: "Informe o código e o nome da habilitação." }); return; }
    void run(async () => { await saveQualification(f); setF(NOVA); await reload(); }, "Habilitação gravada.");
  };

  return (<>
    {feedback && <div className={`erp-feedback ${feedback.type}`}>{feedback.message}</div>}
    {regras && (
      <div className="erp-fieldset"><div className="erp-fieldset-head">Regras do chão de fábrica</div><div className="erp-fieldset-body">
        <div className="erp-field erp-c3"><label className="erp-label">Exigir PIN no apontamento</label>
          <select className="erp-input" aria-label="Exigir PIN no apontamento" disabled={!isAdmin} value={regras.require_pin ? "S" : "N"} onChange={(e) => setRegras({ ...regras, require_pin: e.target.value === "S" })}>
            <option value="N">Não</option><option value="S">Sim</option></select></div>
        <div className="erp-field erp-c3"><label className="erp-label">Quem não tem a habilitação</label>
          <select className="erp-input" aria-label="Política de habilitação" disabled={!isAdmin} value={regras.qualification_policy} onChange={(e) => setRegras({ ...regras, qualification_policy: e.target.value as PoliticaHabilitacao })}>
            {POLITICAS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
        <div className="erp-field erp-c3" style={{ alignSelf: "end" }}>
          {isAdmin && <button className="erp-btn erp-btn-primary" disabled={busy} onClick={() => void run(async () => setRegras(await saveShopFloorSettings(regras)), "Regras gravadas.")}>Gravar regras</button>}
        </div>
        <span className="erp-hint erp-c12">Com o PIN exigido, quem aponta por outra pessoa digita o PIN dela; quem aponta por si mesmo já está identificado pelo login. Só o administrador muda estas regras.</span>
      </div></div>
    )}

    <div className="erp-fieldset"><div className="erp-fieldset-head">Habilitações</div><div className="erp-fieldset-body">
      <div className="erp-field erp-c2"><label className="erp-label erp-req">Código</label><input className="erp-input" value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} /></div>
      <div className="erp-field erp-c4"><label className="erp-label erp-req">Nome</label><input className="erp-input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></div>
      <div className="erp-field erp-c2"><label className="erp-label">Validade (meses)</label><input className="erp-input num" inputMode="numeric" value={f.validity_months ?? ""} onChange={(e) => setF({ ...f, validity_months: Number(e.target.value) || undefined })} /></div>
      <div className="erp-field erp-c3"><label className="erp-label">Descrição</label><input className="erp-input" value={f.description ?? ""} onChange={(e) => setF({ ...f, description: e.target.value })} /></div>
      <div className="erp-field erp-c1"><label className="erp-label">Ativa</label><input type="checkbox" aria-label="Habilitação ativa" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} /></div>
      <div className="erp-field erp-c6"><label className="erp-label">Exigida nas operações</label>
        <LookupField value={undefined} loader={loadOperations} entityLabel="operação" placeholder="Incluir operação"
          onChange={(c, o) => c && !f.operations.some((x) => x.id === Number(c)) && setF({ ...f, operations: [...f.operations, { id: Number(c), code: String(c), name: o?.label ?? String(c) }] })} />
        <div>{f.operations.map((o) => <span key={o.id} className="erp-badge" style={{ marginRight: 4 }}>{o.name} <button className="erp-btn erp-btn-sm erp-btn-ghost" aria-label={`Tirar ${o.name}`} onClick={() => setF({ ...f, operations: f.operations.filter((x) => x.id !== o.id) })}>×</button></span>)}</div></div>
      <div className="erp-field erp-c6"><label className="erp-label">Exigida nas máquinas</label>
        <LookupField value={undefined} loader={loadMachinesById} entityLabel="máquina" placeholder="Incluir máquina"
          onChange={(c, o) => c && !f.machines.some((x) => x.id === Number(c)) && setF({ ...f, machines: [...f.machines, { id: Number(c), code: String(c), name: o?.label ?? String(c) }] })} />
        <div>{f.machines.map((m) => <span key={m.id} className="erp-badge" style={{ marginRight: 4 }}>{m.name} <button className="erp-btn erp-btn-sm erp-btn-ghost" aria-label={`Tirar ${m.name}`} onClick={() => setF({ ...f, machines: f.machines.filter((x) => x.id !== m.id) })}>×</button></span>)}</div></div>
      <div className="erp-field erp-c12" style={{ justifyContent: "flex-end", flexDirection: "row", gap: 8 }}>
        {f.id && <button className="erp-btn" onClick={() => setF(NOVA)}>Cancelar</button>}
        <button className="erp-btn erp-btn-primary" disabled={busy} onClick={gravar}>{f.id ? "Salvar habilitação" : "+ Incluir habilitação"}</button>
      </div>
      <div className="erp-field erp-c12">
        <table className="erp-grid">
          <thead><tr><th>Código</th><th>Nome</th><th className="num">Validade</th><th>Exigida em</th><th>Situação</th><th style={{ width: 170 }} /></tr></thead>
          <tbody>
            {list.length === 0 && <tr><td colSpan={6} className="erp-grid-empty">Nenhuma habilitação.</td></tr>}
            {list.map((q) => (
              <tr key={q.id}>
                <td>{q.code}</td><td>{q.name}</td><td className="num">{q.validity_months ? `${q.validity_months} meses` : "—"}</td>
                <td>{[...q.operations.map((o) => o.name), ...q.machines.map((m) => `máquina ${m.code}`)].join(", ") || "—"}</td>
                <td>{q.active ? <span className="erp-badge ok">Ativa</span> : <span className="erp-badge erp-badge-gray">Inativa</span>}</td>
                <td style={{ whiteSpace: "nowrap" }}><button className="erp-btn erp-btn-sm" onClick={() => setF({ ...NOVA, ...q })}>Editar</button>
                  <button className="erp-btn erp-btn-sm erp-btn-danger" onClick={() => void confirmar({ titulo: "Excluir habilitação", assunto: q.name, mensagem: "A habilitação sai do catálogo e das exigências de operação, máquina e setor. Concedida a alguém ou ligada a treinamento, a exclusão é recusada: desative-a.", rotulo: "Excluir", tom: "perigo" }).then((ok) => { if (ok) void run(async () => { await deleteQualification(q.id!); await reload(); }, "Habilitação excluída."); })}>Excluir</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div></div>
  </>);
}

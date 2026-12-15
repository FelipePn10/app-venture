import { useEffect, useState } from "react";
import { LookupField } from "@/components/ui/LookupField";
import { loadEmployees } from "@/services/lookups";
import { type EquipePosto, type EmployeeDTO, getEquipePosto, salvarEquipePosto, listEmployees, TIPOS_AUSENCIA } from "@/services/employeeService";
import { errMessage } from "@/services/fiscalShared";
import { hojeLocal } from "@/utils/dataLocal";

const motivo = (k?: string) => (k === "AUSENTE" ? "Ausente" : TIPOS_AUSENCIA.find(([v]) => v === k)?.[1] ?? k);

/**
 * Equipe do centro de trabalho: quantos operadores cada máquina precisa e quem
 * opera ali. A capacidade do dia (CRP e carga por dia) conta só as máquinas que
 * têm operador presente: férias, atestado e afastamento lançados no RH tiram
 * gente. Sem equipe, o posto fica como sempre foi (todas as máquinas contam).
 */
export function EquipePostoPanel({ typeCode }: { typeCode: number }): JSX.Element {
  const [dia, setDia] = useState(hojeLocal());
  const [eq, setEq] = useState<EquipePosto | null>(null);
  const [por, setPor] = useState("1");
  const [ids, setIds] = useState<number[]>([]);
  const [novo, setNovo] = useState<number | undefined>();
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; message: string } | null>(null);
  // A escolha é pelo código do funcionário; a equipe guarda a chave interna.
  const [pessoas, setPessoas] = useState<EmployeeDTO[]>([]);
  useEffect(() => { listEmployees().then(setPessoas).catch(() => setPessoas([])); }, []);

  useEffect(() => {
    let vivo = true;
    getEquipePosto(typeCode, dia).then((e) => { if (!vivo) return; setEq(e); setPor(e.operators_per_machine); setIds(e.operators.map((o) => o.employee_id)); })
      .catch((e) => vivo && setFeedback({ type: "error", message: errMessage(e) }));
    return () => { vivo = false; };
  }, [typeCode, dia]);

  const gravar = (apagar = false) => {
    setBusy(true); setFeedback(null);
    salvarEquipePosto(typeCode, apagar ? null : por.replace(",", "."), apagar ? [] : ids)
      .then(() => getEquipePosto(typeCode, dia))
      .then((e) => { setEq(e); setPor(e.operators_per_machine); setIds(e.operators.map((o) => o.employee_id));
        setFeedback({ type: "success", message: apagar ? "Equipe retirada: o posto volta a contar todas as máquinas." : "Equipe gravada." }); })
      .catch((e) => setFeedback({ type: "error", message: errMessage(e) })).finally(() => setBusy(false));
  };

  if (!eq) return <div className="erp-fieldset"><div className="erp-fieldset-body">{feedback ? <div className="erp-feedback error">{feedback.message}</div> : <span className="erp-spin" />}</div></div>;
  const conhecidos = new Map(eq.operators.map((o) => [o.employee_id, o]));
  const porMaq = Number(por.replace(",", ".")) || 1;
  const presentes = eq.operators.filter((o) => !o.absent_kind).length;
  const maquinas = eq.configured ? Math.min(eq.machines, Math.floor(presentes / porMaq)) : eq.machines;

  return (
    <div className="erp-fieldset"><div className="erp-fieldset-head">Equipe do posto</div><div className="erp-fieldset-body">
      {feedback && <div className={`erp-field erp-c12 erp-feedback ${feedback.type}`}>{feedback.message}</div>}
      <div className="erp-field erp-c2"><label className="erp-label erp-req" htmlFor="eq-por">Operadores por máquina</label>
        <input id="eq-por" className="erp-input num" inputMode="decimal" value={por} onChange={(e) => setPor(e.target.value)} /></div>
      <div className="erp-field erp-c4"><label className="erp-label">Incluir operador</label>
        <LookupField value={novo} loader={loadEmployees} entityLabel="funcionário" clearable placeholder="Quem opera neste posto"
          onChange={(c) => { const id = pessoas.find((p) => String(p.code) === String(c))?.id ?? 0; if (id && !ids.includes(id)) setIds([...ids, id]); setNovo(undefined); }} /></div>
      <div className="erp-field erp-c2"><label className="erp-label" htmlFor="eq-dia">Presença no dia</label>
        <input id="eq-dia" className="erp-input" type="date" value={dia} onChange={(e) => setDia(e.target.value || hojeLocal())} /></div>
      <div className="erp-field erp-c4" style={{ alignSelf: "end", display: "flex", gap: 8, whiteSpace: "nowrap" }}>
        <button className="erp-btn erp-btn-primary" disabled={busy || ids.length === 0} onClick={() => gravar()}>Gravar equipe</button>
        {eq.configured && <button className="erp-btn" disabled={busy} onClick={() => gravar(true)}>Retirar equipe</button>}
      </div>
      <div className="erp-field erp-c12">
        <table className="erp-grid">
          <thead><tr><th>Operador</th><th>Em {new Date(`${dia}T12:00:00`).toLocaleDateString("pt-BR")}</th><th style={{ width: 40 }} /></tr></thead>
          <tbody>
            {ids.length === 0 && <tr><td colSpan={3} className="erp-grid-empty">Sem equipe: a capacidade conta todas as máquinas, com ou sem gente.</td></tr>}
            {ids.map((id) => {
              const o = conhecidos.get(id);
              const p = pessoas.find((x) => x.id === id);
              return (
                <tr key={id}>
                  <td>{o ? `${o.code} · ${o.name}` : p ? `${p.code} · ${p.name} (grave para confirmar)` : `Funcionário ${id}`}</td>
                  <td>{!o ? "—" : o.absent_kind ? <span className="erp-badge erp-badge-amber">{motivo(o.absent_kind)}</span> : <span className="erp-badge ok">Presente</span>}</td>
                  <td><button className="erp-btn erp-btn-sm" disabled={busy} aria-label={`Tirar ${o?.name ?? id} da equipe`} onClick={() => setIds(ids.filter((x) => x !== id))}>×</button></td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <span className="erp-hint">
          {eq.configured
            ? `Neste dia: ${presentes} operador(es) presente(s) → ${maquinas} de ${eq.machines} máquina(s) contam na capacidade.`
            : `${eq.machines} máquina(s) ativa(s). Com a equipe gravada, o CRP passa a contar só as máquinas com operador presente.`}
          {" "}Férias e afastamentos são lançados na ficha do funcionário (Ausências e ASO).
        </span>
      </div>
    </div></div>
  );
}

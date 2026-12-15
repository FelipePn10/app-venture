import { useCallback, useEffect, useState } from "react";
import { type EfeitoDaAusencia, type Pendencia, efeitoDaAusencia, listPendencias, transferirPendencias } from "@/services/employeeService";
import { LookupField } from "@/components/ui/LookupField";
import { loadEmployees } from "@/services/lookups";
import { errMessage } from "@/services/fiscalShared";

const dia = (d: string) => new Date(`${d.slice(0, 10)}T12:00:00`).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
const quando = (d: string) => new Date(d).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

/**
 * O que a ausência mexe na empresa: máquinas que param por falta de operador
 * (o MRP, o CRP e o APS já contam sem a pessoa), operações já programadas
 * nessas máquinas, e o que está em nome dela (OFs, lotes de inspeção,
 * aprovações…) — que pode passar para quem cobre.
 */
export function EfeitoDaAusenciaPanel({ code, titulo, de, ate, onFechar }: { code: number; titulo: string; de: string; ate: string; onFechar: () => void }): JSX.Element {
  const [efeito, setEfeito] = useState<EfeitoDaAusencia | null>(null);
  const [pend, setPend] = useState<Pendencia[]>([]);
  const [marcadas, setMarcadas] = useState<string[]>([]);
  const [para, setPara] = useState<number | undefined>();
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; message: string } | null>(null);

  const reload = useCallback(async () => {
    try {
      const [e, p] = await Promise.all([efeitoDaAusencia(code, de, ate), listPendencias(code)]);
      const passaveis = p.filter((x) => !x.return_only);
      setEfeito(e); setPend(passaveis); setMarcadas(passaveis.map((x) => x.kind));
    } catch (e) { setFeedback({ type: "error", message: errMessage(e) }); }
  }, [code, de, ate]);
  useEffect(() => { void reload(); }, [reload]);

  const passar = () => {
    if (!para) { setFeedback({ type: "error", message: "Escolha quem cobre a ausência." }); return; }
    if (marcadas.length === 0) { setFeedback({ type: "error", message: "Marque o que vai passar." }); return; }
    setBusy(true); setFeedback(null);
    transferirPendencias(code, para, marcadas)
      .then(async (m) => { await reload(); setFeedback({ type: "success", message: `Passado para quem cobre: ${Object.values(m).reduce((s, n) => s + n, 0)} registro(s). Na volta, passe de novo se for o caso.` }); })
      .catch((e) => setFeedback({ type: "error", message: errMessage(e) }))
      .finally(() => setBusy(false));
  };

  const nada = efeito && efeito.work_centers.length === 0 && efeito.operations.length === 0 && pend.length === 0;
  return (
    <div className="erp-fieldset" role="region" aria-label="Efeitos da ausência"><div className="erp-fieldset-head">Efeitos da ausência — {titulo}</div><div className="erp-fieldset-body">
      {feedback && <div className={`erp-field erp-c12 erp-feedback ${feedback.type}`}>{feedback.message}</div>}
      {!efeito ? <span className="erp-hint erp-c12">Carregando…</span> : nada ? (
        <span className="erp-hint erp-c12">Nada muda na fábrica: a pessoa não opera posto com máquina que pare, não tem operação programada no período nem pendência em nome dela.</span>
      ) : (<>
        {efeito.work_centers.length > 0 && (<div className="erp-field erp-c12">
          <label className="erp-label">Máquinas sem operador nos dias úteis do período</label>
          <ul style={{ margin: 0, paddingLeft: 18 }}>{efeito.work_centers.map((c) => (
            <li key={c.name}><strong>{c.name}</strong>: {c.days.length} dia(s) — {c.days.slice(0, 8).map((d) => `${dia(d.date)} (${d.machines.join(", ")})`).join("; ")}{c.days.length > 8 ? " …" : ""}</li>
          ))}</ul>
          <span className="erp-hint">O MRP, o CRP e o APS já contam essas máquinas como paradas. Ponha outra pessoa na equipe do posto (Cadastro de Máquinas › Equipe) se alguém cobrir.</span>
        </div>)}
        {efeito.operations.length > 0 && (<div className="erp-field erp-c12">
          <label className="erp-label">Operações já programadas nessas máquinas ({efeito.operations.length}) — rode o sequenciamento do APS para reprogramar</label>
          <table className="erp-grid" aria-label="Operações afetadas pela ausência"><thead><tr><th>OF</th><th>Operação</th><th>Máquina</th><th>Início programado</th></tr></thead>
            <tbody>{efeito.operations.map((o, i) => <tr key={i}><td>{o.order_number}</td><td>{o.operation || "—"}</td><td>{o.machine}</td><td>{quando(o.scheduled_start)}</td></tr>)}</tbody></table>
        </div>)}
        {pend.length > 0 && (<>
          <div className="erp-field erp-c12">
            <label className="erp-label">Em nome da pessoa (continua com ela durante a ausência)</label>
            <table className="erp-grid" aria-label="Pendências durante a ausência"><thead><tr><th style={{ width: 36 }} /><th>O quê</th><th className="num">Qtd.</th><th>Exemplos</th></tr></thead>
              <tbody>{pend.map((p) => (
                <tr key={p.kind}>
                  <td><input type="checkbox" aria-label={p.label} checked={marcadas.includes(p.kind)} onChange={(e) => setMarcadas((m) => (e.target.checked ? [...m, p.kind] : m.filter((k) => k !== p.kind)))} /></td>
                  <td>{p.label}</td><td className="num">{p.count}</td><td><small>{p.samples.join(" · ")}{p.count > p.samples.length ? " …" : ""}</small></td>
                </tr>))}</tbody></table>
          </div>
          <div className="erp-field erp-c5"><label className="erp-label">Quem cobre</label>
            <LookupField value={para} loader={loadEmployees} entityLabel="funcionário" clearable onChange={(c) => setPara(c ? Number(c) : undefined)} /></div>
          <div className="erp-field erp-c3" style={{ alignSelf: "end" }}><button className="erp-btn erp-btn-primary" disabled={busy} onClick={passar}>Passar selecionadas</button></div>
          <span className="erp-hint erp-c12">Só o que está em aberto muda de dono e a passagem fica registrada. Não volta sozinho: na volta da pessoa, passe de novo pela ficha de quem cobriu.</span>
        </>)}
      </>)}
      <div className="erp-field erp-c12" style={{ flexDirection: "row" }}><button className="erp-btn" onClick={onFechar}>Fechar</button></div>
    </div></div>
  );
}

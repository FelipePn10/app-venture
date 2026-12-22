import { useCallback, useEffect, useState } from "react";
import { type EmployeeDTO, type Pendencia, MOTIVOS_DESLIGAMENTO, listPendencias, transferirPendencias, updateEmployee } from "@/services/employeeService";
import { errMessage } from "@/services/fiscalShared";
import { LookupField } from "@/components/ui/LookupField";
import { loadEmployees } from "@/services/lookups";
import { hojeLocal } from "@/utils/dataLocal";
import { confirmar } from "@/components/ui/dialogos";

const PAPEL: Record<string, string> = { COMPRADOR: "comprador", TECNICO: "técnico", PLANEJADOR: "planejador", MANUTENTOR: "manutentor" };

/**
 * Desligamento assistido: o que está com a pessoa, a passagem em lote para
 * outro funcionário e a conclusão (que bloqueia o login dela nesta empresa).
 */
export function DesligamentoPanel({ funcionario, onConcluido }: { funcionario: EmployeeDTO; onConcluido: (mensagem: string) => void }): JSX.Element {
  const [pend, setPend] = useState<Pendencia[] | null>(null);
  const [marcadas, setMarcadas] = useState<string[]>([]);
  const [para, setPara] = useState<number | undefined>();
  const [data, setData] = useState(hojeLocal);
  const [motivo, setMotivo] = useState("");
  const [obs, setObs] = useState("");
  const [mesmoAssim, setMesmoAssim] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; message: string } | null>(null);
  const desligado = !!funcionario.termination_date && funcionario.situation !== "ACTIVE";
  const agendado = !!funcionario.termination_date && !desligado;
  const rotuloMotivo = MOTIVOS_DESLIGAMENTO.find(([v]) => v === funcionario.termination_reason)?.[1] ?? funcionario.termination_reason ?? "—";

  const reload = useCallback(async () => {
    try { const l = await listPendencias(funcionario.code); setPend(l); setMarcadas(l.filter((p) => !p.return_only).map((p) => p.kind)); }
    catch (e) { setFeedback({ type: "error", message: errMessage(e) }); }
  }, [funcionario.code]);
  useEffect(() => { void reload(); }, [reload]);

  const run = async (fn: () => Promise<string>) => {
    setBusy(true); setFeedback(null);
    try { setFeedback({ type: "success", message: await fn() }); } catch (e) { setFeedback({ type: "error", message: errMessage(e) }); } finally { setBusy(false); }
  };
  const passar = () => {
    if (!para) { setFeedback({ type: "error", message: "Escolha quem recebe as pendências." }); return; }
    if (marcadas.length === 0) { setFeedback({ type: "error", message: "Marque o que vai passar." }); return; }
    void run(async () => {
      const movidas = await transferirPendencias(funcionario.code, para, marcadas);
      await reload();
      return `Pendências passadas: ${Object.values(movidas).reduce((s, n) => s + n, 0)} registro(s).`;
    });
  };
  const restantes = pend?.reduce((s, p) => s + p.count, 0) ?? 0;
  const transferiveis = pend?.some((p) => !p.return_only) ?? false;
  const concluir = async () => {
    if (!data || !motivo) { setFeedback({ type: "error", message: "Informe a data e o motivo do desligamento." }); return; }
    if (restantes > 0 && !mesmoAssim) { setFeedback({ type: "error", message: `Ainda há ${restantes} pendência(s) com ${funcionario.name}. Passe-as agora ou marque "Concluir mesmo assim": elas ficam na lista de pendências de quem saiu para o RH resolver depois.` }); return; }
    // Data futura: a pessoa segue trabalhando e o login só trava no dia.
    const futuro = data > hojeLocal();
    const quando = futuro ? `em ${data.split("-").reverse().join("/")}` : "agora";
    const ok = await confirmar({
      titulo: "Concluir desligamento", assunto: `${funcionario.code} — ${funcionario.name}`, rotulo: "Concluir", tom: "perigo",
      mensagem: `${funcionario.name} sai dos ativos e o login ligado a ele é bloqueado nesta empresa ${quando}.`,
    });
    if (!ok) return;
    setBusy(true); setFeedback(null);
    updateEmployee({ ...funcionario, termination_date: data, termination_reason: motivo, termination_notes: obs.trim() || undefined })
      .then(() => onConcluido(futuro
        ? `Desligamento de ${funcionario.name} agendado para ${data.split("-").reverse().join("/")}: até lá continua ativo; no dia, o login ligado a ele é bloqueado nesta empresa.`
        : `Desligamento de ${funcionario.name} concluído: saiu dos ativos e o login ligado a ele foi bloqueado nesta empresa.`))
      .catch((e) => { setFeedback({ type: "error", message: errMessage(e) }); setBusy(false); });
  };
  const desfazer = async () => {
    const ok = await confirmar({
      titulo: "Desfazer desligamento", assunto: `${funcionario.code} — ${funcionario.name}`, rotulo: "Desfazer", tom: "perigo",
      mensagem: "O funcionário volta a ficar ativo, aparece de novo nas buscas e o login ligado a ele volta a entrar nesta empresa. As pendências que já foram passadas não voltam.",
    });
    if (!ok) return;
    setBusy(true); setFeedback(null);
    updateEmployee({ ...funcionario, situation: "ACTIVE", termination_date: undefined, termination_reason: undefined, termination_notes: undefined })
      .then(() => onConcluido(`Desligamento de ${funcionario.name} desfeito: voltou para os ativos.`))
      .catch((e) => { setFeedback({ type: "error", message: errMessage(e) }); setBusy(false); });
  };

  return (<>
    {feedback && <div className={`erp-feedback ${feedback.type}`}>{feedback.message}</div>}
    <div className="erp-fieldset"><div className="erp-fieldset-head">1. O que está com {funcionario.name}</div><div className="erp-fieldset-body">
      <span className="erp-hint erp-c12">Sair é direito da pessoa: as pendências não impedem o desligamento. Mas cada uma precisa de um novo responsável — marque os grupos, escolha quem recebe e passe (repita para pessoas diferentes). O que não for passado continua na lista "Pendências de quem saiu ou vai sair", no topo da tela de funcionários, até alguém resolver.</span>
      {pend === null ? <span className="erp-hint erp-c12">Carregando…</span> : pend.length === 0 ? (
        <span className="erp-hint erp-c12">Nada em aberto com este funcionário.</span>
      ) : (<>
        <div className="erp-field erp-c12">
          <table className="erp-grid">
            <thead><tr><th style={{ width: 36 }} /><th>Pendência</th><th className="num">Qtd.</th><th>Exemplos</th><th>Quem recebe precisa</th></tr></thead>
            <tbody>{pend.map((p) => (
              <tr key={p.kind}>
                <td>{!p.return_only && <input type="checkbox" aria-label={p.label} checked={marcadas.includes(p.kind)} onChange={(e) => setMarcadas((m) => (e.target.checked ? [...m, p.kind] : m.filter((k) => k !== p.kind)))} />}</td>
                <td>{p.label}</td><td className="num">{p.count}</td>
                <td><small>{p.samples.join(" · ")}{p.count > p.samples.length ? " …" : ""}</small></td>
                <td><small>{p.return_only ? "devolução (não passa para outra pessoa)" : [p.required_role ? `papel ${PAPEL[p.required_role] ?? p.required_role}` : "", p.needs_login ? "login" : ""].filter(Boolean).join(" e ") || "—"}</small></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
        {transferiveis ? (<>
        <div className="erp-field erp-c5"><label className="erp-label erp-req">Passar para</label>
          <LookupField value={para} loader={loadEmployees} entityLabel="funcionário" clearable onChange={(c) => setPara(c ? Number(c) : undefined)} /></div>
        <div className="erp-field erp-c3" style={{ alignSelf: "end" }}><button className="erp-btn erp-btn-primary" disabled={busy} onClick={passar}>Passar selecionadas</button></div>
        <span className="erp-hint erp-c12">Só o que está em aberto muda de dono; o histórico (apontamentos, pedidos recebidos, OS concluídas) continua com quem fez. A passagem fica registrada.</span>
        </>) : <span className="erp-hint erp-c12">Só restam devoluções: registre-as na aba EPI e ferramentas.</span>}
      </>)}
    </div></div>

    <div className="erp-fieldset"><div className="erp-fieldset-head">2. Concluir o desligamento</div><div className="erp-fieldset-body">
      {funcionario.termination_date ? (<>
        <div className="erp-field erp-c12"><span className={`erp-badge ${desligado ? "erp-badge-gray" : "erp-badge-amber"}`}>{desligado ? "Desligado" : "Desligamento agendado"}</span></div>
        <div className="erp-field erp-c3"><label className="erp-label">Data</label><div>{new Date(`${funcionario.termination_date.slice(0, 10)}T12:00:00`).toLocaleDateString("pt-BR")}</div></div>
        <div className="erp-field erp-c4"><label className="erp-label">Motivo</label><div>{rotuloMotivo}</div></div>
        <div className="erp-field erp-c5"><label className="erp-label">Observação</label><div>{funcionario.termination_notes || "—"}</div></div>
        <div className="erp-field erp-c12" style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
          <button className="erp-btn" disabled={busy} onClick={() => void desfazer()}>Desfazer desligamento</button>
          {agendado && <span className="erp-hint">Na data, o funcionário sai dos ativos sozinho.</span>}
        </div>
      </>) : (<>
        <div className="erp-field erp-c3"><label className="erp-label erp-req" htmlFor="dl-data">Data do desligamento</label>
          <input id="dl-data" className="erp-input" type="date" value={data} onChange={(e) => setData(e.target.value)} /></div>
        <div className="erp-field erp-c4"><label className="erp-label erp-req" htmlFor="dl-motivo">Motivo</label>
          <select id="dl-motivo" className="erp-input" value={motivo} onChange={(e) => setMotivo(e.target.value)}>
            <option value="">—</option>{MOTIVOS_DESLIGAMENTO.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
        <div className="erp-field erp-c5"><label className="erp-label" htmlFor="dl-obs">Observação</label>
          <input id="dl-obs" className="erp-input" value={obs} onChange={(e) => setObs(e.target.value)} /></div>
        {restantes > 0 && <label className="erp-check erp-c12"><input type="checkbox" checked={mesmoAssim} onChange={(e) => setMesmoAssim(e.target.checked)} /> Concluir mesmo assim: as {restantes} pendência(s) ficam na lista de quem saiu, para passar depois</label>}
        <div className="erp-field erp-c12" style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
          <button className="erp-btn erp-btn-danger" disabled={busy} onClick={() => void concluir()}>Concluir desligamento</button>
          <span className="erp-hint">Com a data já ocorrida, o funcionário sai dos ativos e o login ligado a ele deixa de entrar nesta empresa (as outras empresas do usuário não mudam).</span>
        </div>
      </>)}
    </div></div>
  </>);
}

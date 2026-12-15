import { useCallback, useEffect, useState } from "react";
import { type Provisao, type SaldoProvisao, listarProvisoes, previaProvisao, provisionar, obterProvisao, estornarProvisao } from "@/services/folhaService";
import { confirmar } from "@/components/ui/dialogos";
import { errMessage } from "@/services/fiscalShared";
import { hojeLocal } from "@/utils/dataLocal";

const reais = (v: string | number) => Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const mesBR = (c: string) => { const [a, m] = c.slice(0, 7).split("-"); return `${m}/${a}`; };
const mesAnterior = () => { const [a, m] = hojeLocal().split("-").map(Number); return m === 1 ? `${a - 1}-12` : `${a}-${String(m - 1).padStart(2, "0")}`; };

/**
 * Provisão mensal de férias (com o terço) e 13º, já com os encargos, por
 * centro de custo, lançada na contabilidade. A folha lançada informa quanto
 * pagou de férias e 13º e baixa a provisão.
 */
export function ProvisaoPanel({ ano }: { ano: number }): JSX.Element {
  const [comp, setComp] = useState(mesAnterior());
  const [lista, setLista] = useState<Provisao[]>([]);
  const [saldo, setSaldo] = useState<SaldoProvisao | null>(null);
  const [previa, setPrevia] = useState<Provisao | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; message: string } | null>(null);

  const recarregar = useCallback(async () => {
    try { const r = await listarProvisoes(ano); setLista(r.provisions); setSaldo(r.balance); }
    catch (e) { setFeedback({ type: "error", message: errMessage(e) }); }
  }, [ano]);
  useEffect(() => { void recarregar(); }, [recarregar]);

  const executar = (fn: () => Promise<string>) => {
    setBusy(true); setFeedback(null);
    fn().then((m) => setFeedback({ type: "success", message: m }))
      .catch((e) => setFeedback({ type: "error", message: errMessage(e) })).finally(() => setBusy(false));
  };
  const calcular = () => executar(async () => { const p = await previaProvisao(comp); setPrevia(p); return `Prévia de ${mesBR(comp)}: ${p.people} pessoa(s).`; });
  const lancar = async () => {
    if (!previa) return;
    if (!(await confirmar({ titulo: "Provisionar férias e 13º", assunto: `Competência ${mesBR(comp)}`, rotulo: "Provisionar",
      mensagem: `Lança na contabilidade ${reais(previa.vacation)} de férias e ${reais(previa.thirteenth)} de 13º (com encargos), por centro de custo, no último dia do mês.` }))) return;
    executar(async () => { const p = await provisionar(comp); setPrevia(null); await recarregar(); return `Provisão de ${mesBR(p.competence)} lançada: ${reais(Number(p.vacation) + Number(p.thirteenth))}.`; });
  };
  const ver = (p: Provisao) => executar(async () => { setPrevia(await obterProvisao(p.id)); setComp(p.competence.slice(0, 7)); return `Provisão de ${mesBR(p.competence)}.`; });
  const estornar = async (p: Provisao) => {
    if (!(await confirmar({ titulo: "Estornar provisão", assunto: `Competência ${mesBR(p.competence)}`, rotulo: "Estornar", tom: "perigo",
      mensagem: "Os lançamentos da provisão são estornados na contabilidade e o mês fica livre para provisionar de novo." }))) return;
    executar(async () => { await estornarProvisao(p.id); setPrevia(null); await recarregar(); return `Provisão de ${mesBR(p.competence)} estornada.`; });
  };
  const aSaldo = saldo ? { f: Number(saldo.vacation) - Number(saldo.vacation_paid), d: Number(saldo.thirteenth) - Number(saldo.thirteenth_paid) } : null;

  return (
    <div className="erp-fieldset"><div className="erp-fieldset-head">Provisão de férias e 13º</div><div className="erp-fieldset-body">
      {feedback && <div className={`erp-field erp-c12 erp-feedback ${feedback.type}`}>{feedback.message}</div>}
      {aSaldo && (<>
        <div className="erp-field erp-c3"><div className="erp-metric"><div className="erp-metric-label">Saldo provisionado de férias</div><div className="erp-metric-value" aria-label="Saldo de férias">{reais(aSaldo.f)}</div></div></div>
        <div className="erp-field erp-c3"><div className="erp-metric"><div className="erp-metric-label">Saldo provisionado de 13º</div><div className="erp-metric-value" aria-label="Saldo de 13º">{reais(aSaldo.d)}</div></div></div>
      </>)}
      <div className="erp-field erp-c2"><label className="erp-label" htmlFor="prv-comp">Competência</label>
        <input id="prv-comp" className="erp-input" type="month" value={comp} max={hojeLocal().slice(0, 7)} onChange={(e) => { setComp(e.target.value); setPrevia(null); }} /></div>
      <div className="erp-field erp-c4" style={{ alignSelf: "end", display: "flex", gap: 8 }}>
        <button className="erp-btn" disabled={busy || !comp} onClick={calcular}>Calcular</button>
        <button className="erp-btn erp-btn-primary" disabled={busy || !previa || !!previa.id || previa.people === 0 || (previa.warnings ?? []).some((w) => w.startsWith("Contabilidade"))}
          onClick={() => void lancar()}>Provisionar</button>
      </div>
      <span className="erp-hint erp-c12">Por pessoa com vínculo CLT, aprendiz ou temporário e 15 dias ou mais no mês: férias = salário ÷ 12 × 4/3 e 13º = salário ÷ 12, mais os encargos patronais (Simples: FGTS 8%; demais: 36,8%). As contas ficam em Contabilidade › Parâmetros › Folha: férias e 13º.</span>
      {previa && (
        <div className="erp-field erp-c12">
          {(previa.warnings ?? []).map((w) => <div key={w} className="erp-feedback info">{w}</div>)}
          <table className="erp-grid" aria-label="Provisão por pessoa">
            <thead><tr><th>Funcionário</th><th>Centro de custo</th><th className="num">Salário</th><th className="num">Férias + 1/3</th><th className="num">13º</th></tr></thead>
            <tbody>
              {(previa.lines ?? []).length === 0 && <tr><td colSpan={5} className="erp-grid-empty">Ninguém para provisionar neste mês.</td></tr>}
              {(previa.lines ?? []).map((l) => (
                <tr key={l.employee_id}><td>{l.employee_code} · {l.employee_name}</td><td>{l.cost_center_name || "—"}</td>
                  <td className="num">{reais(l.salary)}</td><td className="num">{reais(l.vacation)}</td><td className="num">{reais(l.thirteenth)}</td></tr>
              ))}
              <tr style={{ fontWeight: 600 }}><td colSpan={3}>Total ({previa.people}) — encargos de {Number(previa.charges_pct).toLocaleString("pt-BR")}%</td>
                <td className="num">{reais(previa.vacation)}</td><td className="num">{reais(previa.thirteenth)}</td></tr>
            </tbody>
          </table>
        </div>
      )}
      <div className="erp-field erp-c12">
        <table className="erp-grid" aria-label="Provisões lançadas">
          <thead><tr><th>Competência</th><th>Situação</th><th className="num">Pessoas</th><th className="num">Férias</th><th className="num">13º</th><th style={{ width: 150 }} /></tr></thead>
          <tbody>
            {lista.length === 0 && <tr><td colSpan={6} className="erp-grid-empty">Nenhuma provisão em {ano}.</td></tr>}
            {lista.map((p) => (
              <tr key={p.id}>
                <td style={{ fontWeight: 600 }}>{mesBR(p.competence)}</td>
                <td>{p.status === "ATIVA" ? <span className="erp-badge ok">Lançada</span> : <span className="erp-badge erp-badge-gray">Estornada</span>}</td>
                <td className="num">{p.people}</td><td className="num">{reais(p.vacation)}</td><td className="num">{reais(p.thirteenth)}</td>
                <td style={{ whiteSpace: "nowrap" }}>
                  <button className="erp-btn erp-btn-sm" disabled={busy} onClick={() => ver(p)}>Ver</button>{" "}
                  {p.status === "ATIVA" && <button className="erp-btn erp-btn-sm" disabled={busy} onClick={() => void estornar(p)}>Estornar</button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div></div>
  );
}

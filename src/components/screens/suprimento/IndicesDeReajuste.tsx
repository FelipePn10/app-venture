import { useCallback, useEffect, useMemo, useState } from "react";
import { usePode } from "@/store/acessoStore";
import { confirmar } from "@/components/ui/dialogos";
import { errMessage } from "@/services/fiscalShared";
import { type EconomicIndex, listEconomicIndices, refreshEconomicIndices, removeManualIndexValue, saveManualIndexValue } from "@/services/supplierContractService";

/*
 * Índices de reajuste dos contratos (VCON0200): os valores mensais vêm
 * sozinhos do Banco Central (todo dia); a empresa pode lançar um mês à mão —
 * quando o índice ainda não saiu ou o contrato combina outro valor — e o
 * lançado à mão vale no lugar do oficial, só para esta empresa.
 */

type Feedback = { type: "success" | "error" | "info"; message: string } | null;
const mesAno = (s: string) => `${s.slice(5, 7)}/${s.slice(0, 4)}`;
const pct = (s?: string) => (s === undefined ? "—" : `${Number(s).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 6 })}%`);
const lerNumero = (s: string) => { const t = s.trim(); return t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t; };

export function IndicesDeReajuste(): JSX.Element {
  const [indices, setIndices] = useState<EconomicIndex[]>([]);
  const [codigo, setCodigo] = useState("IPCA");
  const [mes, setMes] = useState("");
  const [valor, setValor] = useState("");
  const [busy, setBusy] = useState(false);
  // O valor entra no reajuste de todo contrato que usa o índice: lançar ou
  // tirar à mão é de quem aprova em Suprimentos. Buscar o oficial é livre.
  const lanca = usePode("suprimentos", "APROVAR");
  const semPermissao = "Lançar ou tirar o valor do índice à mão é de quem tem a permissão de aprovar em Suprimentos";
  const [feedback, setFeedback] = useState<Feedback>(null);

  const run = useCallback(async (fn: () => Promise<void>) => {
    setBusy(true); setFeedback(null);
    try { await fn(); } catch (e) { setFeedback({ type: "error", message: errMessage(e) }); } finally { setBusy(false); }
  }, []);
  const carregar = useCallback(() => run(async () => { setIndices(await listEconomicIndices()); }), [run]);
  useEffect(() => { void carregar(); }, [carregar]);

  const atual = indices.find((i) => i.code === codigo);
  const acumulado12 = useMemo(() => {
    const vals = (atual?.values ?? []).slice(0, 12);
    if (vals.length < 12) return undefined;
    const f = vals.reduce((acc, v) => acc * (1 + Number(v.percent) / 100), 1);
    return String((f - 1) * 100);
  }, [atual]);

  const buscar = () => void run(async () => {
    const n = await refreshEconomicIndices();
    setIndices(await listEconomicIndices());
    setFeedback({ type: "success", message: n ? `Banco Central consultado: ${n} valor(es) novo(s) ou corrigido(s).` : "Banco Central consultado: nada novo." });
  });
  const lancar = () => {
    const p = lerNumero(valor);
    if (!mes) { setFeedback({ type: "error", message: "Escolha o mês." }); return; }
    if (!p || Number.isNaN(Number(p))) { setFeedback({ type: "error", message: "Informe a variação do mês em %, ex.: 0,45." }); return; }
    void run(async () => {
      await saveManualIndexValue(codigo, mes, p);
      setIndices(await listEconomicIndices()); setValor("");
      setFeedback({ type: "success", message: `${atual?.name ?? codigo} de ${mesAno(mes + "-01")}: ${pct(p)} lançado para esta empresa.` });
    });
  };
  const remover = async (competencia: string) => {
    if (!(await confirmar({ titulo: "Tirar o valor lançado à mão", mensagem: "Volta a valer o valor oficial do Banco Central (se já publicado).", assunto: `${codigo} ${mesAno(competencia + "-01")}`, rotulo: "Tirar", tom: "perigo" }))) return;
    void run(async () => { await removeManualIndexValue(codigo, competencia); setIndices(await listEconomicIndices()); });
  };

  return (
    <div className="erp-detail-body">
      {feedback && <div className={`erp-feedback ${feedback.type}`}>{feedback.message}</div>}
      <div className="erp-fieldset"><div className="erp-fieldset-head">Índices de reajuste</div><div className="erp-fieldset-body">
        <div className="erp-field erp-c12"><span className="erp-hint">É daqui que sai o reajuste dos contratos. O sistema busca sozinho, todo dia, a variação mensal de cada índice no Banco Central. Lance um mês à mão quando o índice ainda não foi publicado ou quando o contrato combinou outro valor: o lançado à mão vale no lugar do oficial, só nesta empresa.</span></div>
        <div className="erp-field erp-c4"><label className="erp-label">Índice</label>
          <select className="erp-input" value={codigo} onChange={(e) => setCodigo(e.target.value)}>{indices.map((i) => <option key={i.code} value={i.code}>{i.name}</option>)}</select>
          {atual && <span className="erp-hint">{atual.description}</span>}</div>
        <div className="erp-field erp-c2"><label className="erp-label">Mês</label><input className="erp-input" type="month" value={mes} onChange={(e) => setMes(e.target.value)} /></div>
        <div className="erp-field erp-c2"><label className="erp-label">Variação no mês (%)</label><input className="erp-input num" inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} placeholder="ex.: 0,45" /></div>
        <div className="erp-field erp-c4" style={{ flexDirection: "row", gap: 8, alignItems: "flex-end" }}>
          <button className="erp-btn erp-btn-primary" onClick={lancar} disabled={busy || !lanca} title={lanca ? undefined : semPermissao}>Lançar à mão</button>
          <button className="erp-btn" onClick={buscar} disabled={busy}>{busy && <span className="erp-spin" />}Buscar no Banco Central agora</button></div>
      </div></div>

      <div className="erp-fieldset"><div className="erp-fieldset-head">{atual?.name ?? codigo} — últimos 24 meses{acumulado12 ? ` · acumulado em 12 meses: ${pct(acumulado12)}` : ""}</div><div className="erp-fieldset-body"><div className="erp-field erp-c12">
        <table className="erp-grid">
          <thead><tr><th>Mês</th><th className="num">Variação que vale</th><th>De onde</th><th className="num">Oficial (Banco Central)</th><th /></tr></thead>
          <tbody>
            {(atual?.values ?? []).length === 0 && <tr><td colSpan={5} className="erp-grid-empty">Nenhum valor ainda. Use “Buscar no Banco Central agora” ou lance à mão.</td></tr>}
            {(atual?.values ?? []).map((v) => <tr key={v.competence}>
              <td>{mesAno(v.competence + "-01")}</td><td className="num" style={{ fontWeight: 600 }}>{pct(v.percent)}</td>
              <td>{v.source === "MANUAL" ? "Lançado à mão nesta empresa" : "Banco Central"}</td>
              <td className="num">{pct(v.official)}</td>
              <td>{v.source === "MANUAL" && <button className="erp-btn erp-btn-sm" onClick={() => void remover(v.competence)} disabled={busy || !lanca} title={lanca ? undefined : semPermissao}>Tirar</button>}</td>
            </tr>)}
          </tbody>
        </table>
      </div></div></div>
    </div>
  );
}

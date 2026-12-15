import { useEffect, useState } from "react";
import { type Encargos, getEncargos, salvarEncargos, origemEncargos, REGIMES_ENCARGOS as REGIMES } from "@/services/employeeService";
import { openErpScreenWindow } from "@/utils/windowManager";
import { errMessage } from "@/services/fiscalShared";

const pct = (v: string) => `${Number(v).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;
const reais = (v: string) => Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/**
 * Encargos sobre a folha: o percentual que carrega o custo-hora de cada pessoa
 * no custo real das OFs. Vem das folhas lançadas (últimos 12 meses), do padrão
 * do regime enquanto não há folha, ou de um ajuste do RH.
 */
export function EncargosPanel(): JSX.Element | null {
  const [e, setE] = useState<Encargos | null>(null);
  const [manual, setManual] = useState("");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; message: string } | null>(null);
  const aplicar = (x: Encargos) => { setE(x); setManual(x.manual_pct ? x.manual_pct.replace(".", ",") : ""); };
  useEffect(() => { getEncargos().then(aplicar).catch((x) => setFeedback({ type: "error", message: errMessage(x) })); }, []);
  if (!e) return feedback ? <div className="erp-feedback error">{feedback.message}</div> : null;

  const gravar = () => {
    setBusy(true); setFeedback(null);
    salvarEncargos(manual).then((x) => { aplicar(x); setFeedback({ type: "success", message: `Encargos: ${pct(x.pct)}, ${origemEncargos(x)}.` }); })
      .catch((x) => setFeedback({ type: "error", message: errMessage(x) })).finally(() => setBusy(false));
  };
  return (
    <div className="erp-fieldset"><div className="erp-fieldset-head">Encargos sobre a folha (custo da mão de obra)</div><div className="erp-fieldset-body">
      {feedback && <div className={`erp-field erp-c12 erp-feedback ${feedback.type}`}>{feedback.message}</div>}
      <div className="erp-field erp-c3"><div className="erp-metric"><div className="erp-metric-label">Encargos em uso</div><div className="erp-metric-value" aria-label="Encargos em uso">{pct(e.pct)}</div></div></div>
      <div className="erp-field erp-c5"><span className="erp-hint">
        {origemEncargos(e)}.{e.origin === "FOLHA" && ` Custo pago ${reais(e.cost)} sobre salários de ${reais(e.salaries)}.`}
        {" "}O custo-hora de cada pessoa entra no custo real da OF com esse acréscimo.
      </span></div>
      <div className="erp-field erp-c2"><label className="erp-label">Regime tributário</label>
        <div aria-label="Regime tributário"><strong>{REGIMES.find(([k]) => k === e.regime)?.[1] ?? e.regime}</strong>{" "}
          <button type="button" className="erp-btn erp-btn-sm" title="O regime é o do Cadastro de Empresa, o mesmo da nota fiscal; depois do primeiro movimento ele não muda mais" onClick={() => void openErpScreenWindow("VEMP0100")}>Ver no cadastro</button></div></div>
      <div className="erp-field erp-c1"><label className="erp-label" htmlFor="enc-manual">Ajuste (%)</label>
        <input id="enc-manual" className="erp-input num" inputMode="decimal" placeholder="—" value={manual} onChange={(x) => setManual(x.target.value)} /></div>
      <div className="erp-field erp-c1" style={{ alignSelf: "end" }}><button className="erp-btn" disabled={busy} onClick={gravar}>Gravar</button></div>
      <span className="erp-hint erp-c12">Deixe o ajuste em branco para usar o apurado das folhas. O regime vem do Cadastro de Empresa (o mesmo da nota fiscal) e só pesa enquanto não há folha lançada (Simples ≈ 29%, Presumido/Real ≈ 63%, já com férias e 13º). Simples no Anexo IV recolhe a contribuição patronal: use o ajuste.</span>
    </div></div>
  );
}

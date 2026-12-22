import { useEffect, useState } from "react";
import { baixarHolerite, listHolerites, type Holerite } from "@/services/employeeService";
import { errMessage } from "@/services/fiscalShared";

const mesBR = (iso: string) => `${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

/** Holerites da pessoa: as páginas dela no PDF que o contador mandou com cada folha. */
export function HoleritesPanel({ code }: { code: number }): JSX.Element {
  const [lista, setLista] = useState<Holerite[] | null>(null);
  const [erro, setErro] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { listHolerites(code).then(setLista).catch((e) => setErro(errMessage(e))); }, [code]);
  const baixar = async (h: Holerite) => {
    setBusy(true);
    try {
      const url = URL.createObjectURL(await baixarHolerite(code, h.run_id));
      const a = document.createElement("a");
      a.href = url; a.download = `holerite-${code}-${h.competence.slice(0, 7)}.pdf`; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) { setErro(errMessage(e)); } finally { setBusy(false); }
  };
  return (
    <div className="erp-fieldset"><div className="erp-fieldset-head">Holerites</div><div className="erp-fieldset-body">
      {erro && <div className="erp-field erp-c12 erp-feedback error" role="alert">{erro}</div>}
      <span className="erp-hint erp-c12">Separados do PDF do contador ao importar a folha do mês (Folha do mês). Página com o recibo de mais de uma pessoa não é separada.</span>
      <div className="erp-field erp-c12">
        <table className="erp-grid" aria-label="Holerites">
          <thead><tr><th>Competência</th><th>Páginas</th><th>Folha</th><th style={{ width: 120 }} /></tr></thead>
          <tbody>
            {lista?.length === 0 && <tr><td colSpan={4} className="erp-grid-empty">Nenhum holerite separado ainda.</td></tr>}
            {lista?.map((h) => (
              <tr key={h.run_id}><td>{mesBR(h.competence)}</td><td>{h.pages.join(", ")}</td>
                <td>{h.run_status === "CANCELADA" ? <span className="erp-badge erp-badge-gray">cancelada</span> : <span className="erp-badge ok">lançada</span>}</td>
                <td><button className="erp-btn erp-btn-sm" disabled={busy} onClick={() => void baixar(h)}>Baixar PDF</button></td></tr>
            ))}
          </tbody>
        </table>
      </div>
    </div></div>
  );
}

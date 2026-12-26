import { useCallback, useEffect, useState } from "react";
import { type ItemSupplierQualityReport, downloadItemSupplierQualityReport, listItemSupplierQualityReports } from "@/services/purchasingMasterService";
import { errMessage } from "@/services/fiscalShared";

/*
 * Laudos de qualidade do fornecedor para este item (VSUP0130) — só consulta.
 * O laudo nasce onde o material chega: na conferência da doca (VAVR0200) ou
 * no lote de inspeção (VINS0300). Aqui aparecem todos os laudos do item com
 * este fornecedor, de qualquer origem; a aprovação é da inspeção.
 */

const SITUACAO: Record<string, string> = { PENDENTE: "Pendente", APROVADO: "Aprovado", REJEITADO: "Rejeitado", EXPIRADO: "Expirado" };
const ORIGEM: Record<string, string> = { RECEBIMENTO: "Conferência do recebimento", INSPECAO: "Inspeção do lote", CADASTRO: "Cadastro (antigo)" };
const dia = (s?: string) => (s ? String(s).slice(0, 10).split("-").reverse().join("/") : "—");

export function LaudosVinculoPanel({ vinculoId }: { vinculoId: number }): JSX.Element {
  const [laudos, setLaudos] = useState<ItemSupplierQualityReport[]>([]);
  const [erro, setErro] = useState("");

  const carregar = useCallback(async () => { setLaudos(await listItemSupplierQualityReports(vinculoId)); }, [vinculoId]);
  useEffect(() => { setErro(""); void carregar().catch((e) => setErro(errMessage(e))); }, [carregar]);

  return (
    <div className="erp-fieldset"><div className="erp-fieldset-head">Laudos de qualidade do fornecedor <span className="erp-count">{laudos.length}</span> <span style={{ fontWeight: 400, opacity: 0.65 }}>— consulta</span></div><div className="erp-fieldset-body">
      {erro && <div className="erp-field erp-c12 erp-feedback error">{erro}</div>}
      <span className="erp-field erp-c12 erp-field-hint">
        Os laudos são registrados quando o material chega: na conferência da chegada (VAVR0200) ou no lote de inspeção (VINS0300). Esta tela só mostra o que já foi recebido deste fornecedor para o item.
      </span>
      <div className="erp-field erp-c12"><table className="erp-grid">
        <thead><tr><th>Data</th><th>Origem</th><th>Pedido</th><th>Lote</th><th>Situação</th><th>Arquivo</th><th>Observação</th></tr></thead>
        <tbody>
          {laudos.length === 0 && <tr><td colSpan={7} className="erp-grid-empty">Nenhum laudo deste fornecedor para o item.</td></tr>}
          {laudos.map((l) => (
            <tr key={l.id}>
              <td>{dia(l.registered_on)}</td>
              <td>{ORIGEM[l.origin ?? ""] ?? l.origin ?? "—"}</td>
              <td>{l.purchase_order_code ?? "—"}</td>
              <td>{l.lot || "—"}</td>
              <td>{SITUACAO[l.status] ?? l.status}</td>
              <td>{l.has_attachment ? <button className="erp-btn erp-btn-sm" onClick={() => void downloadItemSupplierQualityReport(l.id, l.file_name).catch((e) => setErro(errMessage(e)))}>{l.file_name || "Baixar"}</button> : "—"}</td>
              <td>{l.notes || "—"}</td>
            </tr>
          ))}
        </tbody>
      </table></div>
    </div></div>
  );
}

/*
 * Classe do IQF do fornecedor — o mesmo selo na VAVF0300, VSUP0130, VSUP0500 e
 * no pedido de compra: A aprovado, B aprovado com ressalva, C restrito (pedido
 * pede autorização), D reprovado/bloqueado. Sem classe: em avaliação (abaixo do
 * mínimo de recebimentos) ou sem recebimento avaliado.
 */
import type { CSSProperties } from "react";
import { CLASSE_COR, fmtIqf } from "./iqfCores";

const ESTILO: Record<string, { className: string; style?: CSSProperties }> = {
  A: { className: "erp-badge erp-badge-green" },
  B: { className: "erp-badge erp-badge-amber" },
  C: { className: "erp-badge erp-badge-red" },
  D: { className: "erp-badge", style: { background: CLASSE_COR.D, color: "#fff" } },
};

export function ClasseIqf({ classe, situacao, iqf, emAvaliacao, prefixo }: {
  classe?: string; situacao?: string; iqf?: number | null; emAvaliacao?: boolean; prefixo?: boolean;
}): JSX.Element {
  if (!classe) {
    const rotulo = emAvaliacao ? "em avaliação" : "sem avaliação";
    const dica = emAvaliacao ? situacao : "Sem recebimento avaliado no período";
    return <span className="erp-badge erp-badge-gray" title={dica}>{prefixo && iqf != null ? `IQF ${fmtIqf(iqf)} · ` : ""}{rotulo}</span>;
  }
  const e = ESTILO[classe] ?? { className: "erp-badge erp-badge-gray" };
  return (
    <span className={e.className} style={e.style} title={situacao}>
      {prefixo ? `IQF ${fmtIqf(iqf)} · ` : ""}{classe}{situacao && !prefixo ? ` · ${situacao}` : ""}
    </span>
  );
}

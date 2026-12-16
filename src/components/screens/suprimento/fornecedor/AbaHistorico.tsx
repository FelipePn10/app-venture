import { useEffect, useState } from "react";
import { type SupplierHistoryDTO, listHistory } from "@/services/supplierService";
import { errMessage } from "@/services/fiscalShared";
import { enumLabel } from "@/utils/enumLabels";
import { FORMAS_PAGAMENTO, REGIMES, rotuloAbrangencia } from "./formato";
import { dataHoraBr } from "./contexto";

/** O nome do campo como aparece na tela. */
const CAMPOS: Record<string, string> = {
  name: "Razão social", trade_name: "Nome fantasia", person_type: "Pessoa", document_type: "Tipo de documento",
  document_number: "CNPJ/CPF", state_registration: "Inscrição estadual", municipal_registration: "Inscrição municipal",
  supplier_type_id: "Tipo de fornecedor", freight_type: "Frete", icms_contributor: "Contribuinte de ICMS",
  is_representative: "Representante", is_customer: "Cliente", is_mei: "MEI", is_active: "Ativo",
  viticola_obligation: "Obrigação vitícola", tracking_platform: "Plataforma de rastreio", corporate_code: "Matriz",
  gln_code: "Código GLN", agriculture_ministry_registration: "Registro no M.A.", homologated: "Homologado",
  payment_condition_id: "Condição de pagamento", tax_regime: "Regime tributário", registration_status: "Situação na Receita",
  default_payment_method: "Forma de pagamento padrão", billing_receipt_status: "Situação de faturamento",
  blocked: "Bloqueado", block_reason: "Motivo do bloqueio", block_scope: "Abrangência do bloqueio",
};
const EVENTOS: Record<string, string> = { CRIACAO: "Cadastro", ALTERACAO: "Alteração", BLOQUEIO: "Bloqueio", DESBLOQUEIO: "Desbloqueio" };

function rotuloCampo(campo?: string): string {
  if (!campo) return "—";
  if (campo.startsWith("conta_bancaria:")) return "Conta bancária / PIX";
  return CAMPOS[campo] ?? campo;
}

function valor(campo: string | undefined, v: unknown): string {
  if (v === null || v === undefined || v === "") return "—";
  if (typeof v === "boolean") return v ? "Sim" : "Não";
  if (campo === "tax_regime") return REGIMES.find((r) => r.valor === v)?.rotulo ?? String(v);
  if (campo === "default_payment_method") return FORMAS_PAGAMENTO.find((f) => f.valor === v)?.rotulo ?? String(v);
  if (campo === "block_scope") return rotuloAbrangencia(String(v));
  if (typeof v === "object") {
    const o = v as Record<string, unknown>;
    if ("abrangencia" in o) return `${rotuloAbrangencia(String(o.abrangencia ?? "TUDO"))}${o.motivo ? ` — ${String(o.motivo)}` : ""}`;
    if (campo?.startsWith("conta_bancaria:")) {
      if (o.is_active === false) return "inativa";
      const partes = [o.bank_code ? `banco ${String(o.bank_code)} ag. ${String(o.agency ?? "")} conta ${String(o.account ?? "")}` : "", o.pix_key ? `PIX ${String(o.pix_key)}` : ""].filter(Boolean);
      return `${partes.join(" · ") || "conta"}${o.is_default ? " (principal)" : ""}`;
    }
    return JSON.stringify(v);
  }
  return typeof v === "string" && /^[A-Z_]+$/.test(v) ? enumLabel(v) : String(v);
}

/** Quem mudou o quê e quando no cadastro — gravado pelo banco, não dá para apagar. */
export function AbaHistorico({ code }: { code: number }): JSX.Element {
  const [linhas, setLinhas] = useState<SupplierHistoryDTO[]>([]);
  const [erro, setErro] = useState("");
  // Alteração de vazio para vazio (nulo ↔ texto em branco) não diz nada ao usuário.
  useEffect(() => {
    listHistory(code)
      .then((l) => setLinhas(l.filter((h) => h.evento !== "ALTERACAO" || valor(h.campo, h.antes) !== valor(h.campo, h.depois))))
      .catch((e) => setErro(errMessage(e)));
  }, [code]);
  if (erro) return <div className="erp-feedback error">{erro}</div>;
  return (
    <div className="erp-grid-wrap"><table className="erp-grid"><thead><tr><th>Quando</th><th>Quem</th><th>O quê</th><th>Campo</th><th>Antes</th><th>Depois</th><th>Motivo</th></tr></thead><tbody>
      {linhas.length === 0 && <tr><td colSpan={7} className="erp-grid-empty">Sem histórico.</td></tr>}
      {linhas.map((h) => (
        <tr key={h.id}>
          <td style={{ whiteSpace: "nowrap" }}>{dataHoraBr(h.ocorrido_em)}</td>
          <td>{h.por_nome ?? "Sistema"}</td>
          <td><span className={`erp-badge ${h.evento === "BLOQUEIO" ? "err" : h.evento === "DESBLOQUEIO" ? "ok" : "info"}`}>{EVENTOS[h.evento] ?? h.evento}</span></td>
          <td>{rotuloCampo(h.campo)}</td>
          <td>{h.evento === "CRIACAO" ? "—" : valor(h.campo, h.antes)}</td>
          <td>{h.evento === "CRIACAO" ? "—" : valor(h.campo, h.depois)}</td>
          <td>{h.motivo ?? "—"}</td>
        </tr>
      ))}
    </tbody></table></div>
  );
}

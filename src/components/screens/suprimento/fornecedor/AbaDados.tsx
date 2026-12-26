import {
  type SupplierTypeDTO, type PersonType, type DocumentType,
  PERSON_TYPES, DOCUMENT_TYPES,
} from "@/services/supplierService";
import { enumLabel } from "@/utils/enumLabels";
import { validateCNPJOrCPF, limparDocumento } from "@/utils/validation";
import { mascararDocumento } from "./formato";
import { rotulo, type AbaProps } from "./contexto";

interface Props extends AbaProps {
  types: SupplierTypeDTO[];
  /** Consulta o CNPJ antes de gravar (só no "Novo"); depois de gravado, a consulta à Receita fica na aba Fiscal. */
  onConsultarCnpj: () => void;
}

/** Identificação do fornecedor: quem é, documento e tipo. */
export function AbaDados({ form, setF, busy, editing, types, onConsultarCnpj }: Props): JSX.Element {
  const doc = form.document_number;
  const conferivel = form.document_type === "CNPJ" || form.document_type === "CPF";
  const valido = conferivel && validateCNPJOrCPF(doc);
  return (
    <div className="erp-fieldset">
      <div className="erp-fieldset-head">Identificação</div>
      <div className="erp-fieldset-body">
        <div className="erp-field erp-c7"><label className="erp-label erp-req">Razão social</label><input className="erp-input" value={form.name} onChange={(e) => setF("name", e.target.value)} /></div>
        <div className="erp-field erp-c5"><label className="erp-label">Nome fantasia</label><input className="erp-input" value={form.trade_name ?? ""} onChange={(e) => setF("trade_name", e.target.value)} /></div>
        <div className="erp-field erp-c2"><label className="erp-label">Pessoa</label><select className="erp-input" value={form.person_type} onChange={(e) => setF("person_type", e.target.value as PersonType)}>{PERSON_TYPES.map((x) => <option key={x} value={x}>{rotulo(x)}</option>)}</select></div>
        <div className="erp-field erp-c2"><label className="erp-label">Documento</label><select className="erp-input" value={form.document_type} onChange={(e) => setF("document_type", e.target.value as DocumentType)}>{DOCUMENT_TYPES.map((x) => <option key={x} value={x}>{rotulo(x)}</option>)}</select></div>
        <div className="erp-field erp-c3">
          <label className="erp-label erp-req">{form.document_type === "CPF" ? "CPF" : form.document_type === "CNPJ" ? "CNPJ" : "Número do documento"}</label>
          <input className="erp-input" value={mascararDocumento(doc, form.document_type)} onChange={(e) => setF("document_number", conferivel ? limparDocumento(e.target.value) : e.target.value)} />
          {doc.trim() && conferivel && <span className="erp-field-hint" style={{ color: valido ? "var(--v-ok)" : "var(--v-err)" }}>{valido ? "Dígitos conferem" : "Dígito verificador não confere"}</span>}
        </div>
        {!editing && form.document_type === "CNPJ" && (
          <div className="erp-field erp-c2" style={{ justifyContent: "flex-end" }}>
            <button className="erp-btn" onClick={onConsultarCnpj} disabled={busy || !valido}>Consultar CNPJ</button>
          </div>
        )}
        <div className={`erp-field ${!editing && form.document_type === "CNPJ" ? "erp-c3" : "erp-c5"}`}>
          <label className="erp-label">Tipo de fornecedor</label>
          <select className="erp-input" value={form.supplier_type_code ?? ""} onChange={(e) => setF("supplier_type_code", e.target.value ? Number(e.target.value) : undefined)}>
            <option value="">Não classificado</option>
            {types.map((t) => <option key={t.code} value={t.code}>{t.description} — {enumLabel(t.kind)}</option>)}
          </select>
        </div>
        <div className="erp-field erp-c3"><label className="erp-label">Matriz (código do fornecedor)</label>
          <input className="erp-input num" type="number" value={form.corporate_code ?? ""} onChange={(e) => setF("corporate_code", e.target.value ? Number(e.target.value) : undefined)} />
          <span className="erp-field-hint">Preencha na filial para agrupar os estabelecimentos.</span>
        </div>
        <div className="erp-field erp-c9"><label className="erp-label">Também é</label>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 16 }}>
            <label className="erp-check"><input type="checkbox" checked={form.is_active !== false} onChange={(e) => setF("is_active", e.target.checked)} /><span>Ativo</span></label>
            <label className="erp-check"><input type="checkbox" checked={!!form.is_customer} onChange={(e) => setF("is_customer", e.target.checked)} /><span>Cliente</span></label>
            <label className="erp-check"><input type="checkbox" checked={!!form.is_representative} onChange={(e) => setF("is_representative", e.target.checked)} /><span>Representante</span></label>
          </div>
        </div>
      </div>
    </div>
  );
}

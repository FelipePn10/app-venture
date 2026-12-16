import { useEffect, useState } from "react";
import {
  type SupplierTypeDTO, type ContactTypeDTO, type SupplierParametersDTO, type SupplierKind, SUPPLIER_KINDS,
  createSupplierType, updateSupplierType, createContactType, getParameters, updateParameters,
} from "@/services/supplierService";
import { errMessage } from "@/services/fiscalShared";
import { enumLabel } from "@/utils/enumLabels";
import { LookupField } from "@/components/ui/LookupField";
import { loadSupplierTypesById, defaultEnterprise } from "@/services/lookups";
import type { Feedback } from "./contexto";

type Aba = "tipos" | "contatos" | "parametros";
const ROTULO: Record<Aba, string> = { tipos: "Tipos de fornecedor", contatos: "Tipos de contato", parametros: "Parâmetros de compras" };
/** Data-base usada para calcular os vencimentos das notas de entrada. */
const DUE_BASE_LABEL: Record<string, string> = { EMISSAO: "Data de emissão", ENTRADA: "Data de entrada", DIGITACAO: "Data de digitação" };

interface Props {
  types: SupplierTypeDTO[];
  contactTypes: ContactTypeDTO[];
  /** Recarrega tipos e tipos de contato na casca depois de uma gravação. */
  onMudou: () => Promise<void>;
  onFechar: () => void;
}

/** Cadastros de apoio e parâmetros: não dependem do fornecedor aberto. */
export function ConfiguracoesFornecedor({ types, contactTypes, onMudou, onFechar }: Props): JSX.Element {
  const [aba, setAba] = useState<Aba>("tipos");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [typeForm, setTypeForm] = useState<SupplierTypeDTO>({ description: "", kind: "NORMAL" });
  const [typeEdit, setTypeEdit] = useState<number | null>(null);
  const [contactTypeForm, setContactTypeForm] = useState<ContactTypeDTO>({ description: "" });
  const [params, setParams] = useState<SupplierParametersDTO>({ enterprise_code: 0 });
  const [empresa, setEmpresa] = useState("");
  const setP = <K extends keyof SupplierParametersDTO>(k: K, v: SupplierParametersDTO[K]) => setParams((p) => ({ ...p, [k]: v }));

  useEffect(() => { void defaultEnterprise().then((e) => { if (e) setEmpresa(e.label); }); }, []);

  async function executar(fn: () => Promise<string>) {
    setBusy(true); setFeedback(null);
    try { setFeedback({ type: "success", message: await fn() }); }
    catch (e) { setFeedback({ type: "error", message: errMessage(e) }); }
    finally { setBusy(false); }
  }

  async function carregarParams() {
    setBusy(true); setFeedback(null);
    try { setParams(await getParameters()); }
    catch { setFeedback({ type: "info", message: "Esta empresa ainda não tem parâmetros; preencha e salve para criá-los." }); setParams({ enterprise_code: 0, document_alert_days: 30 }); }
    finally { setBusy(false); }
  }

  const check = (k: keyof SupplierParametersDTO, rotulo: string) => (
    <div className="erp-field erp-c4"><label className="erp-label">{rotulo}</label><label className="erp-check"><input type="checkbox" checked={!!params[k]} onChange={(e) => setP(k, e.target.checked as never)} /><span>{params[k] ? "Sim" : "Não"}</span></label></div>
  );

  return (
    <div className="erp-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="sup-cfg" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onFechar(); }}>
      <div className="erp-modal" style={{ width: "min(900px, 96vw)", maxHeight: "88vh", display: "flex", flexDirection: "column" }}>
        <div className="erp-modal-head"><div><strong id="sup-cfg">Configurações do cadastro de fornecedor</strong>
          <div className="erp-field-hint">Valem para todos os fornecedores da empresa.</div></div>
          <button className="erp-btn erp-btn-sm" onClick={onFechar} disabled={busy}>Fechar</button></div>
        <div className="erp-tabs">
          {(Object.keys(ROTULO) as Aba[]).map((t) => <button key={t} className={`erp-tab${aba === t ? " active" : ""}`} onClick={() => { setAba(t); setFeedback(null); if (t === "parametros") void carregarParams(); }}>{ROTULO[t]}</button>)}
        </div>
        <div className="erp-modal-body" style={{ overflow: "auto" }}>
          {feedback && <div className={`erp-feedback ${feedback.type}`}>{feedback.message}</div>}

          {aba === "tipos" && (<>
            <div className="erp-fieldset"><div className="erp-fieldset-head">{typeEdit !== null ? `Editando o tipo ${typeEdit}` : "Novo tipo de fornecedor"}</div><div className="erp-fieldset-body">
              <div className="erp-field erp-c6"><label className="erp-label erp-req">Descrição</label><input className="erp-input" value={typeForm.description} onChange={(e) => setTypeForm((p) => ({ ...p, description: e.target.value }))} /></div>
              <div className="erp-field erp-c3"><label className="erp-label">Natureza</label><select className="erp-input" value={typeForm.kind} onChange={(e) => setTypeForm((p) => ({ ...p, kind: e.target.value as SupplierKind }))}>{SUPPLIER_KINDS.map((k) => <option key={k} value={k}>{enumLabel(k)}</option>)}</select></div>
              <div className="erp-field erp-c3" style={{ justifyContent: "flex-end" }}>
                <button className="erp-btn erp-btn-primary" disabled={busy} onClick={() => {
                  if (!typeForm.description.trim()) { setFeedback({ type: "error", message: "Informe a descrição do tipo de fornecedor." }); return; }
                  void executar(async () => {
                    if (typeEdit !== null) await updateSupplierType({ ...typeForm, code: typeEdit }); else await createSupplierType(typeForm);
                    const msg = typeEdit !== null ? "Tipo de fornecedor atualizado." : "Tipo de fornecedor cadastrado.";
                    setTypeForm({ description: "", kind: "NORMAL" }); setTypeEdit(null); await onMudou();
                    return msg;
                  });
                }}>{typeEdit !== null ? "Atualizar" : "Cadastrar"}</button>
              </div>
              <div className="erp-field erp-c12"><span className="erp-field-hint">Transportadora e redespacho dispensam a inscrição estadual do fornecedor.</span></div>
            </div></div>
            <div className="erp-grid-wrap"><table className="erp-grid"><thead><tr><th className="num">Código</th><th>Descrição</th><th>Natureza</th><th style={{ width: 90 }} /></tr></thead><tbody>
              {types.length === 0 && <tr><td colSpan={4} className="erp-grid-empty">Nenhum tipo cadastrado.</td></tr>}
              {types.map((t) => <tr key={t.code}><td className="num" style={{ fontWeight: 600 }}>{t.code}</td><td>{t.description}</td><td><span className="erp-badge draft">{enumLabel(t.kind)}</span></td>
                <td><button className="erp-btn erp-btn-sm" onClick={() => { setTypeForm({ ...t }); setTypeEdit(t.code ?? null); }}>Editar</button></td></tr>)}
            </tbody></table></div>
          </>)}

          {aba === "contatos" && (<>
            <div className="erp-fieldset"><div className="erp-fieldset-head">Novo tipo de contato</div><div className="erp-fieldset-body">
              <div className="erp-field erp-c9"><label className="erp-label erp-req">Descrição</label><input className="erp-input" value={contactTypeForm.description} onChange={(e) => setContactTypeForm({ description: e.target.value })} /></div>
              <div className="erp-field erp-c3" style={{ justifyContent: "flex-end" }}>
                <button className="erp-btn erp-btn-primary" disabled={busy} onClick={() => {
                  if (!contactTypeForm.description.trim()) { setFeedback({ type: "error", message: "Informe a descrição do tipo de contato." }); return; }
                  void executar(async () => { await createContactType(contactTypeForm); setContactTypeForm({ description: "" }); await onMudou(); return "Tipo de contato cadastrado."; });
                }}>Cadastrar</button>
              </div>
            </div></div>
            <div className="erp-grid-wrap"><table className="erp-grid"><thead><tr><th className="num">Código</th><th>Descrição</th></tr></thead><tbody>
              {contactTypes.length === 0 && <tr><td colSpan={2} className="erp-grid-empty">Nenhum tipo de contato cadastrado.</td></tr>}
              {contactTypes.map((c) => <tr key={c.code}><td className="num" style={{ fontWeight: 600 }}>{c.code}</td><td>{c.description}</td></tr>)}
            </tbody></table></div>
          </>)}

          {aba === "parametros" && (
            <div className="erp-fieldset"><div className="erp-fieldset-head">Parâmetros de compras {empresa ? `— ${empresa}` : "da empresa"}</div><div className="erp-fieldset-body">
              <div className="erp-field erp-c4"><label className="erp-label">Aviso de documento a vencer (dias antes)</label>
                <input className="erp-input num" type="number" min={0} max={365} value={params.document_alert_days ?? 30} onChange={(e) => setP("document_alert_days", e.target.value === "" ? undefined : Number(e.target.value))} />
              </div>
              <div className="erp-field erp-c4"><label className="erp-label">Conta financeira padrão</label><input className="erp-input num" type="number" value={params.default_financial_account ?? ""} onChange={(e) => setP("default_financial_account", (e.target.value ? Number(e.target.value) : undefined) as never)} /></div>
              <div className="erp-field erp-c4"><label className="erp-label">Data-base dos vencimentos</label>
                <select className="erp-input" value={params.default_due_base_date ?? ""} onChange={(e) => setP("default_due_base_date", e.target.value || undefined)}>
                  <option value="">Não definida</option>
                  {Object.entries(DUE_BASE_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select></div>
              <div className="erp-field erp-c4"><label className="erp-label">Tipo de fornecedor para comprar</label><LookupField value={params.purchase_supplier_type_id ?? undefined} loader={loadSupplierTypesById} entityLabel="tipo de fornecedor" placeholder="Selecionar" allowManualCode={false} onChange={(c) => setP("purchase_supplier_type_id", (c ? Number(c) : undefined) as never)} /></div>
              <div className="erp-field erp-c4"><label className="erp-label">Fornecedor genérico da NF-e</label><input className="erp-input num" type="number" value={params.generic_supplier_code ?? ""} onChange={(e) => setP("generic_supplier_code", (e.target.value ? Number(e.target.value) : undefined) as never)} /></div>
              <div className="erp-field erp-c4" />
              {check("unique_item_code_per_supplier", "Código do item único por fornecedor")}
              {check("requires_financial_account", "Exigir conta financeira")}
              {check("homologation_default", "Fornecedor novo já homologado")}
              {check("copy_obs_to_purchase_order", "Copiar observação para o pedido de compra")}
              {check("copy_obs_to_entry_invoice", "Copiar observação para a NF de entrada")}
              {check("use_stock_uom", "Usar a unidade de estoque")}
              <div className="erp-field erp-c12"><button className="erp-btn erp-btn-primary" disabled={busy} onClick={() => void executar(async () => { setParams(await updateParameters({ ...params, document_alert_days: params.document_alert_days ?? 30 })); return "Parâmetros salvos."; })}>Salvar parâmetros</button></div>
            </div></div>
          )}
        </div>
      </div>
    </div>
  );
}

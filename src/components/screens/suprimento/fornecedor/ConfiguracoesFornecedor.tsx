import { useEffect, useState } from "react";
import {
  type SupplierTypeDTO, type ContactTypeDTO, type SupplierParametersDTO, type SupplierKind, SUPPLIER_KINDS,
  createSupplierType, updateSupplierType, createContactType, getParameters, updateParameters,
} from "@/services/supplierService";
import { errMessage } from "@/services/fiscalShared";
import { enumLabel } from "@/utils/enumLabels";
import { LookupField } from "@/components/ui/LookupField";
import { loadChartOfAccountsByCode, defaultEnterprise } from "@/services/lookups";
import type { Feedback } from "./contexto";

type Aba = "tipos" | "contatos" | "parametros";
const ROTULO: Record<Aba, string> = { tipos: "Tipos de fornecedor", contatos: "Tipos de contato", parametros: "Parâmetros de compras" };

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
              <div className="erp-field erp-c8"><label className="erp-label">Conta financeira padrão</label>
                <LookupField value={params.default_financial_account || undefined} loader={loadChartOfAccountsByCode} entityLabel="conta do plano de contas" placeholder="Nenhuma" allowManualCode={false} onChange={(c) => setP("default_financial_account", c ? String(c) : undefined)} />
              </div>
              <div className="erp-field erp-c12"><span className="erp-field-hint">O aviso de documento a vencer lembra os certificados e licenças do fornecedor que estão para vencer. A conta financeira padrão vai para o pedido de compra e para a nota de entrada do fornecedor que não tem conta própria no vínculo com a empresa (aba Compras).</span></div>
              <div className="erp-field erp-c12"><button className="erp-btn erp-btn-primary" disabled={busy} onClick={() => void executar(async () => { setParams(await updateParameters({ ...params, document_alert_days: params.document_alert_days ?? 30 })); return "Parâmetros salvos."; })}>Salvar parâmetros</button></div>
            </div></div>
          )}
        </div>
      </div>
    </div>
  );
}

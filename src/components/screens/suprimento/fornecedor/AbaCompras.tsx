import { useCallback, useEffect, useState } from "react";
import {
  type FreightType, type EnterpriseLinkDTO, FREIGHT_TYPES,
  addDueDate, listEnterprises, addEnterprise,
} from "@/services/supplierService";
import { parseStr } from "@/services/fiscalShared";
import { LookupField } from "@/components/ui/LookupField";
import { EntityName } from "@/components/ui/EntityName";
import { loadEstablishments, loadInvoiceTypesById, loadPurchasePriceTables, loadPaymentConditionsById, loadChartOfAccountsByCode } from "@/services/lookups";
import { linhas, rotulo, type AbaProps } from "./contexto";

const VENC_VAZIO = { description: "", payment_condition_id: undefined as number | undefined, payment_type: "MENSAL", subsequent_month: false, receipt_start_time: "", receipt_end_time: "", avg_unload_minutes: "" };
const EMP_VAZIA = { enterprise_code: undefined as number | undefined, financial_account: "", ipi: false, default_invoice_type_id: undefined as number | undefined, purchase_price_table_id: undefined as number | undefined };

/** O que o comprador e o recebimento usam: condição, frete, vencimentos, janela de doca e vínculo por empresa. */
export function AbaCompras({ form, setF, detail, busy, run }: AbaProps): JSX.Element {
  const [venc, setVenc] = useState(VENC_VAZIO);
  const [emp, setEmp] = useState(EMP_VAZIA);
  const [empresas, setEmpresas] = useState<EnterpriseLinkDTO[]>([]);
  const code = form.code;
  const recarregarEmpresas = useCallback(async () => { if (code) setEmpresas(await listEnterprises(code).catch(() => [])); }, [code]);
  useEffect(() => { void recarregarEmpresas(); }, [recarregarEmpresas]);

  return (<>
    <div className="erp-fieldset">
      <div className="erp-fieldset-head">Condições de compra</div>
      <div className="erp-fieldset-body">
        <div className="erp-field erp-c5"><label className="erp-label">Condição de pagamento</label>
          <LookupField value={form.payment_condition_id} loader={loadPaymentConditionsById} entityLabel="condição de pagamento" placeholder="Negociada em cada pedido" allowManualCode={false} onChange={(c) => setF("payment_condition_id", c ? Number(c) : undefined)} />
          <span className="erp-field-hint">Sugerida no pedido de compra; o comprador pode mudar em cada pedido.</span>
        </div>
        <div className="erp-field erp-c3"><label className="erp-label">Frete</label><select className="erp-input" value={form.freight_type} onChange={(e) => setF("freight_type", e.target.value as FreightType)}>{FREIGHT_TYPES.map((x) => <option key={x} value={x}>{rotulo(x)}</option>)}</select></div>
        <div className="erp-field erp-c4"><label className="erp-label">Homologação</label>
          <label className="erp-check"><input type="checkbox" checked={!!form.homologated} onChange={(e) => setF("homologated", e.target.checked)} /><span>Fornecedor homologado</span></label>
        </div>
        <div className="erp-field erp-c12"><span className="erp-field-hint">Estes campos são gravados com o botão Salvar da barra.</span></div>
      </div>
    </div>

    <div className="erp-fieldset">
      <div className="erp-fieldset-head">Vencimentos e janela de recebimento</div>
      <div className="erp-fieldset-body">
        <div className="erp-field erp-c4"><label className="erp-label">Descrição</label><input className="erp-input" value={venc.description} onChange={(e) => setVenc((p) => ({ ...p, description: e.target.value }))} /></div>
        <div className="erp-field erp-c4"><label className="erp-label">Condição de pagamento</label><LookupField value={venc.payment_condition_id} loader={loadPaymentConditionsById} entityLabel="condição de pagamento" placeholder="Selecionar" allowManualCode={false} onChange={(c) => setVenc((p) => ({ ...p, payment_condition_id: c ? Number(c) : undefined }))} /></div>
        <div className="erp-field erp-c4"><label className="erp-label">Recebe a partir de</label><input className="erp-input" type="time" value={venc.receipt_start_time} onChange={(e) => setVenc((p) => ({ ...p, receipt_start_time: e.target.value }))} /></div>
        <div className="erp-field erp-c4"><label className="erp-label">Recebe até</label><input className="erp-input" type="time" value={venc.receipt_end_time} onChange={(e) => setVenc((p) => ({ ...p, receipt_end_time: e.target.value }))} /></div>
        <div className="erp-field erp-c4"><label className="erp-label">Descarga (min)</label><input className="erp-input num" type="number" min={0} value={venc.avg_unload_minutes} onChange={(e) => setVenc((p) => ({ ...p, avg_unload_minutes: e.target.value }))} /></div>
        <div className="erp-field erp-c8"><span className="erp-field-hint">A condição de pagamento do primeiro vencimento é sugerida no pedido quando o fornecedor não tem uma. A janela avisa no Aviso de Recebimento (VAVR0200) quando a chegada é agendada fora dela ou quando a descarga passa do horário.</span></div>
        <div className="erp-field erp-c4" style={{ justifyContent: "flex-end" }}>
          <button className="erp-btn erp-btn-primary" disabled={busy} onClick={() => void run(async () => {
            if (venc.receipt_start_time && venc.receipt_end_time && venc.receipt_start_time >= venc.receipt_end_time) throw new Error("O horário final da janela de recebimento tem de ser depois do inicial.");
            await addDueDate({
              supplier_code: code!, description: venc.description, ranking: 1, payment_condition_id: venc.payment_condition_id,
              payment_type: venc.payment_type, subsequent_month: venc.subsequent_month,
              receipt_start_time: venc.receipt_start_time || undefined, receipt_end_time: venc.receipt_end_time || undefined,
              avg_unload_minutes: Number(venc.avg_unload_minutes) || undefined,
            });
            setVenc(VENC_VAZIO);
          }, "Vencimento salvo.")}>+ Vencimento</button>
        </div>
      </div>
    </div>
    <div className="erp-grid-wrap"><table className="erp-grid"><thead><tr><th>Descrição</th><th>Condição de pagamento</th><th>Janela de recebimento</th><th className="num">Descarga</th></tr></thead><tbody>
      {linhas(detail, "due_dates").length === 0 && <tr><td colSpan={4} className="erp-grid-empty">Nenhum vencimento.</td></tr>}
      {linhas(detail, "due_dates").map((d, i) => {
        const de = parseStr(d, "receipt_start_time"), ate = parseStr(d, "receipt_end_time");
        const cond = Number(d.payment_condition_id ?? d.PaymentConditionID) || 0, descarga = Number(d.avg_unload_minutes ?? d.AvgUnloadMinutes) || 0;
        return <tr key={i}><td>{parseStr(d, "description", "Description") || "—"}</td><td>{cond ? <EntityName code={cond} loader={loadPaymentConditionsById} /> : "—"}</td><td>{de || ate ? `${de.slice(0, 5) || "—"} às ${ate.slice(0, 5) || "—"}` : "—"}</td><td className="num">{descarga ? `${descarga} min` : "—"}</td></tr>;
      })}
    </tbody></table></div>

    <div className="erp-fieldset">
      <div className="erp-fieldset-head">Por empresa (estabelecimento)</div>
      <div className="erp-fieldset-body">
        <div className="erp-field erp-c4"><label className="erp-label">Estabelecimento</label><LookupField value={emp.enterprise_code} loader={loadEstablishments} entityLabel="estabelecimento" placeholder="Selecionar" onChange={(c) => setEmp((p) => ({ ...p, enterprise_code: c ? Number(c) : undefined }))} /></div>
        <div className="erp-field erp-c3"><label className="erp-label">Conta financeira</label><LookupField value={emp.financial_account || undefined} loader={loadChartOfAccountsByCode} entityLabel="conta do plano de contas" placeholder="A padrão da empresa" allowManualCode={false} onChange={(c) => setEmp((p) => ({ ...p, financial_account: c ? String(c) : "" }))} /></div>
        <div className="erp-field erp-c2"><label className="erp-label">Tipo de nota</label><LookupField value={emp.default_invoice_type_id} loader={loadInvoiceTypesById} entityLabel="tipo de nota" placeholder="Selecionar" allowManualCode={false} onChange={(c) => setEmp((p) => ({ ...p, default_invoice_type_id: c ? Number(c) : undefined }))} /></div>
        <div className="erp-field erp-c2"><label className="erp-label">Tabela de preço de compra</label><LookupField value={emp.purchase_price_table_id} loader={loadPurchasePriceTables} entityLabel="tabela de preço de compra" placeholder="Selecionar" onChange={(c) => setEmp((p) => ({ ...p, purchase_price_table_id: c ? Number(c) : undefined }))} /></div>
        <div className="erp-field erp-c1"><label className="erp-label">IPI</label><label className="erp-check"><input type="checkbox" checked={emp.ipi} onChange={(e) => setEmp((p) => ({ ...p, ipi: e.target.checked }))} /></label></div>
        <div className="erp-field erp-c12">
          <button className="erp-btn erp-btn-primary" disabled={busy || !emp.enterprise_code} onClick={() => void run(async () => {
            await addEnterprise({ supplier_code: code!, enterprise_code: Number(emp.enterprise_code), financial_account: emp.financial_account || undefined, ipi: emp.ipi, default_invoice_type_id: emp.default_invoice_type_id, purchase_price_table_id: emp.purchase_price_table_id });
            setEmp(EMP_VAZIA); await recarregarEmpresas();
          }, "Vínculo com a empresa salvo.")}>+ Vincular empresa</button>
        </div>
      </div>
    </div>
    <div className="erp-grid-wrap"><table className="erp-grid"><thead><tr><th>Estabelecimento</th><th>Conta financeira</th><th>IPI</th><th>Tipo de nota</th><th>Tabela de preço</th></tr></thead><tbody>
      {empresas.length === 0 && <tr><td colSpan={5} className="erp-grid-empty">Nenhum vínculo.</td></tr>}
      {empresas.map((e, i) => <tr key={e.id ?? i}><td><EntityName code={e.enterprise_code} loader={loadEstablishments} /></td><td>{e.financial_account ? <EntityName code={e.financial_account} loader={loadChartOfAccountsByCode} showCode={false} /> : "a padrão da empresa"}</td><td>{e.ipi ? "Sim" : "Não"}</td><td>{e.default_invoice_type_id ? <EntityName code={e.default_invoice_type_id} loader={loadInvoiceTypesById} showCode={false} /> : "—"}</td><td>{e.purchase_price_table_id ? <EntityName code={e.purchase_price_table_id} loader={loadPurchasePriceTables} /> : "—"}</td></tr>)}
    </tbody></table></div>
  </>);
}

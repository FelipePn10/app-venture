import { useState } from "react";
import { addAddress } from "@/services/supplierService";
import { parseStr, type Obj } from "@/services/fiscalShared";
import { linhas, type AbaProps } from "./contexto";

const TIPOS = [
  { valor: "COMERCIAL", rotulo: "Comercial" }, { valor: "COBRANCA", rotulo: "Cobrança" },
  { valor: "ENTREGA", rotulo: "Coleta / entrega" }, { valor: "OUTRO", rotulo: "Outro" },
];
const rotuloTipo = (v: string) => TIPOS.find((x) => x.valor === v)?.rotulo ?? (v || "—");

const vazio = () => ({ address_type: "COMERCIAL", zip_code: "", street: "", number: "", complement: "", neighborhood: "", city: "", uf: "", country: "Brasil", is_default: true });

/** Endereços do fornecedor. A UF do principal é a que a nota de entrada usa. */
export function AbaEnderecos({ form, detail, busy, run }: AbaProps): JSX.Element {
  const [e, setE] = useState(vazio);
  const set = (k: keyof ReturnType<typeof vazio>, v: string | boolean) => setE((p) => ({ ...p, [k]: v }));
  const enderecos = linhas(detail, "addresses");
  return (<>
    <div className="erp-fieldset"><div className="erp-fieldset-head">Novo endereço</div><div className="erp-fieldset-body">
      <div className="erp-field erp-c3"><label className="erp-label">Tipo</label><select className="erp-input" value={e.address_type} onChange={(x) => set("address_type", x.target.value)}>{TIPOS.map((t) => <option key={t.valor} value={t.valor}>{t.rotulo}</option>)}</select></div>
      <div className="erp-field erp-c2"><label className="erp-label">CEP</label><input className="erp-input" value={e.zip_code} onChange={(x) => set("zip_code", x.target.value)} /></div>
      <div className="erp-field erp-c5"><label className="erp-label">Logradouro</label><input className="erp-input" value={e.street} onChange={(x) => set("street", x.target.value)} /></div>
      <div className="erp-field erp-c2"><label className="erp-label">Número</label><input className="erp-input" value={e.number} onChange={(x) => set("number", x.target.value)} /></div>
      <div className="erp-field erp-c3"><label className="erp-label">Complemento</label><input className="erp-input" value={e.complement} onChange={(x) => set("complement", x.target.value)} /></div>
      <div className="erp-field erp-c3"><label className="erp-label">Bairro</label><input className="erp-input" value={e.neighborhood} onChange={(x) => set("neighborhood", x.target.value)} /></div>
      <div className="erp-field erp-c3"><label className="erp-label">Cidade</label><input className="erp-input" value={e.city} onChange={(x) => set("city", x.target.value)} /></div>
      <div className="erp-field erp-c1"><label className="erp-label">UF</label><input className="erp-input" maxLength={2} value={e.uf} onChange={(x) => set("uf", x.target.value.toUpperCase())} /></div>
      <div className="erp-field erp-c2"><label className="erp-label">País</label><input className="erp-input" value={e.country} onChange={(x) => set("country", x.target.value)} /></div>
      <div className="erp-field erp-c4"><label className="erp-label">Principal</label><label className="erp-check"><input type="checkbox" checked={e.is_default} onChange={(x) => set("is_default", x.target.checked)} /><span>Principal deste tipo</span></label></div>
      <div className="erp-field erp-c8" style={{ justifyContent: "flex-end", alignItems: "flex-start" }}>
        <button className="erp-btn erp-btn-primary" disabled={busy} onClick={() => void run(async () => {
          await addAddress({ supplier_code: form.code!, ...e });
          setE(vazio());
        }, "Endereço salvo.")}>Salvar endereço</button>
      </div>
    </div></div>
    <div className="erp-grid-wrap"><table className="erp-grid"><thead><tr><th>Tipo</th><th>Endereço</th><th>Bairro</th><th>Cidade</th><th>UF</th><th>CEP</th><th>Principal</th></tr></thead><tbody>
      {enderecos.length === 0 && <tr><td colSpan={7} className="erp-grid-empty">Nenhum endereço. Sem endereço a nota de entrada não sabe a UF do fornecedor.</td></tr>}
      {enderecos.map((a: Obj, i) => <tr key={i}>
        <td>{rotuloTipo(parseStr(a, "address_type", "AddressType"))}</td>
        <td>{[parseStr(a, "street", "Street"), parseStr(a, "number", "Number"), parseStr(a, "complement", "Complement")].filter(Boolean).join(", ") || "—"}</td>
        <td>{parseStr(a, "neighborhood", "Neighborhood") || "—"}</td>
        <td>{parseStr(a, "city", "City") || "—"}</td><td>{parseStr(a, "uf", "UF") || "—"}</td><td>{parseStr(a, "zip_code", "ZipCode") || "—"}</td>
        <td>{(a.is_default ?? a.IsDefault) ? <span className="erp-badge ok">Principal</span> : "—"}</td>
      </tr>)}
    </tbody></table></div>
  </>);
}

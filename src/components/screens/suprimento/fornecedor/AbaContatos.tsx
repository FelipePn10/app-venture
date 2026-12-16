import { useState } from "react";
import {
  type ContactTypeDTO, addPhone, addEmail, addContact, addContactPhone, addContactEmail,
} from "@/services/supplierService";
import { parseStr, parseNum, type Obj } from "@/services/fiscalShared";
import { linhas, type AbaProps } from "./contexto";

interface Props extends AbaProps {
  contactTypes: ContactTypeDTO[];
}

const CONTATO_VAZIO = { name: "", position: "", department: "", purchase_order_tag: "", contact_type_id: "", phone: "", email: "" };

/**
 * Contatos do fornecedor. Telefones e e-mails gravados direto no fornecedor
 * (sem pessoa) aparecem como o contato "Geral" — é para o e-mail geral que o
 * pedido de compra vai quando nenhum contato tem a etiqueta do pedido.
 */
export function AbaContatos({ form, detail, busy, run, contactTypes }: Props): JSX.Element {
  const [fone, setFone] = useState("");
  const [mail, setMail] = useState("");
  const [c, setC] = useState(CONTATO_VAZIO);
  const fones = linhas(detail, "phones");
  const emails = linhas(detail, "emails");
  const contatos = linhas(detail, "contacts");
  const code = form.code!;

  return (<>
    <div className="erp-fieldset"><div className="erp-fieldset-head">Geral (telefone e e-mail da empresa)</div><div className="erp-fieldset-body">
      <div className="erp-field erp-c4"><label className="erp-label">Telefone</label><input className="erp-input" value={fone} onChange={(e) => setFone(e.target.value)} /></div>
      <div className="erp-field erp-c2" style={{ justifyContent: "flex-end" }}><button className="erp-btn" disabled={busy || !fone.trim()} onClick={() => void run(async () => { await addPhone({ supplier_code: code, number: fone.trim(), ranking: fones.length + 1 }); setFone(""); }, "Telefone salvo.")}>+ Telefone</button></div>
      <div className="erp-field erp-c4"><label className="erp-label">E-mail</label><input className="erp-input" type="email" value={mail} onChange={(e) => setMail(e.target.value)} /></div>
      <div className="erp-field erp-c2" style={{ justifyContent: "flex-end" }}><button className="erp-btn" disabled={busy || !mail.trim()} onClick={() => void run(async () => { await addEmail({ supplier_code: code, email: mail.trim(), ranking: emails.length + 1 }); setMail(""); }, "E-mail salvo.")}>+ E-mail</button></div>
    </div></div>

    <div className="erp-fieldset"><div className="erp-fieldset-head">Nova pessoa de contato</div><div className="erp-fieldset-body">
      <div className="erp-field erp-c4"><label className="erp-label erp-req">Nome</label><input className="erp-input" value={c.name} onChange={(e) => setC((p) => ({ ...p, name: e.target.value }))} /></div>
      <div className="erp-field erp-c3"><label className="erp-label">Cargo</label><input className="erp-input" value={c.position} onChange={(e) => setC((p) => ({ ...p, position: e.target.value }))} /></div>
      <div className="erp-field erp-c3"><label className="erp-label">Tipo de contato</label>
        <select className="erp-input" value={c.contact_type_id} onChange={(e) => setC((p) => ({ ...p, contact_type_id: e.target.value }))}>
          <option value="">Não classificado</option>
          {contactTypes.map((t) => <option key={t.id} value={String(t.id)}>{t.description}</option>)}
        </select></div>
      <div className="erp-field erp-c2"><label className="erp-label">Departamento</label><input className="erp-input" value={c.department} onChange={(e) => setC((p) => ({ ...p, department: e.target.value }))} /></div>
      <div className="erp-field erp-c3"><label className="erp-label">Telefone</label><input className="erp-input" value={c.phone} onChange={(e) => setC((p) => ({ ...p, phone: e.target.value }))} /></div>
      <div className="erp-field erp-c4"><label className="erp-label">E-mail</label><input className="erp-input" type="email" value={c.email} onChange={(e) => setC((p) => ({ ...p, email: e.target.value }))} /></div>
      <div className="erp-field erp-c3"><label className="erp-label">Etiqueta do pedido de compra</label><input className="erp-input" value={c.purchase_order_tag} onChange={(e) => setC((p) => ({ ...p, purchase_order_tag: e.target.value }))} /></div>
      <div className="erp-field erp-c2" style={{ justifyContent: "flex-end" }}>
        <button className="erp-btn erp-btn-primary" disabled={busy || !c.name.trim()} onClick={() => void run(async () => {
          const criado = await addContact({
            supplier_code: code, name: c.name.trim(), position: c.position || undefined, department: c.department || undefined,
            purchase_order_tag: c.purchase_order_tag || undefined, contact_type_id: c.contact_type_id ? Number(c.contact_type_id) : undefined,
            ranking: contatos.length,
          });
          const id = parseNum(criado, "id", "ID");
          if (id) {
            if (c.phone.trim()) await addContactPhone(id, c.phone.trim());
            if (c.email.trim()) await addContactEmail(id, c.email.trim());
          }
          setC(CONTATO_VAZIO);
        }, "Contato salvo.")}>+ Contato</button>
      </div>
    </div></div>

    <div className="erp-grid-wrap"><table className="erp-grid"><thead><tr><th>Nome</th><th>Cargo / departamento</th><th>Tipo</th><th>Telefone e e-mail</th><th>Etiqueta do pedido</th></tr></thead><tbody>
      {(fones.length > 0 || emails.length > 0) && (
        <tr>
          <td style={{ fontWeight: 600 }}>Geral</td><td>—</td><td>Empresa</td>
          <td>
            {fones.map((f, n) => <div key={`f${n}`}>{parseStr(f, "number", "Number")}</div>)}
            {emails.map((m, n) => <div key={`m${n}`} style={{ color: "var(--v-text-3)" }}>{parseStr(m, "email", "Email")}</div>)}
          </td><td>—</td>
        </tr>
      )}
      {contatos.length === 0 && fones.length === 0 && emails.length === 0 && <tr><td colSpan={5} className="erp-grid-empty">Nenhum contato. Sem e-mail o pedido de compra não tem para onde ir.</td></tr>}
      {contatos.map((p: Obj, i) => {
        const tipo = parseNum(p, "contact_type_id", "ContactTypeID");
        const pf = Array.isArray(p.phones) ? (p.phones as Obj[]) : [];
        const pm = Array.isArray(p.emails) ? (p.emails as Obj[]) : [];
        return <tr key={i}>
          <td style={{ fontWeight: 600 }}>{parseStr(p, "name", "Name")}</td>
          <td>{[parseStr(p, "position", "Position"), parseStr(p, "department", "Department")].filter(Boolean).join(" · ") || "—"}</td>
          <td>{contactTypes.find((t) => t.id === tipo)?.description ?? "—"}</td>
          <td>
            {pf.map((f, n) => <div key={`f${n}`}>{parseStr(f, "value", "Value")}</div>)}
            {pm.map((m, n) => <div key={`m${n}`} style={{ color: "var(--v-text-3)" }}>{parseStr(m, "value", "Value")}</div>)}
            {pf.length === 0 && pm.length === 0 && "—"}
          </td>
          <td>{parseStr(p, "purchase_order_tag", "PurchaseOrderTag") || "—"}</td>
        </tr>;
      })}
    </tbody></table></div>
  </>);
}

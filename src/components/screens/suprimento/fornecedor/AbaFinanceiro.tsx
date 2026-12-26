import { limparDocumento } from "@/utils/validation";
import { useCallback, useEffect, useState } from "react";
import {
  type SupplierBankAccountDTO, listBankAccounts, saveBankAccount, deactivateBankAccount, confirmBankAccount,
} from "@/services/supplierService";
import { useAcessoStore } from "@/store/acessoStore";
import { useAuthStore } from "@/store/authStore";
import { confirmar } from "@/components/ui/dialogos";
import { FORMAS_PAGAMENTO, TIPOS_CHAVE_PIX, TIPOS_CONTA, validarPix, validarTitular, mascararDocumento } from "./formato";
import type { AbaProps } from "./contexto";

const VAZIA: SupplierBankAccountDTO = { is_default: true, account_type: "CORRENTE" };
const t = (v?: string) => (v && v.trim() ? v.trim() : undefined);

function descreverConta(c: SupplierBankAccountDTO): string {
  const partes: string[] = [];
  if (c.bank_code) partes.push(`Banco ${c.bank_code} · ag. ${c.agency ?? ""}${c.agency_digit ? `-${c.agency_digit}` : ""} · conta ${c.account ?? ""}${c.account_digit ? `-${c.account_digit}` : ""}`);
  if (c.pix_key) partes.push(`PIX ${TIPOS_CHAVE_PIX.find((x) => x.valor === c.pix_key_type)?.rotulo ?? c.pix_key_type}: ${c.pix_key}`);
  return partes.join(" — ");
}

/** Como o fornecedor recebe: forma padrão do título e as contas/chaves PIX. */
export function AbaFinanceiro({ form, setF, busy, run, setFeedback }: AbaProps): JSX.Element {
  const [contas, setContas] = useState<SupplierBankAccountDTO[]>([]);
  const [c, setC] = useState<SupplierBankAccountDTO>(VAZIA);
  const code = form.code;
  const recarregar = useCallback(async () => { if (code) setContas(await listBankAccounts(code).catch(() => [])); }, [code]);
  useEffect(() => { void recarregar(); }, [recarregar]);
  const set = <K extends keyof SupplierBankAccountDTO>(k: K, v: SupplierBankAccountDTO[K]) => setC((p) => ({ ...p, [k]: v }));
  const precisaConta = form.default_payment_method === "PIX" || form.default_payment_method === "TRANSFERENCIA";
  // Dupla confirmação: quem libera o pagamento na conta é o Financeiro
  // (aprovar), e nunca quem a incluiu ou alterou — o servidor confere.
  const isAdmin = useAuthStore((s) => s.user?.role?.toUpperCase() === "ADMIN");
  const acesso = useAcessoStore((s) => s.acesso);
  const confirma = !acesso?.restrito || isAdmin || acesso.permissoes.some((p) => p.modulo === "financeiro" && p.acao === "APROVAR");
  const pendentes = contas.filter((x) => x.awaiting_confirmation).length;

  function gravar() {
    const temConta = !!(t(c.bank_code) || t(c.agency) || t(c.account));
    if (!temConta && !t(c.pix_key)) { setFeedback({ type: "error", message: "Informe a conta ou a chave PIX do fornecedor." }); return; }
    if (t(c.pix_key)) {
      const erro = validarPix(c.pix_key_type ?? "", c.pix_key ?? "");
      if (erro) { setFeedback({ type: "error", message: erro }); return; }
    }
    const erroTitular = validarTitular(c.holder_name ?? "", c.holder_document ?? "");
    if (erroTitular) { setFeedback({ type: "error", message: erroTitular }); return; }
    // A confirmação é do servidor (dupla confirmação): não vai no corpo.
    const dados: SupplierBankAccountDTO = { ...c };
    delete dados.awaiting_confirmation; delete dados.changed_at; delete dados.confirmed_at;
    void run(async () => {
      await saveBankAccount({
        ...dados, supplier_code: code, bank_code: t(c.bank_code), agency: t(c.agency), agency_digit: t(c.agency_digit),
        account: t(c.account), account_digit: t(c.account_digit), account_type: temConta ? c.account_type : undefined,
        holder_name: t(c.holder_name), holder_document: t(c.holder_document) ? limparDocumento(c.holder_document!) : undefined,
        pix_key_type: t(c.pix_key) ? c.pix_key_type : undefined, pix_key: t(c.pix_key),
      });
      setC(VAZIA); await recarregar();
    }, c.id ? "Conta atualizada." : "Conta cadastrada.");
  }

  function confirmarConta(conta: SupplierBankAccountDTO) {
    void run(async () => { await confirmBankAccount(conta.id!); await recarregar(); }, "Conta confirmada: os pagamentos já podem sair nela.");
  }

  async function inativar(conta: SupplierBankAccountDTO) {
    if (!conta.id) return;
    if (!(await confirmar({ titulo: "Inativar conta", assunto: descreverConta(conta), mensagem: "A conta deixa de ser usada nos pagamentos ao fornecedor. O histórico continua.", rotulo: "Inativar", tom: "perigo" }))) return;
    void run(async () => { await deactivateBankAccount(conta.id!); await recarregar(); }, "Conta inativada.");
  }

  return (<>
    <div className="erp-fieldset">
      <div className="erp-fieldset-head">Pagamento</div>
      <div className="erp-fieldset-body">
        <div className="erp-field erp-c4"><label className="erp-label">Forma de pagamento padrão</label>
          <select className="erp-input" value={form.default_payment_method ?? ""} onChange={(e) => setF("default_payment_method", e.target.value || undefined)}>
            <option value="">Não definida</option>
            {FORMAS_PAGAMENTO.map((f) => <option key={f.valor} value={f.valor}>{f.rotulo}</option>)}
          </select>
        </div>
        <div className="erp-field erp-c8"><span className="erp-field-hint" style={{ marginTop: 22 }}>
          Os títulos da nota de entrada sem forma informada herdam esta. {precisaConta && contas.length === 0 ? "Cadastre abaixo a conta ou a chave PIX: sem ela o pagamento não sai." : ""} Gravada com o botão Salvar da barra.
        </span></div>
      </div>
    </div>

    <div className="erp-fieldset">
      <div className="erp-fieldset-head">{c.id ? "Editando conta" : "Nova conta ou chave PIX"}</div>
      <div className="erp-fieldset-body">
        <div className="erp-field erp-c2"><label className="erp-label">Banco</label><input className="erp-input num" maxLength={3} placeholder="001" value={c.bank_code ?? ""} onChange={(e) => set("bank_code", e.target.value.replace(/\D/g, ""))} /></div>
        <div className="erp-field erp-c2"><label className="erp-label">Agência</label><input className="erp-input num" value={c.agency ?? ""} onChange={(e) => set("agency", e.target.value)} /></div>
        <div className="erp-field erp-c1"><label className="erp-label">Díg.</label><input className="erp-input" maxLength={2} value={c.agency_digit ?? ""} onChange={(e) => set("agency_digit", e.target.value)} /></div>
        <div className="erp-field erp-c2"><label className="erp-label">Conta</label><input className="erp-input num" value={c.account ?? ""} onChange={(e) => set("account", e.target.value)} /></div>
        <div className="erp-field erp-c1"><label className="erp-label">Díg.</label><input className="erp-input" maxLength={2} value={c.account_digit ?? ""} onChange={(e) => set("account_digit", e.target.value)} /></div>
        <div className="erp-field erp-c2"><label className="erp-label">Tipo de conta</label><select className="erp-input" value={c.account_type ?? "CORRENTE"} onChange={(e) => set("account_type", e.target.value)}>{TIPOS_CONTA.map((x) => <option key={x.valor} value={x.valor}>{x.rotulo}</option>)}</select></div>
        <div className="erp-field erp-c2"><label className="erp-label">Principal</label><label className="erp-check"><input type="checkbox" checked={c.is_default} onChange={(e) => set("is_default", e.target.checked)} /><span>Usar nos pagamentos</span></label></div>
        <div className="erp-field erp-c5"><label className="erp-label">Titular (se não for o fornecedor)</label><input className="erp-input" value={c.holder_name ?? ""} onChange={(e) => set("holder_name", e.target.value)} /></div>
        <div className="erp-field erp-c3"><label className="erp-label">CNPJ/CPF do titular</label><input className="erp-input" value={c.holder_document ?? ""} onChange={(e) => set("holder_document", e.target.value)} /></div>
        <div className="erp-field erp-c2"><label className="erp-label">Tipo da chave PIX</label><select className="erp-input" value={c.pix_key_type ?? ""} onChange={(e) => set("pix_key_type", e.target.value || undefined)}><option value="">Sem PIX</option>{TIPOS_CHAVE_PIX.map((x) => <option key={x.valor} value={x.valor}>{x.rotulo}</option>)}</select></div>
        <div className="erp-field erp-c2"><label className="erp-label">Chave PIX</label>
          <input className="erp-input" disabled={!c.pix_key_type} placeholder={c.pix_key_type === "TELEFONE" ? "+5554999998888" : ""}
            value={c.pix_key_type === "CNPJ" || c.pix_key_type === "CPF" ? mascararDocumento(c.pix_key ?? "", c.pix_key_type) : c.pix_key ?? ""}
            onChange={(e) => set("pix_key", c.pix_key_type === "CNPJ" || c.pix_key_type === "CPF" ? limparDocumento(e.target.value) : e.target.value)} />
        </div>
        <div className="erp-field erp-c12" style={{ flexDirection: "row", gap: 8 }}>
          <button className="erp-btn erp-btn-primary" onClick={gravar} disabled={busy}>{c.id ? "Atualizar conta" : "+ Conta"}</button>
          {c.id && <button className="erp-btn" onClick={() => setC(VAZIA)} disabled={busy}>Cancelar edição</button>}
        </div>
      </div>
    </div>
    {pendentes > 0 && <div className="erp-feedback info" id="conta-a-confirmar">
      {pendentes === 1 ? "Uma conta foi incluída ou alterada e aguarda confirmação." : `${pendentes} contas foram incluídas ou alteradas e aguardam confirmação.`} Enquanto isso, os pagamentos não saem nelas. A confirmação é de outra pessoa, do financeiro, e não de quem incluiu ou alterou. Confira os dados com o fornecedor por um canal que você já conhece, como o telefone do cadastro, e não pelo contato que pediu a troca.
    </div>}
    <div className="erp-grid-wrap"><table className="erp-grid"><thead><tr><th>Conta / chave</th><th>Titular</th><th>Principal</th><th>Confirmação</th><th style={{ width: 240 }} /></tr></thead><tbody>
      {contas.length === 0 && <tr><td colSpan={5} className="erp-grid-empty">Nenhuma conta cadastrada.</td></tr>}
      {contas.map((x) => (
        <tr key={x.id}>
          <td>{descreverConta(x)}</td>
          <td>{x.holder_name ? `${x.holder_name}${x.holder_document ? ` (${x.holder_document})` : ""}` : "O próprio fornecedor"}</td>
          <td>{x.is_default ? <span className="erp-badge ok">Principal</span> : "—"}</td>
          <td>{x.awaiting_confirmation ? <span className="erp-badge erp-badge-amber" title="Os pagamentos não saem nesta conta até outra pessoa confirmá-la">Aguardando confirmação</span> : <span className="erp-badge ok">Confirmada</span>}</td>
          <td style={{ display: "flex", gap: 6 }}>
            {x.awaiting_confirmation && confirma && <button className="erp-btn erp-btn-sm erp-btn-primary" onClick={() => confirmarConta(x)} disabled={busy}>Confirmar</button>}
            <button className="erp-btn erp-btn-sm" onClick={() => setC({ ...x })} disabled={busy}>Editar</button>
            <button className="erp-btn erp-btn-sm erp-btn-danger" onClick={() => void inativar(x)} disabled={busy}>Inativar</button>
          </td>
        </tr>
      ))}
    </tbody></table></div>
  </>);
}

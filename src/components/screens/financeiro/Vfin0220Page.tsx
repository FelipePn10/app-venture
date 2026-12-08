import { useCallback, useEffect, useState } from "react";
import {
  SISTEMAS, TIPOS, cancelarFinanciamento, criarFinanciamento, getFinanciamento, listarFinanciamentos, simularFinanciamento,
  type Financiamento, type FinanciamentoForm, type SimulacaoFinanciamento,
} from "@/services/financiamentoService";
import { errMessage } from "@/services/fiscalShared";
import { FORMAS_DE_PAGAMENTO, FORMA_PAGAMENTO_LABELS, type FormaDePagamento } from "@/services/financialService";
import { LookupField } from "@/components/ui/LookupField";
import { EntityName } from "@/components/ui/EntityName";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { ExportButton } from "@/components/ui/ExportButton";
import { loadBankAccounts, loadChartOfAccounts, loadFinancialCostCenters, loadSuppliers, type LookupLoader } from "@/services/lookups";
import { hojeLocal } from "@/utils/dataLocal";

type Feedback = { type: "success" | "error" | "info"; message: string } | null;
type Visao = "lista" | "novo" | "detalhe";

const moeda = (v?: number) => (v ?? 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pct = (v?: number) => (v ?? 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 4 });
const dataBR = (iso?: string) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "—");
const STATUS_TITULO: Record<string, string> = { PENDENTE: "Em aberto", APROVADO: "Aprovado", VENCIDO: "Vencido", PAGO: "Pago", CANCELADO: "Cancelado" };
const STATUS_CONTRATO: Record<string, string> = { ATIVO: "Ativo", QUITADO: "Quitado", CANCELADO: "Cancelado" };
const rotuloForma = (f: string) => FORMA_PAGAMENTO_LABELS[f as FormaDePagamento] ?? f;

/** O tipo vem no começo do "sub" da opção ("PASSIVO · CREDITO"). */
const tipoDoPlano = (sub?: string) => (sub ?? "").split("·")[0].trim().toUpperCase();
/** Principal: passivo, ativo (consórcio, leasing) ou despesa — nunca receita/patrimônio. O servidor confere de novo. */
const loadPlanosPrincipal: LookupLoader = async () =>
  (await loadChartOfAccounts()).filter((o) => !["RECEITA", "PATRIMONIO"].includes(tipoDoPlano(o.sub)));
/** Juros: só despesa (despesas financeiras). */
const loadPlanosJuros: LookupLoader = async () =>
  (await loadChartOfAccounts()).filter((o) => { const t = tipoDoPlano(o.sub); return t === "" || t === "DESPESA"; });

/** Quem recebe: o fornecedor do cadastro (pelo nome) ou o credor digitado. */
function Credor({ f }: { f: Pick<Financiamento, "fornecedor_id" | "credor"> }): JSX.Element {
  if (f.fornecedor_id) return <EntityName code={f.fornecedor_id} loader={loadSuppliers} showCode={false} prefix="Fornecedor" />;
  return <>{f.credor ?? "—"}</>;
}

function proximoMes(iso: string): string {
  const [a, m, d] = iso.split("-").map(Number);
  const alvo = new Date(Date.UTC(a, m, 1));
  const ultimo = new Date(Date.UTC(alvo.getUTCFullYear(), alvo.getUTCMonth() + 1, 0)).getUTCDate();
  return `${alvo.getUTCFullYear()}-${String(alvo.getUTCMonth() + 1).padStart(2, "0")}-${String(Math.min(d, ultimo)).padStart(2, "0")}`;
}

const formVazio = (): FinanciamentoForm => {
  const hoje = hojeLocal();
  return {
    numero_contrato: "", descricao: "", tipo: "FINANCIAMENTO", sistema: "PARCELA_FIXA",
    data_contratacao: hoje, primeiro_vencimento: proximoMes(hoje), quantidade_parcelas: 12,
    valor_financiado: 0, taxa_mensal: 0, valor_parcela: 0,
  };
};

/**
 * VFIN0220 — Financiamentos e Empréstimos: o contrato (financiamento, empréstimo,
 * leasing, consórcio ou parcelamento) gera de uma vez todos os títulos das
 * parcelas no Contas a Pagar, vencendo todo mês no mesmo dia. Cada parcela leva
 * o principal e os juros separados no plano de contas.
 */
export function Vfin0220Page(): JSX.Element {
  const [visao, setVisao] = useState<Visao>("lista");
  const [lista, setLista] = useState<Financiamento[]>([]);
  const [filtroStatus, setFiltroStatus] = useState("ATIVO");
  const [busca, setBusca] = useState("");
  const [buscaAplicada, setBuscaAplicada] = useState("");
  const [form, setForm] = useState<FinanciamentoForm>(formVazio);
  const [simulacao, setSimulacao] = useState<SimulacaoFinanciamento | null>(null);
  const [detalhe, setDetalhe] = useState<Financiamento | null>(null);
  const [cancelar, setCancelar] = useState<Financiamento | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>(null);

  const carregar = useCallback(async () => {
    setBusy(true);
    try { setLista(await listarFinanciamentos({ status: filtroStatus, busca: buscaAplicada })); }
    catch (e) { setFeedback({ type: "error", message: errMessage(e, "Não foi possível listar os contratos.") }); }
    finally { setBusy(false); }
  }, [filtroStatus, buscaAplicada]);

  useEffect(() => { void carregar(); }, [carregar]);
  // Uma consulta quando a pessoa para de digitar, não uma por tecla.
  useEffect(() => { const t = window.setTimeout(() => setBuscaAplicada(busca.trim()), 350); return () => window.clearTimeout(t); }, [busca]);

  function mudar(patch: Partial<FinanciamentoForm>) {
    setForm((f) => {
      const novo = { ...f, ...patch };
      // O 1º vencimento ainda é o sugerido (um mês depois)? Acompanha a nova contratação.
      if (patch.data_contratacao && f.primeiro_vencimento === proximoMes(f.data_contratacao)) novo.primeiro_vencimento = proximoMes(patch.data_contratacao);
      // Fornecedor do cadastro ou credor digitado: um só.
      if (patch.fornecedor_id) novo.credor = undefined;
      return novo;
    });
    setSimulacao(null);
  }

  /** Primeiro problema, em português. O servidor confere tudo de novo. */
  function conferir(paraGravar: boolean): string {
    if (!(form.quantidade_parcelas >= 1 && form.quantidade_parcelas <= 600)) return "Informe a quantidade de parcelas (1 a 600).";
    if (!form.primeiro_vencimento) return "Informe o vencimento da primeira parcela.";
    if (form.sistema === "PARCELA_FIXA" && !(form.valor_parcela > 0)) return "Informe o valor da parcela do contrato.";
    if (form.sistema !== "PARCELA_FIXA" && !(form.valor_financiado > 0)) return "Informe o valor financiado.";
    if ((form.sistema === "PRICE" || form.sistema === "SAC") && !(form.taxa_mensal > 0)) return "Informe a taxa de juros ao mês.";
    if (!paraGravar) return "";
    if (!form.numero_contrato.trim()) return "Informe o número do contrato.";
    if (!form.descricao.trim()) return "Informe a descrição (o bem financiado ou a finalidade).";
    if (!form.fornecedor_id && !form.credor?.trim()) return "Escolha o fornecedor (banco/financeira) ou digite o nome do credor.";
    if (!form.data_contratacao) return "Informe a data da contratação.";
    if (form.primeiro_vencimento < form.data_contratacao) return "A primeira parcela não pode vencer antes da contratação.";
    if (!form.plano_contas_principal_id) return "Escolha o plano de contas do principal.";
    return "";
  }

  async function simular() {
    const problema = conferir(false);
    if (problema) { setFeedback({ type: "error", message: problema }); return; }
    setBusy(true); setFeedback(null);
    try { setSimulacao(await simularFinanciamento(form)); }
    catch (e) { setFeedback({ type: "error", message: errMessage(e, "Não foi possível calcular as parcelas.") }); }
    finally { setBusy(false); }
  }

  async function gravar() {
    const problema = conferir(true);
    if (problema) { setFeedback({ type: "error", message: problema }); return; }
    setBusy(true); setFeedback(null);
    try {
      const f = await criarFinanciamento(form);
      setFeedback({ type: "success", message: `Contrato ${f.numero_contrato} gravado: ${f.quantidade_parcelas} títulos lançados no Contas a Pagar (VFIN0200), total R$ ${moeda(f.total_pagar)}.` });
      setForm(formVazio()); setSimulacao(null); setDetalhe(f); setVisao("detalhe");
    } catch (e) { setFeedback({ type: "error", message: errMessage(e, "Não foi possível gravar o contrato.") }); setBusy(false); return; }
    setBusy(false);
    await carregar();
  }

  async function abrir(id: number) {
    setBusy(true); setFeedback(null);
    try { setDetalhe(await getFinanciamento(id)); setVisao("detalhe"); }
    catch (e) { setFeedback({ type: "error", message: errMessage(e, "Não foi possível abrir o contrato.") }); }
    finally { setBusy(false); }
  }

  async function confirmarCancelamento() {
    if (!cancelar) return;
    const alvo = cancelar;
    setCancelar(null); setBusy(true); setFeedback(null);
    try {
      const f = await cancelarFinanciamento(alvo.id);
      setDetalhe(f);
      setFeedback({ type: "success", message: `Contrato ${f.numero_contrato} encerrado: ${f.parcelas_canceladas} títulos em aberto cancelados${f.parcelas_pagas ? `; ${f.parcelas_pagas} pagos continuam como estão` : ""}.` });
    } catch (e) { setFeedback({ type: "error", message: errMessage(e, "Não foi possível encerrar o contrato.") }); setBusy(false); return; }
    setBusy(false);
    await carregar();
  }

  const ajudaSistema = SISTEMAS.find((s) => s.value === form.sistema)?.ajuda ?? "";

  return (
    <div className="erp-screen">
      <header className="erp-titlebar">
        <div className="erp-brand"><div className="erp-brand-logo">V</div></div>
        <nav className="erp-crumbs"><span className="erp-crumb-mut">Financeiro</span><span className="erp-crumb-sep">›</span><span className="erp-crumb-cur">Financiamentos e Empréstimos</span><span className="erp-crumb-code">VFIN0220</span></nav>
        <div className="erp-titlebar-spacer" />
      </header>
      <div className="erp-toolbar">
        <div className="erp-tgroup">
          <button className={`erp-btn${visao === "lista" ? " erp-btn-primary" : ""}`} onClick={() => { setVisao("lista"); setFeedback(null); }} disabled={busy}>Contratos</button>
          <button className={`erp-btn${visao === "novo" ? " erp-btn-primary" : ""}`} onClick={() => { setVisao("novo"); setFeedback(null); }} disabled={busy}>+ Novo contrato</button>
        </div>
        <div className="erp-tspacer" />
        <div className="erp-tgroup"><ExportButton title="VFIN0220 — Financiamentos e Empréstimos" filename="vfin0220" /></div>
      </div>

      <div className="erp-content">
        <section className="erp-detail-panel">
          <div className="erp-detail-body">
            {feedback && <div className={`erp-feedback ${feedback.type}`} role={feedback.type === "error" ? "alert" : "status"}><div>{feedback.message}</div></div>}

            {visao === "lista" && (
              <div className="erp-fieldset">
                <div className="erp-fieldset-head">Contratos</div>
                <div className="erp-fieldset-body">
                  <div className="erp-field erp-c6"><label className="erp-label">Buscar</label>
                    <input className="erp-input" value={busca} placeholder="Contrato, descrição, credor ou fornecedor" onChange={(e) => setBusca(e.target.value)} /></div>
                  <div className="erp-field erp-c3"><label className="erp-label">Situação</label>
                    <select className="erp-input" value={filtroStatus} onChange={(e) => setFiltroStatus(e.target.value)}>
                      <option value="">Todas</option><option value="ATIVO">Ativos</option><option value="QUITADO">Quitados</option><option value="CANCELADO">Cancelados</option>
                    </select></div>
                  <div className="erp-field erp-c12">
                    <table className="erp-grid">
                      <thead><tr><th>Contrato</th><th>Descrição</th><th>Credor</th><th className="num">Parcelas</th><th className="num">Parcela</th><th className="num">Saldo devedor</th><th>Próximo venc.</th><th>Situação</th></tr></thead>
                      <tbody>
                        {lista.map((f) => (
                          <tr key={f.id} style={{ cursor: "pointer" }} onClick={() => void abrir(f.id)}>
                            <td>{f.numero_contrato}</td><td>{f.descricao}</td><td><Credor f={f} /></td>
                            <td className="num">{f.parcelas_pagas}/{f.quantidade_parcelas}</td><td className="num">{moeda(f.valor_parcela)}</td>
                            <td className="num">{moeda(f.saldo_devedor)}</td><td>{dataBR(f.proximo_vencimento)}</td><td>{STATUS_CONTRATO[f.status] ?? f.status}</td>
                          </tr>
                        ))}
                        {lista.length === 0 && <tr><td colSpan={8} className="erp-grid-empty">{busy ? "Carregando…" : "Nenhum contrato. Use \"+ Novo contrato\" para lançar um financiamento com todas as parcelas."}</td></tr>}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {visao === "novo" && (
              <>
                <div className="erp-fieldset">
                  <div className="erp-fieldset-head">Contrato</div>
                  <div className="erp-fieldset-body">
                    <div className="erp-field erp-c3"><label className="erp-label erp-req">Nº do contrato</label>
                      <input className="erp-input" maxLength={50} value={form.numero_contrato} onChange={(e) => mudar({ numero_contrato: e.target.value })} /></div>
                    <div className="erp-field erp-c6"><label className="erp-label erp-req">Descrição</label>
                      <input className="erp-input" maxLength={200} placeholder="Ex.: Centro de usinagem — FINAME" value={form.descricao} onChange={(e) => mudar({ descricao: e.target.value })} /></div>
                    <div className="erp-field erp-c3"><label className="erp-label erp-req">Tipo</label>
                      <select className="erp-input" value={form.tipo} onChange={(e) => mudar({ tipo: e.target.value as FinanciamentoForm["tipo"] })}>
                        {TIPOS.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                      </select></div>
                    <div className="erp-field erp-c6"><label className="erp-label erp-req">Credor — fornecedor do cadastro</label>
                      <LookupField value={form.fornecedor_id} loader={loadSuppliers} entityLabel="fornecedor" allowManualCode={false} placeholder="Banco ou financeira cadastrada"
                        onChange={(c) => mudar({ fornecedor_id: c ? Number(c) : undefined })} /></div>
                    <div className="erp-field erp-c6"><label className="erp-label">… ou nome do credor (sem cadastro)</label>
                      <input className="erp-input" maxLength={200} value={form.credor ?? ""} disabled={Boolean(form.fornecedor_id)}
                        placeholder={form.fornecedor_id ? "Já informado pelo fornecedor" : "Nome do banco, se não for fornecedor"} onChange={(e) => mudar({ credor: e.target.value })} /></div>
                  </div>
                </div>

                <div className="erp-fieldset">
                  <div className="erp-fieldset-head">Condições</div>
                  <div className="erp-fieldset-body">
                    <div className="erp-field erp-c4"><label className="erp-label erp-req">Sistema</label>
                      <select className="erp-input" value={form.sistema} onChange={(e) => mudar({ sistema: e.target.value as FinanciamentoForm["sistema"] })}>
                        {SISTEMAS.map((sis) => <option key={sis.value} value={sis.value}>{sis.label}</option>)}
                      </select>
                      <small className="erp-hint">{ajudaSistema}</small></div>
                    <div className="erp-field erp-c2"><label className="erp-label erp-req">Parcelas</label>
                      <input className="erp-input num" type="number" min={1} max={600} value={form.quantidade_parcelas || ""} onChange={(e) => mudar({ quantidade_parcelas: Math.trunc(Number(e.target.value)) })} /></div>
                    {form.sistema === "PARCELA_FIXA" && (
                      <div className="erp-field erp-c3"><label className="erp-label erp-req">Valor da parcela</label>
                        <input className="erp-input num" type="number" min={0} step="0.01" value={form.valor_parcela || ""} onChange={(e) => mudar({ valor_parcela: Number(e.target.value) })} /></div>
                    )}
                    <div className="erp-field erp-c3"><label className={`erp-label${form.sistema !== "PARCELA_FIXA" ? " erp-req" : ""}`}>Valor financiado</label>
                      <input className="erp-input num" type="number" min={0} step="0.01" value={form.valor_financiado || ""} onChange={(e) => mudar({ valor_financiado: Number(e.target.value) })} />
                      {form.sistema === "PARCELA_FIXA" && <small className="erp-hint">Opcional: com ele, os juros de cada parcela são separados.</small>}</div>
                    {(form.sistema === "PRICE" || form.sistema === "SAC") && (
                      <div className="erp-field erp-c3"><label className="erp-label erp-req">Taxa % ao mês</label>
                        <input className="erp-input num" type="number" min={0} step="0.0001" value={form.taxa_mensal || ""} onChange={(e) => mudar({ taxa_mensal: Number(e.target.value) })} />
                        <small className="erp-hint">Ao mês, em percentual: 1,25 = 1,25% a.m.</small></div>
                    )}
                    <div className="erp-field erp-c3"><label className="erp-label erp-req">Contratação</label>
                      <input className="erp-input" type="date" value={form.data_contratacao} onChange={(e) => mudar({ data_contratacao: e.target.value })} /></div>
                    <div className="erp-field erp-c3"><label className="erp-label erp-req">1º vencimento</label>
                      <input className="erp-input" type="date" value={form.primeiro_vencimento} onChange={(e) => mudar({ primeiro_vencimento: e.target.value })} />
                      <small className="erp-hint">Os demais vencem todo mês no mesmo dia (no fim do mês, no último dia).</small></div>
                  </div>
                </div>

                <div className="erp-fieldset">
                  <div className="erp-fieldset-head">Pagamento e contabilização</div>
                  <div className="erp-fieldset-body">
                    <div className="erp-field erp-c3"><label className="erp-label">Forma de pagamento</label>
                      <select className="erp-input" value={form.forma_pagamento ?? ""} onChange={(e) => mudar({ forma_pagamento: e.target.value || undefined })}>
                        <option value="">—</option>{FORMAS_DE_PAGAMENTO.map((f) => <option key={f} value={f}>{FORMA_PAGAMENTO_LABELS[f]}</option>)}
                      </select></div>
                    <div className="erp-field erp-c5"><label className="erp-label">Conta bancária de pagamento</label>
                      <LookupField value={form.conta_bancaria_id} loader={loadBankAccounts} entityLabel="conta bancária" allowManualCode={false} placeholder="Opcional"
                        onChange={(c) => mudar({ conta_bancaria_id: c ? Number(c) : undefined })} /></div>
                    <div className="erp-field erp-c4"><label className="erp-label">Centro de custo</label>
                      <LookupField value={form.centro_custo_id} loader={loadFinancialCostCenters} entityLabel="centro de custo" allowManualCode={false} placeholder="Opcional"
                        onChange={(c) => mudar({ centro_custo_id: c ? Number(c) : undefined })} /></div>
                    <div className="erp-field erp-c6"><label className="erp-label erp-req">Plano de contas do principal</label>
                      <LookupField value={form.plano_contas_principal_id} loader={loadPlanosPrincipal} entityLabel="plano de contas" allowManualCode={false} placeholder="Empréstimos e financiamentos"
                        vazio="Nenhuma conta de passivo, ativo ou despesa cadastrada (VFIN0100)."
                        onChange={(c) => mudar({ plano_contas_principal_id: c ? Number(c) : undefined })} />
                      <small className="erp-hint">Conta de passivo (dívida), ativo (consórcio, leasing) ou despesa.</small></div>
                    <div className="erp-field erp-c6"><label className="erp-label">Plano de contas dos juros</label>
                      <LookupField value={form.plano_contas_juros_id} loader={loadPlanosJuros} entityLabel="plano de contas" allowManualCode={false} placeholder="Despesas financeiras (opcional)"
                        vazio="Nenhuma conta de despesa cadastrada (VFIN0100)."
                        onChange={(c) => mudar({ plano_contas_juros_id: c ? Number(c) : undefined })} />
                      <small className="erp-hint">Conta de despesa. Sem ela, a parcela inteira vai para o plano do principal.</small></div>
                    <div className="erp-field erp-c12"><label className="erp-label">Observação</label>
                      <input className="erp-input" maxLength={500} value={form.observacao ?? ""} onChange={(e) => mudar({ observacao: e.target.value })} /></div>
                  </div>
                </div>

                <div className="erp-actions" style={{ display: "flex", gap: 8, margin: "4px 0 12px" }}>
                  <button className="erp-btn" onClick={() => void simular()} disabled={busy}>{busy && <span className="erp-spin" />}Calcular parcelas</button>
                  <button className="erp-btn erp-btn-primary" onClick={() => void gravar()} disabled={busy || !simulacao}
                    title={simulacao ? "" : "Calcule as parcelas e confira antes de gravar"}>Gravar e lançar no Contas a Pagar</button>
                  {!simulacao && <small className="erp-hint" style={{ alignSelf: "center" }}>Calcule as parcelas e confira o cronograma antes de gravar.</small>}
                </div>

                {simulacao && <Cronograma dados={simulacao} />}
              </>
            )}

            {visao === "detalhe" && detalhe && (
              <>
                <div className="erp-fieldset">
                  <div className="erp-fieldset-head">Contrato {detalhe.numero_contrato} — {detalhe.descricao}</div>
                  <div className="erp-fieldset-body">
                    <div className="erp-field erp-c3"><span className="erp-label">Situação</span><strong>{STATUS_CONTRATO[detalhe.status] ?? detalhe.status}</strong></div>
                    <div className="erp-field erp-c3"><span className="erp-label">Credor</span><Credor f={detalhe} /></div>
                    <div className="erp-field erp-c3"><span className="erp-label">Tipo</span>{TIPOS.find((t) => t.value === detalhe.tipo)?.label ?? detalhe.tipo}</div>
                    <div className="erp-field erp-c3"><span className="erp-label">Sistema</span>{SISTEMAS.find((sis) => sis.value === detalhe.sistema)?.label ?? detalhe.sistema}</div>
                    <div className="erp-field erp-c3"><span className="erp-label">Contratação / 1º vencimento</span>{dataBR(detalhe.data_contratacao)} / {dataBR(detalhe.primeiro_vencimento)}</div>
                    <div className="erp-field erp-c3"><span className="erp-label">Valor financiado</span>R$ {moeda(detalhe.valor_financiado)}</div>
                    <div className="erp-field erp-c3"><span className="erp-label">Juros / total do contrato</span>R$ {moeda(detalhe.total_juros)} / R$ {moeda(detalhe.total_pagar)}</div>
                    <div className="erp-field erp-c3"><span className="erp-label">Taxa</span>{detalhe.taxa_mensal > 0 ? `${pct(detalhe.taxa_mensal)}% a.m. (${pct(detalhe.taxa_anual)}% a.a.)` : "—"}</div>
                    <div className="erp-field erp-c3"><span className="erp-label">Pagas / em aberto</span>{detalhe.parcelas_pagas} / {detalhe.parcelas_em_aberto}{detalhe.parcelas_canceladas ? ` (${detalhe.parcelas_canceladas} canceladas)` : ""}</div>
                    <div className="erp-field erp-c3"><span className="erp-label">Total pago</span>R$ {moeda(detalhe.total_pago)}</div>
                    <div className="erp-field erp-c3"><span className="erp-label">Saldo devedor (principal)</span><strong>R$ {moeda(detalhe.saldo_devedor)}</strong></div>
                    <div className="erp-field erp-c3"><span className="erp-label">Próximo vencimento</span>{dataBR(detalhe.proximo_vencimento)}</div>
                    <div className="erp-field erp-c3"><span className="erp-label">Forma de pagamento</span>{detalhe.forma_pagamento ? rotuloForma(detalhe.forma_pagamento) : "—"}</div>
                    <div className="erp-field erp-c3"><span className="erp-label">Conta bancária</span><EntityName code={detalhe.conta_bancaria_id} loader={loadBankAccounts} showCode={false} /></div>
                    <div className="erp-field erp-c3"><span className="erp-label">Plano do principal / dos juros</span>
                      <span><EntityName code={detalhe.plano_contas_principal_id} loader={loadChartOfAccounts} showCode={false} /> / <EntityName code={detalhe.plano_contas_juros_id} loader={loadChartOfAccounts} showCode={false} /></span></div>
                    <div className="erp-field erp-c3"><span className="erp-label">Centro de custo</span><EntityName code={detalhe.centro_custo_id} loader={loadFinancialCostCenters} showCode={false} /></div>
                    {detalhe.observacao && <div className="erp-field erp-c12"><span className="erp-label">Observação</span>{detalhe.observacao}</div>}
                    {detalhe.status === "ATIVO" && (
                      <div className="erp-field erp-c12" style={{ flexDirection: "row" }}>
                        <button className="erp-btn" onClick={() => setCancelar(detalhe)} disabled={busy}>Encerrar contrato</button>
                      </div>
                    )}
                  </div>
                </div>
                <Cronograma dados={detalhe} comSituacao />
              </>
            )}
          </div>
        </section>
      </div>

      <ConfirmDialog aberto={Boolean(cancelar)} titulo="Encerrar o contrato?"
        mensagem="Os títulos ainda em aberto e sem baixa serão cancelados no Contas a Pagar. Os já pagos continuam como estão."
        assunto={cancelar ? `${cancelar.numero_contrato} — ${cancelar.descricao}` : undefined} rotuloConfirmar="Encerrar"
        onConfirmar={() => void confirmarCancelamento()} onCancelar={() => setCancelar(null)} />
    </div>
  );
}

function Cronograma({ dados, comSituacao = false }: { dados: SimulacaoFinanciamento; comSituacao?: boolean }): JSX.Element {
  const p = dados.parcelas;
  // SAC: a parcela cai mês a mês — "12 × R$ x" mentiria. Price e parcela fixa só
  // podem diferir na última, pelo arredondamento.
  const variavel = p.length > 1 && p[0].valor !== p[1].valor;
  const resumo = variavel
    ? `${p.length} parcelas de R$ ${moeda(p[0].valor)} a R$ ${moeda(p[p.length - 1].valor)}`
    : `${p.length} × R$ ${moeda(dados.valor_parcela)}`;
  return (
    <div className="erp-fieldset">
      <div className="erp-fieldset-head">
        Parcelas — {resumo}{" "}
        <span style={{ fontWeight: 400, opacity: 0.75 }}>
          · financiado R$ {moeda(dados.valor_financiado)} · juros R$ {moeda(dados.total_juros)} · total R$ {moeda(dados.total_pagar)}
          {dados.taxa_mensal > 0 ? ` · ${pct(dados.taxa_mensal)}% a.m. (${pct(dados.taxa_anual)}% a.a.)` : ""}
        </span>
      </div>
      <div className="erp-fieldset-body"><div className="erp-field erp-c12">
        <table className="erp-grid">
          <thead><tr><th className="num">#</th><th>Vencimento</th><th className="num">Parcela</th><th className="num">Principal</th><th className="num">Juros</th><th className="num">Saldo devedor</th>{comSituacao && <><th>Título nº</th><th>Situação</th></>}</tr></thead>
          <tbody>
            {dados.parcelas.map((p) => (
              <tr key={p.numero}>
                <td className="num">{p.numero}</td><td>{dataBR(p.data_vencimento)}</td><td className="num">{moeda(p.valor)}</td>
                <td className="num">{moeda(p.principal)}</td><td className="num">{moeda(p.juros)}</td><td className="num">{moeda(p.saldo_devedor)}</td>
                {comSituacao && <><td>{p.conta_pagar_id ?? "—"}</td><td>{STATUS_TITULO[p.status_titulo ?? ""] ?? p.status_titulo ?? "—"}{p.data_pagamento ? ` em ${dataBR(p.data_pagamento)}` : ""}</td></>}
              </tr>
            ))}
          </tbody>
        </table>
      </div></div>
    </div>
  );
}

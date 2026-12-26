import { useCallback, useEffect, useMemo, useState } from "react";
import { usePode } from "@/store/acessoStore";
import { EntityName } from "@/components/ui/EntityName";
import { LookupField } from "@/components/ui/LookupField";
import { confirmar } from "@/components/ui/dialogos";
import { loadItems, loadWarehouses } from "@/services/lookups";
import { errMessage } from "@/services/fiscalShared";
import { SITUACAO_DO_PEDIDO } from "@/services/purchaseOrderService";
import {
  type ContractEvent, type ContractKind, type ContractTerms, type EconomicIndex, type ReleaseRule, type SupplierContract,
  getContractTerms, listEconomicIndices, processContract, saveContractTerms, setContractNotRenew,
} from "@/services/supplierContractService";

/*
 * Programação do contrato (VCON0200): o que o sistema faz sozinho com o
 * contrato — no dia combinado (no dia útil do calendário industrial) gera o
 * pedido de compra aprovado (material) ou o título a pagar (serviço); no fim
 * da vigência renova pelo prazo, a menos que alguém avise que não vai
 * renovar; no aniversário reajusta os preços pelo índice acumulado.
 */

type Feedback = { type: "success" | "error" | "info"; message: string } | null;

const FREQUENCIAS: { v: number; rotulo: string }[] = [
  { v: 0, rotulo: "Não liberar sozinho" }, { v: 1, rotulo: "Todo mês" }, { v: 2, rotulo: "A cada 2 meses" },
  { v: 3, rotulo: "A cada 3 meses" }, { v: 6, rotulo: "A cada 6 meses" }, { v: 12, rotulo: "Uma vez por ano" },
];
const EVENTOS: Record<ContractEvent["event"], string> = {
  REAJUSTE: "Reajuste", RENOVACAO: "Renovação", AGUARDANDO_INDICE: "Reajuste esperando o índice",
  NAO_RENOVAR: "Aviso de não renovar", RENOVAR_DE_NOVO: "Renovação voltou a valer", VENCIDO: "Vencido",
  ENCERRADO: "Encerrado", CANCELADO: "Cancelado",
};
const d10 = (s?: string) => (s ? s.slice(0, 10).split("-").reverse().join("/") : "—");
const mesAno = (s?: string) => (s ? `${s.slice(5, 7)}/${s.slice(0, 4)}` : "—");
const brl = (s?: string) => (s ? Number(s).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }) : "—");
const pct = (s?: string) => (s ? `${Number(s).toLocaleString("pt-BR", { maximumFractionDigits: 4 })}%` : "—");
/** "1.234,5" ou "1234.5" → "1234.5" (o ponto só é milhar quando há vírgula). */
const lerNumero = (s: string) => { const t = s.trim(); return t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t; };

interface Form {
  contract_kind: ContractKind;
  term_months: string;
  auto_renew: boolean;
  adjustment_index: string;
  adjustment_fixed_pct: string;
  adjustment_every_months: string;
  adjustment_allows_reduction: boolean;
  next_adjustment_date: string;
  release_every_months: number;
  release_rule: ReleaseRule;
  release_day: string;
  first_release_competence: string;
  payment_days: string;
  warehouse_id?: number;
  qtd: Record<number, string>;
}

function formDe(t: ContractTerms): Form {
  return {
    contract_kind: t.contract_kind || "MATERIAL",
    term_months: t.term_months ? String(t.term_months) : "",
    auto_renew: t.auto_renew,
    adjustment_index: t.adjustment_index || "",
    adjustment_fixed_pct: t.adjustment_fixed_pct ?? "",
    adjustment_every_months: String(t.adjustment_every_months || 12),
    adjustment_allows_reduction: t.adjustment_allows_reduction,
    next_adjustment_date: t.next_adjustment_date?.slice(0, 10) ?? "",
    release_every_months: t.release_every_months || 0,
    release_rule: (t.release_rule || "DIA_UTIL") as ReleaseRule,
    release_day: t.release_day ? String(t.release_day) : "5",
    first_release_competence: t.next_release_competence?.slice(0, 7) ?? "",
    payment_days: String(t.payment_days ?? 0),
    warehouse_id: t.warehouse_id,
    qtd: Object.fromEntries(t.items.map((i) => [i.contract_item_id, Number(i.release_qty) ? String(Number(i.release_qty)) : ""])),
  };
}

export function ProgramacaoDoContrato({ contrato, onMudou }: { contrato: SupplierContract; onMudou?: () => void }): JSX.Element {
  const [termos, setTermos] = useState<ContractTerms | null>(null);
  const [indices, setIndices] = useState<EconomicIndex[]>([]);
  const [f, setF] = useState<Form | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const id = contrato.id!;
  const aberto = contrato.status !== "CLOSED" && contrato.status !== "CANCELLED";
  // Em vigor (ativo ou suspenso), os termos mudam o preço e o que o contrato
  // gera sozinho: só quem aprova em Suprimentos. Avisar que não vamos renovar
  // protege e segue livre.
  const libera = usePode("suprimentos", "APROVAR");
  const emVigor = contrato.status === "ACTIVE" || contrato.status === "SUSPENDED";
  const editavel = aberto && (!emVigor || libera);

  const run = useCallback(async (fn: () => Promise<void>) => {
    setBusy(true); setFeedback(null);
    try { await fn(); } catch (e) { setFeedback({ type: "error", message: errMessage(e) }); } finally { setBusy(false); }
  }, []);
  useEffect(() => {
    void run(async () => {
      const [t, idx] = await Promise.all([getContractTerms(id), listEconomicIndices()]);
      setTermos(t); setF(formDe(t)); setIndices(idx);
    });
  }, [id, run]);

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((x) => (x ? { ...x, [k]: v } : x));
  const servico = f?.contract_kind === "SERVICO";
  const indiceEscolhido = indices.find((i) => i.code === f?.adjustment_index);

  const resumo = useMemo(() => {
    if (!f) return [];
    const linhas: string[] = [];
    const prazo = Number(f.term_months) || 0;
    if (prazo > 0) {
      linhas.push(f.auto_renew
        ? `Vale por ${prazo} meses e, no fim, renova sozinho por mais ${prazo} (com a quantidade de um período somada de novo em cada item) — até alguém avisar que não vai renovar.`
        : `Vale por ${prazo} meses e não renova sozinho: no fim da vigência para de liberar.`);
    } else {
      linhas.push(contrato.valid_to ? `Vale até ${d10(contrato.valid_to)} e não renova sozinho.` : "Sem prazo definido: vale até ser encerrado.");
    }
    if (f.adjustment_index === "FIXO") {
      linhas.push(`A cada ${f.adjustment_every_months} meses os preços sobem ${f.adjustment_fixed_pct || "?"}% (percentual combinado).`);
    } else if (f.adjustment_index) {
      linhas.push(`A cada ${f.adjustment_every_months} meses os preços são reajustados pelo ${indiceEscolhido?.name ?? f.adjustment_index} acumulado dos ${f.adjustment_every_months} meses anteriores${f.adjustment_allows_reduction ? " (e baixam, se o índice for negativo)" : " (índice negativo não baixa o preço)"}.`);
    } else {
      linhas.push("Sem reajuste: os preços ficam os do contrato.");
    }
    if (f.release_every_months > 0) {
      const quando = f.release_rule === "DIA_UTIL"
        ? `no ${f.release_day || "?"}º dia útil do mês`
        : `todo dia ${f.release_day || "?"} (se cair em dia sem expediente no calendário industrial, no próximo dia útil)`;
      const freq = FREQUENCIAS.find((x) => x.v === f.release_every_months)?.rotulo.toLowerCase() ?? "";
      linhas.push(servico
        ? `${freq[0]?.toUpperCase()}${freq.slice(1)}, ${quando}, lança o título a pagar do serviço com vencimento ${Number(f.payment_days) || 0} dia(s) depois.`
        : `${freq[0]?.toUpperCase()}${freq.slice(1)}, ${quando}, gera o pedido de compra com as quantidades abaixo e o aprova — se a alçada ou a classe do fornecedor no IQF exigirem, ele fica aguardando aprovação na VPDC0200, como o pedido digitado. A nota e a entrada no estoque acontecem quando o material chegar (VAVR0200).`);
    } else {
      linhas.push("Não gera documentos sozinho: os pedidos são feitos à mão, apontando para o contrato.");
    }
    return linhas;
  }, [f, contrato.valid_to, indiceEscolhido, servico]);

  const salvar = () => {
    if (!f || !termos) return;
    const itens = termos.items.map((i) => ({ contract_item_id: i.contract_item_id, release_qty: lerNumero(f.qtd[i.contract_item_id] ?? "") || "0" }));
    if (itens.some((i) => Number.isNaN(Number(i.release_qty)))) { setFeedback({ type: "error", message: "Quantidade por liberação inválida." }); return; }
    void run(async () => {
      const t = await saveContractTerms(id, {
        contract_kind: f.contract_kind,
        term_months: Number(f.term_months) || undefined,
        auto_renew: f.auto_renew,
        adjustment_index: f.adjustment_index,
        adjustment_fixed_pct: f.adjustment_index === "FIXO" ? lerNumero(f.adjustment_fixed_pct) || undefined : undefined,
        adjustment_every_months: Number(f.adjustment_every_months) || 12,
        adjustment_allows_reduction: f.adjustment_allows_reduction,
        next_adjustment_date: f.adjustment_index ? f.next_adjustment_date || undefined : undefined,
        release_every_months: f.release_every_months,
        release_rule: f.release_every_months ? f.release_rule : "",
        release_day: f.release_every_months ? Number(f.release_day) || 0 : 0,
        first_release_competence: f.release_every_months ? f.first_release_competence || undefined : undefined,
        payment_days: Number(f.payment_days) || 0,
        warehouse_id: servico ? undefined : f.warehouse_id,
        items: itens,
      });
      setTermos(t); setF(formDe(t)); onMudou?.();
      setFeedback({ type: "success", message: t.next_release_date ? `Programação salva. Próxima liberação: ${d10(t.next_release_date)}.` : "Programação salva." });
    });
  };

  const naoRenovar = async (nao: boolean) => {
    if (nao && !(await confirmar({ titulo: "Não renovar o contrato", mensagem: "No fim da vigência o contrato vence e para de gerar pedidos e títulos. Dá para desfazer até lá.", assunto: contrato.contract_number, rotulo: "Avisar que não vamos renovar", tom: "perigo" }))) return;
    void run(async () => {
      const t = await setContractNotRenew(id, nao);
      setTermos(t); setF(formDe(t));
      setFeedback({ type: "success", message: nao ? "Registrado: o contrato não será renovado." : "A renovação automática voltou a valer." });
    });
  };

  const fazerAgora = () => void run(async () => {
    const r = await processContract(id);
    const t = await getContractTerms(id);
    setTermos(t); setF(formDe(t)); onMudou?.();
    const partes = [
      r.purchase_orders && `${r.purchase_orders} pedido(s) gerado(s)`, r.payables && `${r.payables} título(s) lançado(s)`,
      r.renewals && `${r.renewals} renovação(ões)`, r.adjustments && `${r.adjustments} reajuste(s)`, r.waiting_index && "reajuste esperando o índice",
    ].filter(Boolean);
    if (r.failures.length) setFeedback({ type: "error", message: r.failures.join(" · ") });
    else setFeedback({ type: partes.length ? "success" : "info", message: partes.length ? `Feito: ${partes.join(", ")}.` : "Nada venceu até hoje: nada a fazer agora." });
  });

  if (!f || !termos) return <div className="erp-detail-body">{feedback ? <div className={`erp-feedback ${feedback.type}`}>{feedback.message}</div> : <span className="erp-hint">Carregando a programação…</span>}</div>;

  return (
    <div className="erp-detail-body">
      {feedback && <div className={`erp-feedback ${feedback.type}`}>{feedback.message}</div>}
      <div className="erp-fieldset"><div className="erp-fieldset-head">O que o sistema vai fazer sozinho</div><div className="erp-fieldset-body">
        <div className="erp-field erp-c12">
          <ul style={{ margin: 0, paddingLeft: 18, lineHeight: 1.6 }}>{resumo.map((l, i) => <li key={i}>{l}</li>)}</ul>
          <span className="erp-hint">Tudo roda sozinho uma vez por hora; o botão “Fazer agora o que venceu” adianta. Rodar de novo não duplica nada: cada mês gera um documento só.</span>
        </div>
        <div className="erp-field erp-c3"><label className="erp-label">Próxima liberação</label><input className="erp-input" readOnly value={termos.next_release_date ? d10(termos.next_release_date) : "—"} /></div>
        <div className="erp-field erp-c3"><label className="erp-label">Próximo reajuste</label><input className="erp-input" readOnly value={termos.adjustment_index ? d10(termos.next_adjustment_date) : "—"} /></div>
        <div className="erp-field erp-c3"><label className="erp-label">Vigência</label><input className="erp-input" readOnly value={`${d10(contrato.valid_from)} a ${d10(contrato.valid_to)}`} /></div>
        <div className="erp-field erp-c3"><label className="erp-label">Renovação</label><input className="erp-input" readOnly value={termos.not_renew ? "Avisado: não renova" : termos.auto_renew ? "Automática" : "Não renova sozinho"} /></div>
      </div></div>

      <div className="erp-fieldset"><div className="erp-fieldset-head">1. Tipo e prazo</div><div className="erp-fieldset-body">
        <div className="erp-field erp-c4"><label className="erp-label">O contrato é de</label>
          <select className="erp-input" value={f.contract_kind} disabled={!editavel} onChange={(e) => set("contract_kind", e.target.value as ContractKind)}>
            <option value="MATERIAL">Material — gera pedido de compra</option><option value="SERVICO">Serviço — gera título a pagar</option></select>
          <span className="erp-hint">{servico ? "Serviço não passa pelo estoque: no dia combinado o título a pagar é lançado (VFIN) na conta financeira do fornecedor." : "Material: no dia combinado sai o pedido de compra aprovado; a nota, a conferência e a entrada no estoque acontecem quando o material chegar."}</span></div>
        <div className="erp-field erp-c2"><label className="erp-label">Prazo (meses)</label><input className="erp-input num" inputMode="numeric" value={f.term_months} disabled={!editavel} onChange={(e) => set("term_months", e.target.value.replace(/\D/g, ""))} placeholder="ex.: 12" />
          <span className="erp-hint">Duração de cada período. Sem “vigência até”, o fim é calculado por aqui.</span></div>
        <div className="erp-field erp-c3"><label className="erp-label">Renovação automática</label>
          <label style={{ display: "flex", gap: 6, alignItems: "center", height: 32 }}><input type="checkbox" checked={f.auto_renew} disabled={!editavel} onChange={(e) => set("auto_renew", e.target.checked)} /> Renovar sozinho no fim</label>
          <span className="erp-hint">No fim da vigência o contrato ganha mais um período igual, a menos que alguém avise que não vai renovar.</span></div>
        <div className="erp-field erp-c3" style={{ justifyContent: "flex-end" }}>
          {termos.not_renew
            ? <button className="erp-btn" disabled={busy || !aberto} onClick={() => void naoRenovar(false)}>Voltar a renovar</button>
            : <button className="erp-btn erp-btn-danger" disabled={busy || !aberto || !f.auto_renew} onClick={() => void naoRenovar(true)}>Avisar que não vamos renovar</button>}
        </div>
      </div></div>

      <div className="erp-fieldset"><div className="erp-fieldset-head">2. Reajuste de preço</div><div className="erp-fieldset-body">
        <div className="erp-field erp-c4"><label className="erp-label">Índice de reajuste</label>
          <select className="erp-input" value={f.adjustment_index} disabled={!editavel} onChange={(e) => set("adjustment_index", e.target.value)}>
            <option value="">Sem reajuste</option>
            {indices.map((i) => <option key={i.code} value={i.code}>{i.name}</option>)}
            <option value="FIXO">Percentual fixo combinado</option></select>
          <span className="erp-hint">{f.adjustment_index === "FIXO" ? "O percentual combinado no contrato, igual a cada reajuste." : indiceEscolhido ? `${indiceEscolhido.description} Os valores vêm do Banco Central todo dia; dá para lançar à mão na aba “Índices de reajuste”.` : "Os preços não mudam sozinhos."}</span></div>
        {f.adjustment_index === "FIXO" && <div className="erp-field erp-c2"><label className="erp-label erp-req">Percentual (%)</label><input className="erp-input num" inputMode="decimal" value={f.adjustment_fixed_pct} disabled={!editavel} onChange={(e) => set("adjustment_fixed_pct", e.target.value)} /></div>}
        {f.adjustment_index && <>
          <div className="erp-field erp-c2"><label className="erp-label">A cada (meses)</label><input className="erp-input num" inputMode="numeric" value={f.adjustment_every_months} disabled={!editavel} onChange={(e) => set("adjustment_every_months", e.target.value.replace(/\D/g, ""))} /></div>
          <div className="erp-field erp-c2"><label className="erp-label">Próximo reajuste em</label><input className="erp-input" type="date" value={f.next_adjustment_date} disabled={!editavel} onChange={(e) => set("next_adjustment_date", e.target.value)} />
            <span className="erp-hint">Em branco: no aniversário do contrato.</span></div>
          <div className="erp-field erp-c2"><label className="erp-label">Índice negativo</label>
            <label style={{ display: "flex", gap: 6, alignItems: "center", height: 32 }}><input type="checkbox" checked={f.adjustment_allows_reduction} disabled={!editavel} onChange={(e) => set("adjustment_allows_reduction", e.target.checked)} /> Baixa o preço</label></div>
          {f.adjustment_index !== "FIXO" && <div className="erp-field erp-c12"><span className="erp-hint">Como é calculado: no dia do reajuste o sistema junta os {f.adjustment_every_months || 12} meses anteriores do índice (juros sobre juros) e aplica nos preços. Se algum mês ainda não foi publicado, o reajuste espera (fica registrado no histórico) e é feito assim que o valor chegar — o preço não muda até lá.</span></div>}
        </>}
      </div></div>

      <div className="erp-fieldset"><div className="erp-fieldset-head">3. Liberação programada</div><div className="erp-fieldset-body">
        <div className="erp-field erp-c3"><label className="erp-label">Frequência</label>
          <select className="erp-input" value={f.release_every_months} disabled={!editavel} onChange={(e) => set("release_every_months", Number(e.target.value))}>
            {FREQUENCIAS.map((x) => <option key={x.v} value={x.v}>{x.rotulo}</option>)}</select></div>
        {f.release_every_months > 0 && <>
          <div className="erp-field erp-c3"><label className="erp-label">Quando</label>
            <select className="erp-input" value={f.release_rule} disabled={!editavel} onChange={(e) => set("release_rule", e.target.value as ReleaseRule)}>
              <option value="DIA_UTIL">No Nº dia útil do mês</option><option value="DIA_DO_MES">Num dia fixo do mês</option></select></div>
          <div className="erp-field erp-c2"><label className="erp-label erp-req">{f.release_rule === "DIA_UTIL" ? "Dia útil (1º a 23º)" : "Dia (1 a 31)"}</label>
            <input className="erp-input num" inputMode="numeric" value={f.release_day} disabled={!editavel} onChange={(e) => set("release_day", e.target.value.replace(/\D/g, ""))} /></div>
          <div className="erp-field erp-c2"><label className="erp-label">Começa no mês</label><input className="erp-input" type="month" value={f.first_release_competence} disabled={!editavel} onChange={(e) => set("first_release_competence", e.target.value)} /></div>
          <div className="erp-field erp-c12"><span className="erp-hint">Os dias úteis são os do calendário industrial da empresa (VPRO): feriado, emenda e dia sem expediente não contam. Dia fixo que cai em dia sem expediente passa para o próximo dia útil; dia 31 em mês de 30 dias vira o último dia do mês.</span></div>
          {servico
            ? <div className="erp-field erp-c3"><label className="erp-label">Vencimento do título (dias depois)</label><input className="erp-input num" inputMode="numeric" value={f.payment_days} disabled={!editavel} onChange={(e) => set("payment_days", e.target.value.replace(/\D/g, ""))} /></div>
            : <div className="erp-field erp-c4"><label className="erp-label">Almoxarifado de entrega</label><LookupField value={f.warehouse_id} loader={loadWarehouses} entityLabel="almoxarifado" onChange={(c) => set("warehouse_id", c ? Number(c) : undefined)} /></div>}
          <div className="erp-field erp-c12"><table className="erp-grid">
            <thead><tr><th>Item</th><th>Máscara</th><th className="num">Preço atual</th><th className="num">Quantidade a cada liberação</th><th className="num">Valor por liberação</th></tr></thead>
            <tbody>{termos.items.map((i) => {
              const q = Number(lerNumero(f.qtd[i.contract_item_id] ?? "")) || 0;
              return <tr key={i.contract_item_id}><td><EntityName code={i.item_code} loader={loadItems} prefix="Item" /></td><td>{i.mask || "—"}</td><td className="num">{brl(i.unit_price)}</td>
                <td className="num"><input className="erp-input num" style={{ maxWidth: 140, marginLeft: "auto" }} inputMode="decimal" value={f.qtd[i.contract_item_id] ?? ""} disabled={!editavel}
                  onChange={(e) => setF((x) => (x ? { ...x, qtd: { ...x.qtd, [i.contract_item_id]: e.target.value } } : x))} placeholder="0 = não entra" /></td>
                <td className="num">{q ? brl(String(q * Number(i.unit_price))) : "—"}</td></tr>;
            })}</tbody>
          </table><span className="erp-hint">{servico ? "No serviço, a quantidade costuma ser 1 (uma mensalidade); o valor do título é quantidade × preço." : "Cada liberação consome o saldo do contrato quando o pedido é aprovado; sem saldo, o pedido não sai e o motivo fica no histórico."}</span></div>
        </>}
      </div></div>

      <div className="erp-field erp-c12" style={{ flexDirection: "row", gap: 8, justifyContent: "flex-end", margin: "8px 0" }}>
        <button className="erp-btn" onClick={fazerAgora} disabled={busy || !termos.saved || contrato.status !== "ACTIVE"} title={contrato.status !== "ACTIVE" ? "Só contrato Ativo libera" : "Faz agora o que já venceu até hoje"}>Fazer agora o que venceu</button>
        <button className="erp-btn erp-btn-primary" onClick={salvar} disabled={busy || !editavel}>{busy && <span className="erp-spin" />}Salvar programação</button>
        {aberto && emVigor && !libera && <span className="erp-hint">Com o contrato em vigor, mudar os termos é de quem tem a permissão de aprovar em Suprimentos.</span>}
      </div>

      <div className="erp-fieldset"><div className="erp-fieldset-head">Liberações geradas ({termos.releases.length})</div><div className="erp-fieldset-body"><div className="erp-field erp-c12">
        <table className="erp-grid">
          <thead><tr><th>Mês</th><th>Data</th><th>Gerou</th><th className="num">Valor</th><th>Situação</th></tr></thead>
          <tbody>
            {termos.releases.length === 0 && <tr><td colSpan={5} className="erp-grid-empty">Nada gerado ainda.</td></tr>}
            {termos.releases.map((r) => <tr key={r.competence}>
              <td>{mesAno(r.competence)}</td><td>{d10(r.release_date)}</td>
              <td>{r.purchase_order_code ? `Pedido de compra ${r.purchase_order_code}${r.purchase_order_status ? ` — ${(SITUACAO_DO_PEDIDO[r.purchase_order_status] ?? r.purchase_order_status).toLowerCase()}` : ""}` : r.payable_id ? `Título a pagar ${r.payable_id}` : r.kind === "PEDIDO" ? "Pedido de compra" : "Título a pagar"}</td>
              <td className="num">{brl(r.amount)}</td>
              <td>{r.status === "GERADA" ? "Gerado" : r.status === "FALHOU" ? <span style={{ color: "var(--erp-danger, #b42318)" }} title={r.error}>Não gerado: {r.error}{r.attempts > 1 ? ` (tentativas: ${r.attempts})` : ""}</span> : "Gerando (interrompido)"}</td>
            </tr>)}
          </tbody>
        </table>
        <span className="erp-hint">Uma liberação que não saiu (sem saldo, fornecedor bloqueado, acima do teto da alçada) é tentada de novo sozinha uma vez por dia; depois de resolver o motivo, “Fazer agora o que venceu” tenta na hora. Pedido acima do limite da alçada sai aguardando autorização, como o digitado.</span>
      </div></div></div>

      <div className="erp-fieldset"><div className="erp-fieldset-head">Histórico do contrato ({termos.events.length})</div><div className="erp-fieldset-body"><div className="erp-field erp-c12">
        <table className="erp-grid">
          <thead><tr><th>Quando</th><th>O quê</th><th className="num">Percentual</th><th>Detalhe</th></tr></thead>
          <tbody>
            {termos.events.length === 0 && <tr><td colSpan={4} className="erp-grid-empty">Sem reajustes nem renovações ainda.</td></tr>}
            {termos.events.map((e, i) => <tr key={i}>
              <td>{d10(e.reference_date || e.at)}</td><td>{EVENTOS[e.event] ?? e.event}</td><td className="num">{pct(e.percent)}</td><td>{e.message}</td>
            </tr>)}
          </tbody>
        </table>
      </div></div></div>
    </div>
  );
}

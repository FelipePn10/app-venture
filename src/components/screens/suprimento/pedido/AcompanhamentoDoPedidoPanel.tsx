import { useEffect, useState } from "react";
import { getOrderHistory, type AcompanhamentoDoPedido, type PurchaseOrderItemDTO } from "@/services/purchaseOrderService";
import { ROTULO_AVISO, ROTULO_DIVERGENCIA, aDecidir, type NoticeStatus, type DivergenceType, type DivergenceResolution } from "@/services/procurementService";
import { ROTULO_RECUPERACAO, ROTULO_FORMA, type SituacaoRecuperacao } from "@/services/posVendaService";
import { errMessage } from "@/services/fiscalShared";
import { enumLabel } from "@/utils/enumLabels";
import { openErpScreenWindow } from "@/utils/windowManager";

const num = (v?: number) => (v ?? 0).toLocaleString("pt-BR", { maximumFractionDigits: 4 });
const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const quando = (s?: string) => (s ? new Date(s).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—");
const dia = (s?: string) => (s ? s.slice(0, 10).split("-").reverse().join("/") : "—");
const SITUACAO_LOTE: Record<string, string> = { ABERTO: "Em inspeção", DECIDIDO: "Decidido", CANCELADO: "Cancelado" };
const DECISAO: Record<string, string> = { ACEITO: "Aceito", ACEITO_COM_RESTRICAO: "Aceito com restrição", REJEITADO: "Rejeitado", PARCIAL: "Parcial" };
const TRATAMENTO: Record<string, string> = { DEVOLVER: "devolver", SUCATEAR: "sucatear", RETRABALHAR: "retrabalhar", SELECIONAR: "selecionar", CONCESSAO: "concessão" };
const abrir = (tela: string) => () => { void openErpScreenWindow(tela); };

/**
 * O que aconteceu com o pedido depois do envio, além da nota: a chegada, as
 * divergências e a decisão de cada uma, a inspeção e a reclamação ao
 * fornecedor. O comprador responde "chegou? veio certo? o que falta resolver?"
 * sem sair do pedido.
 */
export function AcompanhamentoDoPedidoPanel({ code, itens }: { code: number; itens: PurchaseOrderItemDTO[] }): JSX.Element {
  const [h, setH] = useState<AcompanhamentoDoPedido | null>(null);
  const [erro, setErro] = useState("");
  useEffect(() => {
    let vivo = true;
    getOrderHistory(code).then((x) => { if (vivo) { setH(x); setErro(""); } }).catch((e) => { if (vivo) setErro(errMessage(e)); });
    return () => { vivo = false; };
  }, [code]);
  if (erro) return <div className="erp-feedback error">{erro}</div>;
  if (!h) return <div className="erp-grid-empty"><span className="erp-spin" /> Carregando o acompanhamento…</div>;

  const seq = (line?: number) => { const i = itens.find((x) => x.code === line); return i?.sequence ? `Linha ${i.sequence}` : "—"; };
  const pendente = (d: AcompanhamentoDoPedido["divergencias"][number]) => aDecidir({ resolution: d.resolucao as DivergenceResolution, complaint_number: d.reclamacao, complaint_status: d.situacao_reclamacao });
  const nDecidir = h.divergencias.filter(pendente).length;
  const emInspecao = h.lotes.filter((l) => l.situacao === "ABERTO").length;
  const abertas = h.reclamacoes.filter((r) => r.situacao === "RECLAMADA" || r.situacao === "ACEITA");
  const reclamado = h.reclamacoes.filter((r) => r.situacao !== "RECUSADA").reduce((s, r) => s + r.valor_reclamado, 0);
  const recuperado = h.reclamacoes.reduce((s, r) => s + r.valor_recuperado, 0);
  const chegada = h.avisos.find((a) => a.chegou_em);
  const nada = !h.avisos.length && !h.divergencias.length && !h.lotes.length && !h.reclamacoes.length;

  return (
    <div className="erp-fieldset" id="acompanhamento-pedido">
      <div className="erp-fieldset-head">Acompanhamento do pedido — <span style={{ fontWeight: 400, opacity: 0.65 }}>chegada, divergências, inspeção e reclamações</span></div>
      <div className="erp-fieldset-body">
        <div className="erp-field erp-c12" style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }} aria-label="Resumo do acompanhamento">
          <span className={`erp-badge ${chegada ? "erp-badge-green" : ""}`}>{chegada ? `Chegou ${quando(chegada.chegou_em)}` : h.avisos.length ? "Chegada agendada" : "Sem aviso de chegada"}</span>
          <span className={`erp-badge ${nDecidir ? "erp-badge-red" : h.divergencias.length ? "erp-badge-green" : ""}`}>{h.divergencias.length ? `${h.divergencias.length} divergência(s)${nDecidir ? ` · ${nDecidir} a decidir` : " · tratadas"}` : "Sem divergência"}</span>
          <span className={`erp-badge ${emInspecao ? "erp-badge-amber" : h.lotes.length ? "erp-badge-green" : ""}`}>{h.lotes.length ? `Inspeção: ${h.lotes.length} lote(s)${emInspecao ? ` · ${emInspecao} em inspeção` : ""}` : "Sem inspeção"}</span>
          {h.reclamacoes.length > 0 && <span className={`erp-badge ${abertas.length ? "erp-badge-amber" : "erp-badge-green"}`}>Reclamações: {brl(recuperado)} recuperado de {brl(reclamado)}</span>}
        </div>
        {nada && <div className="erp-field erp-c12"><span className="erp-field-hint">Nada registrado ainda: o aviso nasce com a NF-e do fornecedor ou na VAVR0200, e a conferência registra as divergências.</span></div>}

        {h.avisos.length > 0 && <div className="erp-field erp-c12">
          <div className="erp-label" style={{ display: "flex", gap: 8 }}>Chegada <button className="erp-btn erp-btn-sm" onClick={abrir("VAVR0200")}>Abrir VAVR0200</button></div>
          <table className="erp-grid"><thead><tr><th>Aviso</th><th>Situação</th><th>Origem</th><th>NF</th><th>Local de descarga</th><th>Agendado</th><th>Chegou</th></tr></thead>
            <tbody>{h.avisos.map((a) => <tr key={a.id}><td>{a.numero}</td><td>{ROTULO_AVISO[a.situacao as NoticeStatus] ?? enumLabel(a.situacao)}</td><td>{a.origem === "NFE" ? "NF-e do fornecedor" : "Manual"}</td><td>{a.nota_fiscal || "—"}</td><td>{a.local || "—"}</td><td>{quando(a.agendado_em)}</td><td>{quando(a.chegou_em)}</td></tr>)}</tbody></table>
        </div>}

        {h.divergencias.length > 0 && <div className="erp-field erp-c12">
          <div className="erp-label" style={{ display: "flex", gap: 8 }}>Divergências</div>
          <table className="erp-grid"><thead><tr><th>Linha</th><th>Item</th><th>Tipo</th><th className="num">Esperada</th><th className="num">Real</th><th>IQF</th><th>Decisão</th><th>Registrada</th></tr></thead>
            <tbody>{h.divergencias.map((d) => <tr key={d.id}><td>{seq(d.line_code)}</td><td>{d.item || "—"}</td><td>{ROTULO_DIVERGENCIA[d.tipo as DivergenceType] ?? enumLabel(d.tipo)}</td>
              <td className="num">{num(d.esperada)}</td><td className="num">{num(d.real)}</td><td>{d.conta_no_iqf ? "conta" : "não conta"}</td>
              <td>{pendente(d) ? <span className="erp-badge erp-badge-red">a decidir{d.reclamacao ? ` (reclamação nº ${d.reclamacao} recusada)` : ""}</span>
                : d.resolucao === "PENDING" && d.reclamacao ? <span className="erp-badge erp-badge-amber">em reclamação nº {d.reclamacao}</span> : enumLabel(d.resolucao)}</td><td>{quando(d.registrada_em)}</td></tr>)}</tbody></table>
        </div>}

        {h.lotes.length > 0 && <div className="erp-field erp-c12">
          <div className="erp-label" style={{ display: "flex", gap: 8 }}>Inspeção <button className="erp-btn erp-btn-sm" onClick={abrir("VINS0300")}>Abrir VINS0300</button></div>
          <table className="erp-grid"><thead><tr><th>Lote</th><th>Linha</th><th>Item</th><th className="num">Quantidade</th><th>Situação</th><th>Decisão</th><th className="num">Aceita</th><th className="num">Rejeitada</th><th>Decidido</th></tr></thead>
            <tbody>{h.lotes.map((l) => <tr key={l.id}><td>{l.numero}</td><td>{seq(l.line_code)}</td><td>{l.item || "—"}</td><td className="num">{num(l.quantidade)}</td>
              <td>{l.situacao === "ABERTO" ? <span className="erp-badge erp-badge-amber">Em inspeção</span> : SITUACAO_LOTE[l.situacao] ?? l.situacao}</td>
              <td>{l.decisao ? `${DECISAO[l.decisao] ?? l.decisao}${l.tratamento && l.rejeitada > 0 ? ` (${TRATAMENTO[l.tratamento] ?? l.tratamento})` : ""}` : "—"}</td>
              <td className="num">{l.decisao ? num(l.aceita) : "—"}</td><td className="num">{l.decisao ? num(l.rejeitada) : "—"}</td><td>{quando(l.decidido_em)}</td></tr>)}</tbody></table>
        </div>}

        {h.reclamacoes.length > 0 && <div className="erp-field erp-c12">
          <div className="erp-label" style={{ display: "flex", gap: 8 }}>Reclamações ao fornecedor <button className="erp-btn erp-btn-sm" onClick={abrir("VATC0320")}>Abrir VATC0320</button></div>
          <table className="erp-grid"><thead><tr><th>Nº</th><th>Situação</th><th>Motivo</th><th className="num">Reclamado</th><th className="num">Recuperado</th><th>Forma</th><th>Prazo</th></tr></thead>
            <tbody>{h.reclamacoes.map((r) => <tr key={r.id}><td>{r.numero}</td><td>{ROTULO_RECUPERACAO[r.situacao as SituacaoRecuperacao] ?? r.situacao}</td><td>{r.motivo}</td>
              <td className="num">{brl(r.valor_reclamado)}</td><td className="num">{brl(r.valor_recuperado)}</td><td>{r.forma ? ROTULO_FORMA[r.forma] ?? r.forma : "—"}</td><td>{dia(r.prazo_resposta)}</td></tr>)}</tbody></table>
        </div>}
      </div>
    </div>
  );
}

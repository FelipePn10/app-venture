import type { JSX, ReactNode } from "react";
import type { Decimal, IQFCriterio, IQFDetalheRecebimento, IQFEventoDaTrilha, IQFNota, IQFRegistro } from "@/services/procurementService";
import { enumLabel } from "@/utils/enumLabels";

/**
 * Detalhe de um recebimento avaliado na VAVF0300: o que chegou (com a linha do
 * pedido que cada item atende), a nota de cada critério e o motivo, a inspeção,
 * a divergência registrada na doca e a trilha de quem corrigiu uma nota ou
 * respondeu o checklist — o registro que explica uma avaliação ruim.
 */

const TIPO: Record<string, string> = {
  NOTA: "Nota de entrada aprovada",
  RECEBIMENTO: "Recebimento pelo pedido de compra",
  DIVERGENCIA: "Divergência registrada no recebimento",
};
const CRITERIOS: { campo: "prazo" | "quantidade" | "qualidade" | "preco" | "documentacao" | "atendimento"; rotulo: string }[] = [
  { campo: "prazo", rotulo: "Prazo" }, { campo: "quantidade", rotulo: "Quantidade" }, { campo: "qualidade", rotulo: "Qualidade" },
  { campo: "preco", rotulo: "Preço" }, { campo: "documentacao", rotulo: "Documentação" }, { campo: "atendimento", rotulo: "Atendimento" },
];
const ROTULO_CRITERIO: Record<IQFCriterio, string> = {
  PRAZO: "prazo", QUANTIDADE: "quantidade", QUALIDADE: "qualidade", PRECO: "preço", DOCUMENTACAO: "documentação",
};
const DECISAO: Record<string, string> = { ACEITO: "Aceito", ACEITO_COM_RESTRICAO: "Aceito com restrição", REJEITADO: "Rejeitado", PARCIAL: "Parcial" };
const SITUACAO_LOTE: Record<string, string> = { ABERTO: "Aberto", DECIDIDO: "Decidido", CANCELADO: "Cancelado" };

const num = (v?: Decimal | null) => (v == null || v === "" ? null : Number(v));
const qtd = (v?: Decimal | null) => { const n = num(v); return n == null ? "—" : n.toLocaleString("pt-BR", { maximumFractionDigits: 4 }); };
const moeda = (v?: Decimal | null) => { const n = num(v); return n == null ? "—" : n.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 4 }); };
const nota = (v?: number | null) => (v == null ? "—" : v.toLocaleString("pt-BR", { maximumFractionDigits: 1 }));
const data = (s?: string) => (s ? s.slice(0, 10).split("-").reverse().join("/") : "—");
const quando = (s?: string) => (s ? new Date(s).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "—");
const quem = (r?: IQFRegistro) => (r ? `${r.usuario || "usuário não registrado"} em ${quando(r.em)}` : "—");
const corDaNota = (v: number | null) => (v == null || v >= 80 ? undefined : v >= 60 ? "var(--erp-warn, #b7791f)" : "var(--erp-danger, #c53030)");
const simNao = (b?: boolean) => (b ? "conforme" : "não conforme");

function oQueFez(e: IQFEventoDaTrilha): string {
  const crit = e.criterio ? ROTULO_CRITERIO[e.criterio] : "";
  switch (e.acao) {
    case "CORRECAO": return `Corrigiu ${crit} para ${nota(num(e.nota))}. Motivo: ${e.motivo}`;
    case "CORRECAO_DESFEITA": return `Voltou ${crit} à nota calculada (estava ${nota(num(e.nota))})`;
    default: return `Respondeu o checklist: embalagem ${simNao(e.embalagem)}, identificação ${simNao(e.identificacao)}, `
      + `entrega no horário ${simNao(e.agendamento)}${e.motivo ? `. Observação: ${e.motivo}` : ""}`;
  }
}

function Linha({ rotulo, children }: { rotulo: string; children: ReactNode }): JSX.Element {
  return <div className="erp-field erp-c3"><span className="erp-label">{rotulo}</span><span>{children}</span></div>;
}

export function DetalheRecebimento({ detalhe: d, onFechar }: { detalhe: IQFDetalheRecebimento; onFechar: () => void }): JSX.Element {
  const a = d.avaliacao;
  const notaDe = (n: IQFNota) => n.valor ?? null;
  return (
    <div role="dialog" aria-modal="true" aria-labelledby="iqf-detalhe-titulo" className="erp-modal-backdrop"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onFechar(); }} onKeyDown={(e) => { if (e.key === "Escape") onFechar(); }}>
      <div className="erp-modal erp-modal-lg">
        <div className="erp-modal-head">
          <div><strong id="iqf-detalhe-titulo">{a.documento} — {d.supplier_name || `fornecedor ${d.supplier_code}`}</strong>
            <div className="erp-field-hint">{TIPO[a.tipo]} · nota do recebimento <strong>{nota(a.nota)}</strong></div></div>
          <button className="erp-btn erp-btn-sm" onClick={onFechar} autoFocus>Fechar</button>
        </div>
        <div className="erp-modal-body">
          <div className="erp-fieldset"><div className="erp-fieldset-head">Recebimento</div><div className="erp-fieldset-body">
            <Linha rotulo="Data avaliada">{data(a.data_entrada)}</Linha>
            <Linha rotulo="Prometida no pedido">{data(a.data_prometida)}{a.data_prometida ? ` · ${a.dias_atraso} dia(s) de atraso` : ""}</Linha>
            <Linha rotulo="Pedido de compra">{d.pedido_numero || (a.purchase_order_code ? String(a.purchase_order_code) : "sem pedido")}</Linha>
            <Linha rotulo="Valor">{moeda(a.valor)}</Linha>
            {a.tipo === "NOTA" && <>
              <Linha rotulo="Nota fiscal">{a.numero_nf}/{a.serie}{d.modelo ? ` · modelo ${d.modelo}` : ""}</Linha>
              <Linha rotulo="Emissão">{data(d.data_emissao)}</Linha>
              <Linha rotulo="XML da NF-e">{d.tem_xml ? "recebido" : "não recebido"}</Linha>
              <Linha rotulo="Aprovada por">{quem(d.aprovacao)}</Linha>
              {d.chave_acesso && <div className="erp-field erp-c12"><span className="erp-label">Chave de acesso</span><span style={{ fontFamily: "monospace" }}>{d.chave_acesso}</span></div>}
            </>}
            <Linha rotulo={a.tipo === "DIVERGENCIA" ? "Registrada por" : a.tipo === "NOTA" ? "Lançada por" : "Recebido por"}>{quem(d.lancamento)}</Linha>
          </div></div>

          <div className="erp-fieldset"><div className="erp-fieldset-head">Avaliação de cada critério</div><div className="erp-fieldset-body"><div className="erp-field erp-c12">
            <table className="erp-grid"><thead><tr><th>Critério</th><th className="num">Nota</th><th>Por quê</th></tr></thead>
              <tbody>{CRITERIOS.map((c) => {
                const n = a[c.campo];
                return <tr key={c.campo}><td>{c.rotulo}</td>
                  <td className="num" style={{ color: corDaNota(notaDe(n)), fontWeight: 600 }}>{nota(notaDe(n))}{n.corrigida && <sup> ✎</sup>}</td>
                  <td>{n.motivo || (n.valor == null ? "Não avaliado neste recebimento" : "Sem desconto")}{n.corrigida ? " (corrigida pelo avaliador — veja abaixo quem e quando)" : ""}</td></tr>;
              })}</tbody></table>
            <span className="erp-field-hint">As notas sem ✎ são calculadas pelo sistema com os dados desta janela. "—" é critério sem avaliação neste recebimento e não pesa no IQF.</span>
          </div></div></div>

          {d.itens.length > 0 && <div className="erp-fieldset"><div className="erp-fieldset-head">O que chegou</div><div className="erp-fieldset-body"><div className="erp-field erp-c12">
            <table className="erp-grid"><thead><tr><th>Item</th><th className="num">Chegou</th>{a.tipo === "NOTA" && <th className="num">Já tinha chegado</th>}
              <th className="num">Pedido</th><th>Prometida</th><th className="num">Tolerância</th>{a.tipo === "NOTA" && <th className="num">Preço na nota</th>}
              <th className="num">Preço no pedido</th><th>Lote</th><th>Certificado</th></tr></thead>
              <tbody>{d.itens.map((it, i) => <tr key={i}>
                <td>{it.item_code ? `${it.item_code} — ` : ""}{it.descricao}{it.mascara ? ` (${it.mascara})` : ""}</td>
                <td className="num">{qtd(it.quantidade)} {it.unidade}</td>
                {a.tipo === "NOTA" && <td className="num">{num(it.recebido_antes) ? qtd(it.recebido_antes) : "—"}</td>}
                <td className="num" title={it.linha_presumida ? "Recebimento antigo: o pedido tem mais de uma linha deste item e o sistema não guardava qual delas chegou. Mostrada a primeira linha." : undefined}>
                  {it.pedido_linha ? `${qtd(it.qtd_pedida)} ${it.unidade_pedido ?? ""}` : "sem pedido"}{it.linha_presumida ? " (linha presumida)" : ""}</td>
                <td>{data(it.data_prometida)}</td>
                <td className="num">{it.pedido_linha ? `${qtd(it.tolerancia_pct)}%` : "—"}</td>
                {a.tipo === "NOTA" && <td className="num">{moeda(it.preco_nota)}</td>}
                <td className="num">{moeda(it.preco_pedido)}</td>
                <td>{it.lote || "—"}</td>
                <td style={{ color: it.exige_certificado && !it.certificado ? "var(--erp-danger, #c53030)" : undefined }}>
                  {it.certificado || (it.exige_certificado ? "exigido e não informado" : "—")}</td>
              </tr>)}</tbody></table>
            <span className="erp-field-hint">Tudo aqui vem dos lançamentos gravados: "Chegou" é a entrada no estoque (ou a nota), "Pedido" é o que foi pedido na linha (já descontado o que se cancelou){a.tipo === "RECEBIMENTO" ? ", na mesma unidade do que chegou" : ""}. Passar dele mais a tolerância conta como excesso.{d.itens.some((x) => x.linha_presumida) ? " \"Linha presumida\": recebimento anterior a 18/12/2026 num pedido com mais de uma linha do mesmo item; o sistema ainda não guardava qual linha chegou e usa a primeira." : ""}</span>
          </div></div></div>}

          {d.inspecoes.length > 0 && <div className="erp-fieldset"><div className="erp-fieldset-head">Inspeção (VINS0300)</div><div className="erp-fieldset-body"><div className="erp-field erp-c12">
            <table className="erp-grid"><thead><tr><th>Lote</th><th>Situação</th><th className="num">Quantidade</th><th className="num">Aceita</th><th className="num">Retrabalho</th>
              <th className="num">Rejeitada</th><th className="num">Sucata</th><th>Amostragem</th><th>Inspetor</th><th>Decidido por</th><th>Motivo</th></tr></thead>
              <tbody>{d.inspecoes.map((l) => <tr key={l.numero}>
                <td>{l.numero}{l.lote ? ` · ${l.lote}` : ""}</td>
                <td>{l.decisao ? DECISAO[l.decisao] ?? enumLabel(l.decisao) : SITUACAO_LOTE[l.situacao] ?? l.situacao}{l.afeta_iqf === false ? " (fora do IQF)" : ""}</td>
                <td className="num">{qtd(l.quantidade)}</td><td className="num">{qtd(l.aceita)}</td><td className="num">{qtd(l.retrabalho)}</td>
                <td className="num">{qtd(l.rejeitada)}</td><td className="num">{qtd(l.sucata)}</td>
                <td>{l.aceito_amostragem == null ? "—" : l.aceito_amostragem ? "aceito" : "recusado"}</td>
                <td>{l.inspetor || "—"}</td><td>{quem(l.decidida_por)}</td><td>{l.motivo || "—"}</td>
              </tr>)}</tbody></table>
          </div></div></div>}

          {d.divergencia && <div className="erp-fieldset"><div className="erp-fieldset-head">Divergência no recebimento (VAVR0200)</div><div className="erp-fieldset-body">
            <Linha rotulo="Aviso">{d.divergencia.aviso || "—"}</Linha>
            <Linha rotulo="Tipo">{enumLabel(d.divergencia.tipo)}</Linha>
            <Linha rotulo="Item">{d.divergencia.item_code ? `${d.divergencia.item_code} — ${d.divergencia.descricao ?? ""}` : "—"}</Linha>
            <Linha rotulo="Resolução">{d.divergencia.resolucao ? enumLabel(d.divergencia.resolucao) : "—"}{d.divergencia.resolvida_em ? ` em ${quando(d.divergencia.resolvida_em)}` : ""}</Linha>
            <Linha rotulo="Esperada × real">{qtd(d.divergencia.esperada)} × {qtd(d.divergencia.real)}</Linha>
            <Linha rotulo="Preço esperado × real">{moeda(d.divergencia.preco_esperado)} × {moeda(d.divergencia.preco_real)}</Linha>
            {d.divergencia.observacao && <div className="erp-field erp-c6"><span className="erp-label">Observação</span><span>{d.divergencia.observacao}</span></div>}
          </div></div>}

          <div className="erp-fieldset"><div className="erp-fieldset-head">Quem avaliou</div><div className="erp-fieldset-body"><div className="erp-field erp-c12">
            {d.trilha.length === 0
              ? <span className="erp-field-hint">Ninguém corrigiu nota nem respondeu o checklist: a avaliação é a calculada pelo sistema.</span>
              : <table className="erp-grid"><thead><tr><th>Quando</th><th>Quem</th><th>O que fez</th></tr></thead>
                <tbody>{d.trilha.map((e, i) => <tr key={i}><td>{quando(e.em)}</td><td>{e.usuario || "—"}</td><td>{oQueFez(e)}</td></tr>)}</tbody></table>}
          </div></div></div>
        </div>
      </div>
    </div>
  );
}

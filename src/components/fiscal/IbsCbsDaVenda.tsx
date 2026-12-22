import { useEffect, useMemo, useState } from "react";
import { simularTributacao, type SimulacaoResultado } from "@/services/tributacaoService";
import { errMessage } from "@/services/fiscalShared";
import { dataPrevista, semPisCofins } from "@/utils/reforma2027";

/** Linha do orçamento ou do pedido, como vem da API. */
export interface LinhaDaVenda {
  item_code: string;
  requested_qty: number;
  cancelled_qty?: number;
  /** Já faturada em NF-e anterior (pedido): não entra de novo na estimativa. */
  attended_qty?: number;
  unit_price: number;
  total_net?: number;
  delivery_date?: string;
}

const money = (n?: number) => (n ?? 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** Data prevista do faturamento: a maior entrega das linhas, senão a do documento, senão hoje. */
/**
 * IBS/CBS que a nota deste orçamento/pedido vai ter (a partir de 01/03/2027), pelo
 * mesmo cálculo da NF-e. Por fora, o cliente paga o total mais o IBS/CBS; com
 * preço embutido, o total combinado não muda. Antes não aparece.
 */
export function IbsCbsDaVenda({ customerCode, salesOrderCode, linhas, entrega, frete, desconto }: {
  customerCode?: number | null; salesOrderCode?: number | null; linhas: LinhaDaVenda[];
  entrega?: string; frete?: number; desconto?: number;
}): JSX.Element | null {
  const data = dataPrevista(linhas, entrega);
  const itens = useMemo(() => linhas.flatMap((l) => {
    const qtd = (l.requested_qty ?? 0) - (l.cancelled_qty ?? 0) - (l.attended_qty ?? 0);
    if (!l.item_code || qtd <= 0 || !l.requested_qty) return [];
    const unit = l.total_net != null ? l.total_net / l.requested_qty : l.unit_price;
    return [{ item_code: l.item_code, quantidade: qtd, valor_unitario: Number(unit.toFixed(6)) }];
  }), [linhas]);
  const aplica = semPisCofins(data) && itens.length > 0 && (customerCode != null || salesOrderCode != null);
  const chave = JSON.stringify([customerCode, salesOrderCode, itens, data, frete, desconto]);
  const [res, setRes] = useState<SimulacaoResultado | null>(null);
  const [erro, setErro] = useState("");

  useEffect(() => {
    if (!aplica) { setRes(null); setErro(""); return; }
    let vivo = true;
    simularTributacao({
      ...(salesOrderCode != null ? { sales_order_code: salesOrderCode } : { customer_code: customerCode ?? undefined }),
      valor_frete: frete || undefined, valor_desconto: desconto || undefined,
      data_fato_gerador: data, itens,
    }, "comercial")
      .then((r) => { if (vivo) { setRes(r); setErro(""); } })
      .catch((e) => { if (vivo) { setRes(null); setErro(errMessage(e, "não foi possível calcular agora")); } });
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `chave` resume as entradas
  }, [chave, aplica]);

  if (!aplica) return null;
  const ibs = res?.totais.valor_ibs ?? 0, cbs = res?.totais.valor_cbs ?? 0;
  const embutido = res?.cobranca_ibs_cbs === "EMBUTIDO";
  return (
    <div className="erp-fieldset">
      <div className="erp-fieldset-head">IBS/CBS da nota — <span style={{ fontWeight: 400, opacity: 0.65 }}>estimativa para faturamento em {data ? data.split("-").reverse().join("/") : "hoje"}</span></div>
      <div className="erp-fieldset-body">
        {erro && <div className="erp-field erp-c12"><div className="erp-feedback info">IBS/CBS: {erro}</div></div>}
        {res && <>
          <div className="erp-field erp-c3"><label className="erp-label">IBS</label><input className="erp-input num" value={money(ibs)} readOnly /></div>
          <div className="erp-field erp-c3"><label className="erp-label">CBS</label><input className="erp-input num" value={money(cbs)} readOnly /></div>
          <div className="erp-field erp-c3"><label className="erp-label">Total da nota</label><input className="erp-input num" value={money(res.valor_total_nota)} readOnly /></div>
          <div className="erp-field erp-c3"><label className="erp-label">O cliente paga</label><input className="erp-input num strong" value={money(res.valor_total_cobrado ?? res.valor_total_nota)} readOnly /></div>
          <div className="erp-field erp-c12"><small className="erp-hint">
            {embutido
              ? "Preço já com IBS/CBS: na nota o produto sai com o preço menos o IBS/CBS e o cliente paga o total combinado."
              : "IBS/CBS por fora: a partir de 01/03/2027 o cliente paga o total da nota mais o IBS e a CBS, e as parcelas são calculadas sobre esse valor."}
            {res.pendencias.length > 0 && ` Atenção: ${res.pendencias.map((p) => p.mensagem).join(" · ")}`}
          </small></div>
        </>}
      </div>
    </div>
  );
}

import { useEffect, useMemo, useState } from "react";
import { valorDigitado as numero } from "@/utils/reforma2027";
import { criarNotaDeAjuste, linhasDaNota, rotuloDaNota, type FiscalExit, type LinhaDaNota, type TipoNotaAjuste } from "@/services/nfeService";
import { errMessage } from "@/services/fiscalShared";
import { hojeLocal } from "@/utils/dataLocal";

const money = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** Tipos emitidos (NT 2025.002): tipo + código (tpNFCredito/tpNFDebito). */
const OPCOES: { valor: string; tipo: TipoNotaAjuste; codigo: string; rotulo: string; ajuda: string }[] = [
  { valor: "C04", tipo: "CREDITO", codigo: "04", rotulo: "Crédito 04 — desconto ou abatimento depois da venda",
    ajuda: "O crédito não passa do que resta de cada linha (já descontadas devoluções e créditos anteriores). Autorizada, a nota abate o título da venda; se a venda já foi recebida, o valor vira crédito do cliente." },
  { valor: "C06", tipo: "CREDITO", codigo: "06", rotulo: "Crédito 06 — recusa parcial na entrega",
    ajuda: "Só o IBS/CBS das linhas recusadas, espelhando a venda. Se a mercadoria volta pela devolução de venda, não use esta nota: a devolução já estorna o IBS/CBS (e o estoque e o ICMS)." },
  { valor: "C03", tipo: "CREDITO", codigo: "03", rotulo: "Crédito 03 — recusa total na entrega ou destinatário não localizado",
    ajuda: "Leva todas as linhas pelo que resta de cada uma. Se a mercadoria volta pela devolução de venda, não use esta nota: a devolução já estorna o IBS/CBS (e o estoque e o ICMS)." },
  { valor: "C01", tipo: "CREDITO", codigo: "01", rotulo: "Crédito 01 — multa e juros pagos ao cliente",
    ajuda: "IBS/CBS sobre multa e juros que a empresa pagou ao cliente. A data da nota é a do pagamento; não abate título." },
  { valor: "D04", tipo: "DEBITO", codigo: "04", rotulo: "Débito 04 — multa e juros cobrados do cliente",
    ajuda: "A nota de débito só leva o IBS/CBS sobre a multa e os juros: o valor cobrado entra na baixa do título." },
];

/**
 * Nota de crédito ou de débito sobre uma NF-e de venda autorizada (reforma
 * tributária, a partir de 01/03/2027). Crédito: desconto ou abatimento concedido
 * depois da venda — reduz o IBS/CBS e abate o título do cliente. Débito: multa
 * e juros cobrados do cliente.
 */
export function NotaAjusteModal({ nota, onFechar, onCriada }: { nota: FiscalExit; onFechar: () => void; onCriada: (n: FiscalExit) => void }): JSX.Element {
  const [linhas, setLinhas] = useState<LinhaDaNota[] | null>(null);
  const [opcao, setOpcao] = useState("C04");
  const [dataFato, setDataFato] = useState("");
  const op = OPCOES.find((o) => o.valor === opcao) ?? OPCOES[0];
  const recusaTotal = op.valor === "C03";
  const [motivo, setMotivo] = useState("");
  const [valores, setValores] = useState<Record<number, string>>({});
  const [erro, setErro] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    linhasDaNota(nota.id).then(setLinhas).catch((e) => setErro(errMessage(e)));
  }, [nota.id]);


  const total = useMemo(() => Object.values(valores).reduce((s, v) => s + numero(v), 0), [valores]);

  async function gravar() {
    const itens = recusaTotal ? [] : Object.entries(valores).filter(([, v]) => numero(v) > 0).map(([id, v]) => ({ fiscal_exit_item_id: Number(id), valor: numero(v).toFixed(2) }));
    if (!recusaTotal && itens.length === 0) { setErro("Informe o valor de ao menos uma linha."); return; }
    if (op.valor === "C01" && !dataFato) { setErro("Informe a data em que a multa/os juros foram pagos ao cliente."); return; }
    setBusy(true); setErro(null);
    try {
      onCriada(await criarNotaDeAjuste(nota.id, { tipo: op.tipo, codigo: op.codigo, data_fato: op.valor === "C01" ? dataFato : undefined, motivo: motivo.trim(), itens }));
    } catch (e) { setErro(errMessage(e)); } finally { setBusy(false); }
  }

  return (
    <div className="erp-modal-backdrop" role="dialog" aria-modal="true" aria-label="Nota de crédito ou débito">
      <div className="erp-modal" style={{ maxWidth: 820 }}>
        <div className="erp-modal-head">Nota de crédito ou débito — {rotuloDaNota(nota)}</div>
        <div className="erp-modal-body">
          {erro && <div className="erp-feedback error">{erro}</div>}
          <div className="erp-fieldset-body" style={{ padding: 0 }}>
            <div className="erp-field erp-c6"><label className="erp-label">Tipo</label>
              <select className="erp-input" aria-label="Tipo da nota" value={opcao} onChange={(e) => setOpcao(e.target.value)}>
                {OPCOES.map((o) => <option key={o.valor} value={o.valor}>{o.rotulo}</option>)}
              </select></div>
            {op.valor === "C01" && <div className="erp-field erp-c3"><label className="erp-label erp-req">Pago ao cliente em</label>
              <input className="erp-input" type="date" aria-label="Data do pagamento" value={dataFato} min={nota.data_emissao?.slice(0, 10)} max={hojeLocal()} onChange={(e) => setDataFato(e.target.value)} /></div>}
            <div className="erp-field erp-c12"><label className="erp-label">Motivo (sai nas informações da nota)</label>
              <input className="erp-input" value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex.: desconto comercial negociado em 10/02" /></div>
          </div>
          <small>{op.ajuda}</small>
          {!linhas && !erro && <p>Carregando as linhas da nota…</p>}
          {linhas && (
            <table className="erp-grid" style={{ marginTop: 8 }}>
              <thead><tr><th>#</th><th>Item</th><th className="num">Qtd.</th><th className="num">Valor da linha</th><th className="num">Valor do ajuste (R$)</th></tr></thead>
              <tbody>
                {linhas.map((l) => (
                  <tr key={l.id}>
                    <td>{l.sequence}</td>
                    <td>{l.descricao}</td>
                    <td className="num">{l.quantidade.toLocaleString("pt-BR")}</td>
                    <td className="num">{money(l.valor_total)}</td>
                    <td className="num">{recusaTotal ? <small>o que resta</small> : <input className="erp-input" inputMode="decimal" style={{ width: 120, textAlign: "right" }} aria-label={`Valor do ajuste da linha ${l.sequence}`}
                      value={valores[l.id] ?? ""} onChange={(e) => setValores((p) => ({ ...p, [l.id]: e.target.value }))} />}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot><tr><td colSpan={4} className="num">Total do ajuste (sem IBS/CBS)</td><td className="num">{recusaTotal ? "todas as linhas" : money(total)}</td></tr></tfoot>
            </table>
          )}
        </div>
        <div className="erp-modal-actions">
          <button className="erp-btn" onClick={onFechar} disabled={busy}>Fechar</button>
          <button className="erp-btn erp-btn-primary" onClick={() => void gravar()} disabled={busy || !linhas}>Gravar rascunho</button>
        </div>
      </div>
    </div>
  );
}

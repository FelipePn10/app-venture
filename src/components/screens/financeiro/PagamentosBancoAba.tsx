import { useCallback, useEffect, useMemo, useState } from "react";
import {
  type RemessaPagamento, type ResultadoRetornoPagamento, type TituloAPagar, ROTULO_MEIO,
  arquivoDaRemessa, cancelarRemessaPagamento, gerarRemessaPagamento, gravarLinhaDigitavel, listarRemessasPagamento,
  obterRemessaPagamento, processarRetornoPagamento, titulosAPagar, configCnab,
} from "@/services/pagamentoBancoService";
import { LookupField } from "@/components/ui/LookupField";
import { loadBankAccounts } from "@/services/lookups";
import { confirmar } from "@/components/ui/dialogos";
import { errMessage } from "@/services/fiscalShared";
import { hojeLocal } from "@/utils/dataLocal";

type Feedback = { type: "success" | "error" | "info"; message: string } | null;
const reais = (v: string | number) => Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dataBR = (iso?: string) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "—");
const SITUACAO: Record<string, [string, string]> = {
  ENVIADO: ["Enviado", "erp-badge-gray"], AGENDADO: ["Agendado", "warn"], PAGO: ["Pago", "ok"], REJEITADO: ["Rejeitado", "err"], CANCELADO: ["Cancelado", "erp-badge-gray"],
};

function baixar(nome: string, conteudo: string) {
  const url = URL.createObjectURL(new Blob([conteudo], { type: "text/plain" }));
  const a = document.createElement("a");
  a.href = url; a.download = nome; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Pagamento pelo banco (CNAB 240): líquidos da folha por crédito em conta, TED
 * ou PIX; boletos e guias pelo código de barras. O retorno do banco baixa os
 * títulos pagos no contas a pagar. Só títulos aprovados vão ao banco.
 */
export function PagamentosBancoAba(): JSX.Element {
  const [conta, setConta] = useState<number | undefined>();
  const [convenio, setConvenio] = useState("");
  const [agenciaDv, setAgenciaDv] = useState("");
  const [dataPgto, setDataPgto] = useState(hojeLocal());
  const [ate, setAte] = useState("");
  const [titulos, setTitulos] = useState<TituloAPagar[] | null>(null);
  const [marcados, setMarcados] = useState<Set<number>>(new Set());
  const [linhas, setLinhas] = useState<Record<number, string>>({});
  const [remessas, setRemessas] = useState<RemessaPagamento[]>([]);
  const [aberta, setAberta] = useState<RemessaPagamento | null>(null);
  const [retorno, setRetorno] = useState<ResultadoRetornoPagamento | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const ano = Number(dataPgto.slice(0, 4)) || new Date().getFullYear();

  const executar = (fn: () => Promise<string | void>) => {
    setBusy(true); setFeedback(null);
    fn().then((m) => { if (m) setFeedback({ type: "success", message: m }); })
      .catch((e) => setFeedback({ type: "error", message: errMessage(e) })).finally(() => setBusy(false));
  };
  const recarregarRemessas = useCallback(async () => setRemessas(await listarRemessasPagamento(ano)), [ano]);
  useEffect(() => { recarregarRemessas().catch((e) => setFeedback({ type: "error", message: errMessage(e) })); }, [recarregarRemessas]);
  const buscar = async (c = conta) => {
    if (!c) return;
    setTitulos(await titulosAPagar(c, ate));
    setMarcados(new Set());
  };
  useEffect(() => { if (conta) executar(() => buscar(conta)); }, [conta]); // eslint-disable-line react-hooks/exhaustive-deps
  // Convênio e dígito lembrados da conta (a última remessa grava).
  useEffect(() => {
    if (!conta) return;
    configCnab(conta).then((c) => { setConvenio(c.convenio); setAgenciaDv(c.agencia_dv); }).catch(() => { /* sem configuração: digita */ });
  }, [conta]);

  const pagaveis = useMemo(() => (titulos ?? []).filter((t) => t.method && !t.problem), [titulos]);
  const escolhidos = pagaveis.filter((t) => marcados.has(t.conta_pagar_id));
  const total = escolhidos.reduce((s, t) => s + Number(t.amount), 0);
  const alternar = (id: number) => setMarcados((m) => { const n = new Set(m); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const gravarLinha = (t: TituloAPagar) => executar(async () => {
    await gravarLinhaDigitavel(t.conta_pagar_id, linhas[t.conta_pagar_id] ?? "");
    setLinhas((l) => ({ ...l, [t.conta_pagar_id]: "" }));
    await buscar();
    // Trocar o código de barras do título aprovado devolve o título à aprovação.
    return t.approved
      ? `Código de barras gravado em ${t.document}. O título volta para a aprovação: quem aprovou não tinha visto este boleto.`
      : `Código de barras gravado em ${t.document}.`;
  });
  const gerar = async () => {
    if (!conta || escolhidos.length === 0) return;
    if (!(await confirmar({ titulo: "Gerar remessa de pagamento", assunto: `${escolhidos.length} título(s) — ${reais(total)}`, rotulo: "Gerar",
      mensagem: `Pagamento em ${dataBR(dataPgto)}. O arquivo é baixado para você enviar ao banco; os títulos ficam reservados nesta remessa até o retorno.` }))) return;
    executar(async () => {
      const r = await gerarRemessaPagamento({ conta_bancaria_id: conta, convenio: convenio.trim(), agencia_dv: agenciaDv.trim(), data_pagamento: dataPgto, titulos: escolhidos.map((t) => t.conta_pagar_id) });
      if (r.content) baixar(`pagamento-${String(r.nsa).padStart(6, "0")}.rem`, r.content);
      await buscar(); await recarregarRemessas();
      return `Remessa nº ${r.nsa} gerada: ${r.items} título(s), ${reais(r.total)}. Envie o arquivo ao banco.`;
    });
  };
  const verRemessa = (r: RemessaPagamento) => executar(async () => { setAberta(aberta?.id === r.id ? null : await obterRemessaPagamento(r.id)); });
  const baixarArquivo = (r: RemessaPagamento) => executar(async () => { baixar(`pagamento-${String(r.nsa).padStart(6, "0")}.rem`, await arquivoDaRemessa(r.id)); });
  const cancelar = async (r: RemessaPagamento) => {
    if (!(await confirmar({ titulo: "Cancelar remessa", assunto: `Remessa nº ${r.nsa}`, rotulo: "Cancelar remessa", tom: "perigo",
      mensagem: "Use só se o arquivo não foi enviado ou o banco não o processou: os títulos voltam para pagar." }))) return;
    executar(async () => { await cancelarRemessaPagamento(r.id); setAberta(null); await recarregarRemessas(); await buscar(); return `Remessa nº ${r.nsa} cancelada.`; });
  };
  const lerRetorno = (arquivo: File | undefined) => {
    if (!arquivo) return;
    executar(async () => {
      const res = await processarRetornoPagamento(await arquivo.text());
      setRetorno(res); setAberta(null); await recarregarRemessas(); await buscar();
      return `Retorno processado: ${res.paid.length} pago(s) baixado(s), ${res.scheduled.length} agendado(s), ${res.rejected.length} rejeitado(s).`;
    });
  };

  return (<>
    {feedback && <div className={`erp-feedback ${feedback.type}`} role={feedback.type === "error" ? "alert" : undefined}>{feedback.message}</div>}
    <div className="erp-fieldset"><div className="erp-fieldset-head">Conta que paga</div><div className="erp-fieldset-body">
      <div className="erp-field erp-c5"><label className="erp-label erp-req">Conta bancária</label>
        <LookupField value={conta} loader={loadBankAccounts} entityLabel="conta bancária" placeholder="Buscar conta" allowManualCode={false}
          onChange={(c) => { setConta(c ? Number(c) : undefined); setTitulos(null); }} /></div>
      <div className="erp-field erp-c2"><label className="erp-label" htmlFor="pg-convenio">Convênio</label>
        <input id="pg-convenio" className="erp-input" maxLength={20} value={convenio} onChange={(e) => setConvenio(e.target.value)} /></div>
      <div className="erp-field erp-c1"><label className="erp-label" htmlFor="pg-agdv">Díg. ag.</label>
        <input id="pg-agdv" className="erp-input" maxLength={1} value={agenciaDv} onChange={(e) => setAgenciaDv(e.target.value)} /></div>
      <div className="erp-field erp-c2"><label className="erp-label erp-req" htmlFor="pg-data">Data do pagamento</label>
        <input id="pg-data" className="erp-input" type="date" min={hojeLocal()} value={dataPgto} onChange={(e) => setDataPgto(e.target.value)} /></div>
      <div className="erp-field erp-c2"><label className="erp-label" htmlFor="pg-ate">Vencendo até</label>
        <input id="pg-ate" className="erp-input" type="date" value={ate} onChange={(e) => setAte(e.target.value)} onBlur={() => conta && executar(() => buscar())} /></div>
      <span className="erp-hint erp-c12">O convênio de pagamento e o dígito da agência são combinados com o banco (o Itaú não usa convênio). Cada banco homologa o arquivo antes do primeiro uso.</span>
    </div></div>

    <div className="erp-fieldset"><div className="erp-fieldset-head">Títulos a pagar — <span style={{ fontWeight: 400, opacity: 0.65 }}>{escolhidos.length} marcado(s), {reais(total)}</span></div><div className="erp-fieldset-body">
      <div className="erp-field erp-c12">
        <table className="erp-grid" aria-label="Títulos a pagar pelo banco">
          <thead><tr><th style={{ width: 36 }}><input type="checkbox" aria-label="Marcar todos os pagáveis" checked={pagaveis.length > 0 && pagaveis.every((t) => marcados.has(t.conta_pagar_id))}
            onChange={(e) => setMarcados(e.target.checked ? new Set(pagaveis.map((t) => t.conta_pagar_id)) : new Set())} /></th>
            <th>Documento</th><th>Favorecido</th><th>Vencimento</th><th>Meio</th><th className="num">Valor</th><th>Situação</th></tr></thead>
          <tbody>
            {!conta && <tr><td colSpan={7} className="erp-grid-empty">Escolha a conta bancária.</td></tr>}
            {conta && titulos?.length === 0 && <tr><td colSpan={7} className="erp-grid-empty">Nenhum título em aberto fora de remessa.</td></tr>}
            {(titulos ?? []).map((t) => {
              const ok = !!t.method && !t.problem;
              return (
                <tr key={t.conta_pagar_id}>
                  <td><input type="checkbox" disabled={!ok} aria-label={`Marcar ${t.document}`} checked={marcados.has(t.conta_pagar_id)} onChange={() => alternar(t.conta_pagar_id)} /></td>
                  <td>{t.document}</td><td>{t.payee}</td><td>{dataBR(t.due_date)}</td>
                  <td>{t.method ? ROTULO_MEIO[t.method] : "—"}</td><td className="num">{reais(t.amount)}</td>
                  <td>{ok ? <span className="erp-badge ok">Pronto</span> : (<>
                    <span className="erp-hint">{t.problem}</span>
                    {t.origin === "CONTAS_PAGAR" && t.approved && (
                      <span style={{ display: "flex", gap: 4, marginTop: 4 }}>
                        <input className="erp-input" style={{ minWidth: 260 }} aria-label={`Linha digitável de ${t.document}`} placeholder="Linha digitável do boleto ou guia"
                          value={linhas[t.conta_pagar_id] ?? ""} onChange={(e) => setLinhas((l) => ({ ...l, [t.conta_pagar_id]: e.target.value }))} />
                        <button className="erp-btn erp-btn-sm" disabled={busy || !(linhas[t.conta_pagar_id] ?? "").trim()} onClick={() => gravarLinha(t)}>Gravar</button>
                      </span>
                    )}
                  </>)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="erp-field erp-c12" style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
        <button className="erp-btn erp-btn-primary" disabled={busy || escolhidos.length === 0} onClick={() => void gerar()}>Gerar remessa de pagamento</button>
      </div>
    </div></div>

    <div className="erp-fieldset"><div className="erp-fieldset-head">Retorno do banco</div><div className="erp-fieldset-body">
      <div className="erp-field erp-c6"><label className="erp-label" htmlFor="pg-retorno">Arquivo de retorno (.ret)</label>
        <input id="pg-retorno" className="erp-input" type="file" accept=".ret,.txt,.RET" disabled={busy} onChange={(e) => { lerRetorno(e.target.files?.[0]); e.target.value = ""; }} /></div>
      <span className="erp-hint erp-c6" style={{ alignSelf: "end" }}>Pago: o título é baixado no contas a pagar com a data e o valor do banco. Rejeitado: o motivo aparece na remessa e o título volta para pagar. Processar o mesmo arquivo de novo não paga duas vezes.</span>
      {retorno && <div className="erp-field erp-c12" aria-label="Resultado do retorno">
        {([["Rejeitados", retorno.rejected], ["Não encontrados", retorno.not_found], ["Falhas", retorno.failures], ["Já baixados antes", retorno.already_paid]] as const)
          .filter(([, l]) => l.length > 0).map(([r, l]) => <div key={r} className="erp-feedback info"><strong>{r}:</strong> {l.join(" · ")}</div>)}
      </div>}
    </div></div>

    <div className="erp-fieldset"><div className="erp-fieldset-head">Remessas de {ano}</div><div className="erp-fieldset-body"><div className="erp-field erp-c12">
      <table className="erp-grid" aria-label="Remessas de pagamento">
        <thead><tr><th>Nº</th><th>Conta</th><th>Pagamento</th><th className="num">Títulos</th><th className="num">Pagos</th><th className="num">Rejeitados</th><th className="num">Total</th><th>Situação</th><th style={{ width: 220 }} /></tr></thead>
        <tbody>
          {remessas.length === 0 && <tr><td colSpan={9} className="erp-grid-empty">Nenhuma remessa de pagamento em {ano}.</td></tr>}
          {remessas.map((r) => (
            <tr key={r.id}>
              <td style={{ fontWeight: 600 }}>{r.nsa}</td><td>{r.bank_account}</td><td>{dataBR(r.payment_date)}</td>
              <td className="num">{r.items}</td><td className="num">{r.paid}</td><td className="num">{r.rejected}</td><td className="num">{reais(r.total)}</td>
              <td>{r.status === "GERADA" ? <span className="erp-badge ok">Gerada</span> : <span className="erp-badge erp-badge-gray">Cancelada</span>}</td>
              <td style={{ whiteSpace: "nowrap" }}>
                <button className="erp-btn erp-btn-sm" disabled={busy} onClick={() => verRemessa(r)}>{aberta?.id === r.id ? "Fechar" : "Ver"}</button>{" "}
                <button className="erp-btn erp-btn-sm" disabled={busy} onClick={() => baixarArquivo(r)}>Arquivo</button>{" "}
                {r.status === "GERADA" && r.paid === 0 && <button className="erp-btn erp-btn-sm" disabled={busy} onClick={() => void cancelar(r)}>Cancelar</button>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {aberta && (
        <table className="erp-grid" aria-label={`Itens da remessa ${aberta.nsa}`} style={{ marginTop: 8 }}>
          <thead><tr><th>Documento</th><th>Favorecido</th><th>Meio</th><th className="num">Valor</th><th>Situação</th><th>Banco</th></tr></thead>
          <tbody>
            {(aberta.lines ?? []).map((i) => {
              const [rot, cls] = SITUACAO[i.status] ?? [i.status, "erp-badge-gray"];
              return (
                <tr key={i.id}><td>{i.document}</td><td>{i.payee}</td><td>{ROTULO_MEIO[i.method]}</td><td className="num">{reais(i.amount)}</td>
                  <td><span className={`erp-badge ${cls}`}>{rot}</span></td>
                  <td>{i.status === "PAGO" ? `${dataBR(i.paid_at)} — ${reais(i.paid_amount ?? i.amount)}` : (i.occurrence || "—")}</td></tr>
              );
            })}
          </tbody>
        </table>
      )}
    </div></div></div>
  </>);
}

import { baixarPdf } from "@/services/impressaoService";
import { useCallback, useEffect, useState } from "react";
import { type SituacaoLGPD, anonimizar, relatorioDoTitular, situacaoLGPD } from "@/services/lgpdService";
import { errMessage } from "@/services/fiscalShared";
import { pedirTexto } from "@/components/ui/dialogos";

const dataBR = (iso?: string) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "—");

/**
 * LGPD do funcionário: quem consultou ou alterou os dados dele, o relatório
 * com tudo que a empresa guarda (direito de acesso do titular) e a
 * anonimização do ex-funcionário depois do prazo legal de guarda.
 */
export function LgpdPanel({ code, onAnonimizado }: { code: number; onAnonimizado: (msg: string) => void }): JSX.Element {
  const [s, setS] = useState<SituacaoLGPD | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; message: string } | null>(null);
  const carregar = useCallback(async () => {
    try { setS(await situacaoLGPD(code)); } catch (e) { setFeedback({ type: "error", message: errMessage(e) }); }
  }, [code]);
  useEffect(() => { void carregar(); }, [carregar]);

  const baixarRelatorioPdf = async () => {
    setBusy(true); setFeedback(null);
    try {
      const nome = await baixarPdf(`/api/employee-rh/${code}/lgpd/report/pdf`, `dados-pessoais-${code}.pdf`);
      setFeedback({ type: "success", message: `${nome} salvo: é o relatório para entregar ao titular. A consulta ficou registrada nos acessos.` });
      await carregar();
    } catch (e) { setFeedback({ type: "error", message: errMessage(e) }); } finally { setBusy(false); }
  };
  const baixarRelatorio = async () => {
    setBusy(true); setFeedback(null);
    try {
      const url = URL.createObjectURL(await relatorioDoTitular(code));
      const a = document.createElement("a");
      a.href = url; a.download = `dados-pessoais-${code}.json`; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setFeedback({ type: "success", message: "Relatório do titular baixado. A consulta ficou registrada nos acessos." });
      await carregar();
    } catch (e) { setFeedback({ type: "error", message: errMessage(e) }); } finally { setBusy(false); }
  };
  const anonimizarPessoa = async () => {
    const motivo = await pedirTexto({ titulo: "Anonimizar ex-funcionário", assunto: s?.name, rotulo: "Motivo", minimo: 10, maximo: 200, tom: "perigo",
      dica: "Saem nome, documentos, endereço, dados bancários, dependentes, contatos, foto, atestados e ASO. Folha, ponto e produção continuam no histórico, ligados só ao código. Não dá para desfazer.",
      rotuloConfirmar: "Anonimizar" });
    if (!motivo) return;
    setBusy(true); setFeedback(null);
    try { await anonimizar(code, motivo); onAnonimizado(`Funcionário ${code} anonimizado.`); }
    catch (e) { setFeedback({ type: "error", message: errMessage(e) }); } finally { setBusy(false); }
  };

  const g = s?.retention;
  return (
    <div className="erp-fieldset"><div className="erp-fieldset-head">LGPD — dados do titular</div><div className="erp-fieldset-body">
      {feedback && <div className={`erp-field erp-c12 erp-feedback ${feedback.type}`} role={feedback.type === "error" ? "alert" : undefined}>{feedback.message}</div>}
      {g && (
        <div className="erp-field erp-c12" aria-label="Guarda dos dados">
          {g.anonymized_at ? <span className="erp-badge erp-badge-gray">Anonimizado em {dataBR(g.anonymized_at)}</span>
            : g.can_anonymize ? <span className="erp-badge erp-badge-amber">Prazo de guarda encerrado em {dataBR(g.until)}: pode anonimizar</span>
              : g.until ? <span className="erp-badge">Guardar até {dataBR(g.until)}</span> : <span className="erp-badge ok">Funcionário ativo</span>}
          <span className="erp-hint" style={{ marginLeft: 8 }}>{g.reason}</span>
        </div>
      )}
      <div className="erp-field erp-c12" style={{ display: "flex", flexDirection: "row", gap: 8 }}>
        <button className="erp-btn" disabled={busy || !s} onClick={() => void baixarRelatorioPdf()}>Relatório do titular (PDF)</button>
        <button className="erp-btn" disabled={busy || !s} title="Os mesmos dados em formato estruturado (portabilidade, LGPD art. 18 V)" onClick={() => void baixarRelatorio()}>Dados em JSON</button>
        <button className="erp-btn" disabled={busy || !g?.can_anonymize} title={g && !g.can_anonymize ? g.reason : undefined} onClick={() => void anonimizarPessoa()}>Anonimizar</button>
      </div>
      <span className="erp-hint erp-c12">O relatório traz tudo o que a empresa guarda da pessoa, num arquivo para entregar quando ela pedir (LGPD art. 18). Toda consulta e alteração dos dados de RH fica registrada abaixo.</span>
      <div className="erp-field erp-c12">
        <table className="erp-grid" aria-label="Acessos aos dados">
          <thead><tr><th>Quando</th><th>Quem</th><th>O que</th><th>IP</th></tr></thead>
          <tbody>
            {s?.accesses.length === 0 && <tr><td colSpan={4} className="erp-grid-empty">Ninguém consultou os dados de RH desta pessoa.</td></tr>}
            {s?.accesses.map((a, i) => (
              <tr key={i}><td style={{ whiteSpace: "nowrap" }}>{new Date(a.at).toLocaleString("pt-BR")}</td><td>{a.user}{a.email && <span className="erp-hint"> {a.email}</span>}</td>
                <td>{a.what}{a.status >= 400 && <span className="erp-badge erp-badge-red" style={{ marginLeft: 6 }}>recusado</span>}</td><td>{a.ip || "—"}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
    </div></div>
  );
}

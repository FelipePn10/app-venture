import { useCallback, useEffect, useRef, useState } from "react";
import { type Curso, type Treinamento, definirCertificado, listCursos, listTreinamentos, registrarTreinamento, urlCertificado } from "@/services/employeeService";
import { enviarArquivo, type FormatoArquivo } from "@/services/arquivosService";
import { VisualizadorDeArquivo, type ArquivoParaVer } from "@/components/arquivos/VisualizadorDeArquivo";
import { confirmar } from "@/components/ui/dialogos";
import { errMessage } from "@/services/fiscalShared";
import { hojeLocal } from "@/utils/dataLocal";

const data = (d?: string) => (d ? new Date(`${d.slice(0, 10)}T12:00:00`).toLocaleDateString("pt-BR") : "—");
const ACEITOS = ".pdf,.jpg,.jpeg,.png,.webp";
const formatoDo = (nome: string): FormatoArquivo => (/\.pdf$/i.test(nome) ? "PDF" : "IMAGEM");

/**
 * Treinamentos feitos pelo funcionário, com o certificado (PDF ou foto) guardado
 * no próprio sistema: abre a qualquer momento, numa auditoria ou fiscalização.
 * Curso ligado a habilitação a concede/renova (`onConcedeu` recarrega a lista dela).
 */
export function TreinamentosPanel({ code, onConcedeu }: { code: number; onConcedeu?: () => void }): JSX.Element {
  const hoje = hojeLocal();
  const [list, setList] = useState<Treinamento[]>([]);
  const [cursos, setCursos] = useState<Curso[]>([]);
  const [r, setR] = useState({ course_id: 0, completed_on: hoje, valid_until: "", instructor: "" });
  const [certificado, setCertificado] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [progresso, setProgresso] = useState("");
  const [vendo, setVendo] = useState<ArquivoParaVer | null>(null);
  const [anexarEm, setAnexarEm] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; message: string } | null>(null);
  const novoArquivo = useRef<HTMLInputElement>(null);
  const anexo = useRef<HTMLInputElement>(null);

  const reload = useCallback(async () => {
    try { setList(await listTreinamentos(code)); } catch (e) { setFeedback({ type: "error", message: errMessage(e) }); }
  }, [code]);
  useEffect(() => { void reload(); listCursos().then(setCursos).catch(() => setCursos([])); }, [reload]);

  const subir = async (f: File) => {
    const a = await enviarArquivo(f, (p) => setProgresso(`Enviando ${f.name}… ${Math.round((p.enviado / Math.max(p.total, 1)) * 100)}%`));
    setProgresso("");
    return a.id;
  };
  const curso = cursos.find((c) => c.id === r.course_id);
  const registrar = () => {
    if (!r.course_id || !r.completed_on) { setFeedback({ type: "error", message: "Escolha o treinamento e a data de conclusão." }); return; }
    setBusy(true); setFeedback(null);
    (async () => {
      const arquivo = certificado ? await subir(certificado) : undefined;
      await registrarTreinamento(code, { ...r, certificate_file_id: arquivo });
      await reload(); setR({ course_id: 0, completed_on: hoje, valid_until: "", instructor: "" }); setCertificado(null);
      if (novoArquivo.current) novoArquivo.current.value = "";
      if (curso?.qualification_name) onConcedeu?.();
      setFeedback({ type: "success", message: curso?.qualification_name ? `Treinamento registrado; habilitação ${curso.qualification_name} concedida/renovada.` : "Treinamento registrado." });
    })().catch((e) => { setProgresso(""); setFeedback({ type: "error", message: errMessage(e) }); }).finally(() => setBusy(false));
  };
  const anexar = (f: File | undefined) => {
    const alvo = anexarEm;
    setAnexarEm(null);
    if (anexo.current) anexo.current.value = "";
    if (!f || alvo == null) return;
    setBusy(true); setFeedback(null);
    (async () => {
      await definirCertificado(code, alvo, await subir(f));
      await reload();
      setFeedback({ type: "success", message: "Certificado anexado." });
    })().catch((e) => { setProgresso(""); setFeedback({ type: "error", message: errMessage(e) }); }).finally(() => setBusy(false));
  };
  const tirar = async (x: Treinamento) => {
    const ok = await confirmar({ titulo: "Tirar certificado", assunto: `${x.course_code} · ${x.course_name}`, rotulo: "Tirar", tom: "perigo",
      mensagem: "O treinamento continua registrado; só o arquivo do certificado deixa de ficar ligado a ele." });
    if (!ok) return;
    setBusy(true);
    definirCertificado(code, x.id).then(reload).then(() => setFeedback({ type: "success", message: "Certificado retirado." }))
      .catch((e) => setFeedback({ type: "error", message: errMessage(e) })).finally(() => setBusy(false));
  };

  return (
    <div className="erp-fieldset"><div className="erp-fieldset-head">Treinamentos</div><div className="erp-fieldset-body">
      {feedback && <div className={`erp-field erp-c12 erp-feedback ${feedback.type}`}>{feedback.message}</div>}
      <div className="erp-field erp-c4"><label className="erp-label erp-req" htmlFor="tr-curso">Treinamento</label>
        <select id="tr-curso" className="erp-input" value={r.course_id || ""} onChange={(e) => setR({ ...r, course_id: Number(e.target.value) })}>
          <option value="">—</option>
          {cursos.filter((c) => c.active).map((c) => <option key={c.id} value={c.id}>{c.code} · {c.name}{c.validity_months ? ` (${c.validity_months} meses)` : ""}</option>)}
        </select></div>
      <div className="erp-field erp-c2"><label className="erp-label erp-req" htmlFor="tr-data">Concluído em</label>
        <input id="tr-data" className="erp-input" type="date" value={r.completed_on} onChange={(e) => setR({ ...r, completed_on: e.target.value })} /></div>
      <div className="erp-field erp-c2"><label className="erp-label" htmlFor="tr-validade">Válido até</label>
        <input id="tr-validade" className="erp-input" type="date" value={r.valid_until} onChange={(e) => setR({ ...r, valid_until: e.target.value })} /></div>
      <div className="erp-field erp-c3"><label className="erp-label" htmlFor="tr-instrutor">Instrutor</label>
        <input id="tr-instrutor" className="erp-input" maxLength={120} value={r.instructor} onChange={(e) => setR({ ...r, instructor: e.target.value })} /></div>
      <div className="erp-field erp-c1" style={{ alignSelf: "end" }}><button className="erp-btn erp-btn-primary" disabled={busy} onClick={registrar}>Registrar</button></div>
      <div className="erp-field erp-c6"><label className="erp-label" htmlFor="tr-certificado">Certificado (PDF ou foto)</label>
        <input id="tr-certificado" ref={novoArquivo} className="erp-input" type="file" accept={ACEITOS} onChange={(e) => setCertificado(e.target.files?.[0] ?? null)} /></div>
      <span className="erp-hint erp-c6" style={{ alignSelf: "end" }}>{progresso || `Sem "válido até", vale a validade do curso.${curso?.qualification_name ? ` Este curso concede a habilitação ${curso.qualification_name}.` : ""}`}</span>
      <input ref={anexo} type="file" accept={ACEITOS} hidden aria-label="Arquivo do certificado" onChange={(e) => anexar(e.target.files?.[0])} />
      <div className="erp-field erp-c12">
        <table className="erp-grid">
          <thead><tr><th>Treinamento</th><th>Concluído em</th><th>Válido até</th><th>Situação</th><th>Instrutor</th><th>Certificado</th></tr></thead>
          <tbody>
            {list.length === 0 && <tr><td colSpan={6} className="erp-grid-empty">Nenhum treinamento.</td></tr>}
            {list.map((x) => (
              <tr key={x.id}>
                <td>{x.course_code} · {x.course_name}</td><td>{data(x.completed_on)}</td><td>{data(x.valid_until)}</td>
                <td>{!x.valid_until || x.valid_until >= hoje ? <span className="erp-badge ok">Válido</span> : <span className="erp-badge erp-badge-red">Vencido</span>}</td>
                <td>{x.instructor || "—"}</td>
                <td style={{ whiteSpace: "nowrap" }}>
                  {x.certificate_file_id ? (<>
                    <button className="erp-btn erp-btn-sm" disabled={busy} onClick={() => setVendo({ nome: x.certificate_name || "certificado", formato: formatoDo(x.certificate_name ?? ""), tamanho: 0,
                      url: urlCertificado(code, x.id), legenda: `${x.course_code} · ${x.course_name} — concluído em ${data(x.completed_on)}` })}>Ver</button>{" "}
                    <button className="erp-btn erp-btn-sm" disabled={busy} onClick={() => void tirar(x)} aria-label={`Tirar certificado de ${x.course_code}`}>×</button>
                  </>) : (
                    <button className="erp-btn erp-btn-sm" disabled={busy} onClick={() => { setAnexarEm(x.id); anexo.current?.click(); }}>Anexar</button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {vendo && <VisualizadorDeArquivo arquivo={vendo} onFechar={() => setVendo(null)} />}
    </div></div>
  );
}
